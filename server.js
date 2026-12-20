'use strict';
// Dutch Party: a board game on the TV, phones as controllers.
// One Node process holds every room in memory; player levels are saved to DATA_DIR/players.json.

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const QR = require('qrcode');

const PORT = +process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const WORDS_FILE = path.join(DATA, 'words.json');
const PROFILES_FILE = path.join(DATA, 'players.json');
const DEFAULT_WORDS = path.join(__dirname, 'words.default.json');

fs.mkdirSync(DATA, { recursive: true });
if (!fs.existsSync(WORDS_FILE)) fs.copyFileSync(DEFAULT_WORDS, WORDS_FILE);

// ---------- words and saved players ----------
// See lib/data.js for the file formats. Old-format files are converted (with a backup) when read.

const { loadWords: readWords, loadProfiles, languageCounts } = require('./lib/data');
const loadWords = () => readWords(WORDS_FILE, DEFAULT_WORDS);
loadWords(); // convert the word list now, so the conversion message shows at start-up

const profiles = loadProfiles(PROFILES_FILE);
let saveTimer = null;
function saveProfiles() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.writeFile(PROFILES_FILE, JSON.stringify(profiles, null, 1), e => e && console.warn('Saving players failed:', e.message));
  }, 500);
}
const nameKey = n => String(n).trim().toLowerCase();
function profile(name) {
  const k = nameKey(name);
  return profiles[k] || (profiles[k] = { name: String(name).trim(), levels: {}, answered: 0, correct: 0 });
}
// A player's level is kept per learning language.
const savedLevel = (name, lang) => profile(name).levels[lang] || 1;
function saveLevel(p) { profile(p.name).levels[p.learning] = p.level; saveProfiles(); }

// ---------- game rules ----------

const ANIMALS = ['kat', 'hond', 'uil', 'vos', 'kikker', 'beer', 'konijn', 'eend'];
// What each level changes: how many choices, seconds to answer, which word levels, whether listening games show the word.
const LEVELS = {
  1: { opts: 2, time: 20, pools: [1], text: true },
  2: { opts: 3, time: 18, pools: [1, 2], text: true },
  3: { opts: 4, time: 15, pools: [2, 3], text: false },
  4: { opts: 4, time: 12, pools: [3, 4], text: false },
  5: { opts: 6, time: 10, pools: [4, 5], text: false },
};
const UP_AFTER = 3;   // correct answers in a row to go up a level
const DOWN_AFTER = 2; // wrong answers in a row to go down a level
const STAR_COST = 10;
// Three language roles (see ROADMAP.md, "Language design"):
//  - learning: what a player is practising (p.learning),
//  - own: what a player reads comfortably (p.speaks), used for their phone and their answer options,
//  - common: what the room shares on the TV (r.common, the TV's screen language).
// SPEAKS: languages with interface text. LEARNABLE: languages the game teaches. The word list can hold
// more languages, but a language is only switched on for learning once the TV can speak it.
const SPEAKS = Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, 'public', 'locales', 'index.json'), 'utf8')));
const LEARNABLE = ['nl'];
const DIRS = ['meaning', 'say', 'mixed']; // learning → own language, own → learning, or both
// Settings each player can change at any time from their phone.
const MORE_TIME = [0, 50, 100]; // extra answer time in percent, an accessibility setting separate from level
function setPrefs(p, o) {
  if (SPEAKS.includes(o.speaks)) p.speaks = o.speaks;
  if (LEARNABLE.includes(o.learning) && o.learning !== p.learning) {
    p.learning = o.learning;
    p.level = savedLevel(p.name, p.learning); // each learning language has its own level
  }
  if (MORE_TIME.includes(o.more)) p.more = o.more;
}

// Minigames say which language goes where, so the game can work with any mix of players.
//   prompt: 'learning' (the TV speaks the learning language) or 'setting' (follows the Questions setting)
//   answers: 'own' (each player's own language) or 'setting'
const MINIGAMES = {
  listen: { prompt: 'learning', answers: 'own', shared: true },
  speed: { prompt: 'setting', answers: 'setting', shared: false },
};

// The learning language most players in the room share, for shared prompts like the listening game.
function roomLearning(r) {
  const n = {};
  r.players.forEach(p => { n[p.learning] = (n[p.learning] || 0) + 1; });
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || LEARNABLE[0];
}
const BOARD = ['start', 'blue', 'q', 'blue', 'red', 'q', 'blue', 'blue', 'q', 'blue', 'red', 'q',
  'blue', 'q', 'blue', 'red', 'blue', 'q', 'blue', 'blue', 'q', 'red', 'blue', 'q'];

const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const SPEED = +process.env.GAME_SPEED || 1; // only for testing: 4 makes every pause 4× shorter
const rawSleep = ms => new Promise(r => setTimeout(r, ms));

// Each room has a game clock that stops while the game is paused,
// so every pause, countdown and answer time freezes and carries on afterwards.
const clock = r => (r.pausedAt || Date.now()) - r.pausedTotal;
async function sleep(r, ms) {
  const until = clock(r) + ms / SPEED;
  while (clock(r) < until) await rawSleep(Math.min(100, Math.max(10, until - clock(r))));
}
const id = n => crypto.randomBytes(n).toString('hex');

// ---------- server ----------

const app = express();
const server = http.createServer(app);
const io = new Server(server, { connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000 } });

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'phone.html')));
app.get('/tv', (req, res) => res.sendFile(path.join(__dirname, 'public', 'tv.html')));
app.get('/qr.svg', async (req, res) => {
  try {
    const svg = await QR.toString(String(req.query.t || '').slice(0, 300), { type: 'svg', margin: 1, color: { dark: '#0b1a3a', light: '#ffffff' } });
    res.type('image/svg+xml').send(svg);
  } catch (e) { res.status(400).end(); }
});
app.get('/config.json', (req, res) => res.json({ publicUrl: process.env.PUBLIC_URL || '', learning: LEARNABLE }));
app.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.size }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- rooms ----------

const rooms = new Map();

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = Array.from({ length: 4 }, () => A[rnd(A.length)]).join(''); } while (rooms.has(c));
  return c;
}

function createRoom() {
  const r = {
    code: newCode(), hostKey: id(8), phase: 'lobby', settings: { rounds: 5, dir: 'mixed' }, common: 'en',
    players: [], round: 0, turn: null, dice: null, starAt: null, msg: null, q: null, reveal: null,
    mini: null, ranking: null, gen: 0, waits: {}, words: [], last: Date.now(),
    paused: false, pausedAt: 0, pausedTotal: 0,
  };
  rooms.set(r.code, r);
  return r;
}

function publicState(r) {
  return {
    code: r.code, phase: r.phase, settings: r.settings, board: BOARD, rounds: r.settings.rounds, round: r.round,
    turn: r.turn, dice: r.dice, starAt: r.starAt, starCost: STAR_COST, msg: r.msg, q: r.q, reveal: r.reveal,
    mini: r.mini, ranking: r.ranking, paused: r.paused, common: r.common, learning: roomLearning(r),
    players: r.players.map(p => ({
      id: p.id, name: p.name, animal: p.animal, level: p.level, coins: p.coins, stars: p.stars,
      pos: p.pos, on: !!p.sock, answered: !!p.answered, speaks: p.speaks, learning: p.learning, more: p.more || 0,
    })),
  };
}
function push(r) { r.last = Date.now(); io.to(r.code).emit('state', publicState(r)); }
// Text shown to players is never built here: messages are a locale key plus parameters,
// and each screen turns them into its own language (see public/locales/).
const M = (k, p) => ({ k, p: p || {} });
// A sound (and vibration and message) on one player's phone.
function fx(p, s, k, params) { if (p && p.sock) io.to(p.sock).emit('fx', { s, m: k ? M(k, params) : null }); }
// A sound or spoken word on the TV.
function tv(r, o) { io.to(r.code + ':tv').emit('tv', o); }

// Waiting for a player's input, with a time limit. Resolves with the value, or null on timeout.
function wait(r, key, ms) {
  return new Promise(res => {
    const deadline = clock(r) + ms;
    const t = setInterval(() => { if (clock(r) >= deadline) { clearInterval(t); delete r.waits[key]; res(null); } }, 100);
    r.waits[key] = v => { clearInterval(t); delete r.waits[key]; res(v); };
  });
}
function resolve(r, key, v) { const f = r.waits[key]; if (f) f(v); }
function cancelAll(r) { for (const k of Object.keys(r.waits)) r.waits[k](null); }

// ---------- questions and levels ----------

// The language a player's answers are in: their own, else the room's common language, else any other
// language enough of these words have (never the language being learned).
function ownLanguage(r, p, learn, pool, need) {
  const counts = languageCounts(pool.filter(w => w[learn]));
  const order = [p.speaks, r.common, 'en', ...Object.keys(counts)];
  return order.find(c => c && c !== learn && (counts[c] || 0) >= need) || null;
}

// Builds a question for one player at their level. dir: 'meaning' (prompt in the learning language,
// answers in the player's own) or 'say' (the other way round). word/learn can be fixed for shared prompts.
function makeQuestion(r, p, { word, dir, ctx, learn } = {}) {
  const L = LEVELS[p.level];
  learn = learn || p.learning;
  const setting = DIRS.includes(r.settings.dir) ? r.settings.dir : 'mixed';
  dir = dir || (setting === 'mixed' ? pick(['meaning', 'say']) : setting);
  let pool = r.words.filter(w => L.pools.includes(w.lvl) && w[learn]);
  if (pool.length < L.opts) pool = r.words.filter(w => w[learn]);
  const own = ownLanguage(r, p, learn, pool, L.opts) || ownLanguage(r, p, learn, r.words, L.opts);
  pool = pool.filter(w => w[own]);
  let w = word && word[own] ? word : null;
  if (!w) {
    const fresh = pool.filter(x => !p.seen.has(x.id));
    w = pick(fresh.length ? fresh : pool);
  }
  p.seen.add(w.id);
  const from = dir === 'meaning' ? learn : own;
  const to = dir === 'meaning' ? own : learn;
  const answer = w[to];
  const near = r.words.filter(x => Math.abs(x.lvl - w.lvl) <= 1 && x[to]);
  const wrong = [...new Set(shuffle(pool).concat(shuffle(near)).map(x => x[to]))]
    .filter(v => v.toLowerCase() !== answer.toLowerCase()).slice(0, L.opts - 1);
  return {
    // from/to: the language of the prompt and of the answers; learning: the language being practised.
    // word: the word in the learning language (what gets spoken).
    wid: w.id, word: w[learn], prompt: w[from], answer, from, to, learning: learn, ctx,
    options: shuffle([answer, ...wrong]), time: Math.round(L.time * (1 + (p.more || 0) / 100)), text: L.text,
  };
}

function sendQuestion(r, p) {
  const q = p.q;
  if (!q || !p.sock) return;
  io.to(p.sock).emit('q', {
    id: q.id, prompt: q.prompt, options: q.options, from: q.from, to: q.to, learning: q.learning, ctx: q.ctx,
    word: q.from === q.learning ? q.word : '', // only when it doesn't give the answer away
    text: q.ctx !== 'listen' || q.text, total: q.time * 1000, ms: Math.max(300, q.time * 1000 - (clock(r) - q.sent)),
  });
}

function grade(r, p, correct) {
  const prof = profile(p.name);
  prof.answered++;
  if (correct) {
    prof.correct++;
    p.up = (p.up || 0) + 1; p.down = 0;
    if (p.up >= UP_AFTER && p.level < 5) { p.level++; p.up = 0; fx(p, 'levelup', 'fx.levelUp', { n: p.level }); }
  } else {
    p.down = (p.down || 0) + 1; p.up = 0;
    if (p.down >= DOWN_AFTER && p.level > 1) { p.level--; p.down = 0; fx(p, 'soft', 'fx.levelDown', { n: p.level }); }
  }
  saveLevel(p);
}

// Ask one player a question and wait for the answer.
async function ask(r, p, q) {
  q.id = id(4); q.sent = clock(r);
  p.q = q; p.answered = false;
  sendQuestion(r, p);
  const v = await wait(r, 'a:' + p.id, q.time * 1000 + 800);
  p.q = null;
  const correct = !!(v && v.correct);
  // A question cut short by the end of a minigame, or asked while the phone was away, doesn't count against the level.
  if (v || (!q.capped && p.sock)) grade(r, p, correct);
  if (p.sock) io.to(p.sock).emit('res', { id: q.id, correct, answer: q.answer, word: q.word, from: q.from, learning: q.learning, timeout: !v });
  return { correct, ms: v ? v.ms : Infinity };
}

// ---------- the game ----------

function pickStar(r) {
  const taken = new Set(r.players.map(p => p.pos));
  const spots = BOARD.map((t, i) => i).filter(i => i !== 0 && i !== r.starAt && !taken.has(i));
  return pick(spots.length ? spots : BOARD.map((t, i) => i).filter(i => i !== 0));
}

async function runGame(r) {
  const g = ++r.gen;
  const alive = () => r.gen === g;
  r.words = loadWords();
  for (const p of r.players) { p.coins = 5; p.stars = 0; p.pos = 0; p.seen = new Set(); p.up = 0; p.down = 0; }
  r.ranking = null; r.mini = null;
  Object.assign(r, { paused: false, pausedAt: 0, pausedTotal: 0 });
  r.starAt = pickStar(r);
  r.round = 1;
  tv(r, { s: 'start' });
  while (alive() && r.round <= r.settings.rounds) {
    for (const p of r.players.slice()) {
      if (!alive()) return;
      if (!r.players.includes(p)) continue;
      await turn(r, p, alive);
    }
    if (!alive()) return;
    await minigame(r, alive, r.round % 2 ? 'listen' : 'speed');
    if (!alive()) return;
    r.round++;
  }
  if (alive()) finish(r);
}

async function turn(r, p, alive0) {
  const alive = () => alive0() && r.players.includes(p); // the TV can remove a player during their turn
  Object.assign(r, { phase: 'turn', turn: p.id, dice: null, q: null, reveal: null, msg: M('msg.roll', { name: p.name }) });
  push(r);
  fx(p, 'yourturn', 'fx.yourTurn');
  await wait(r, 'roll:' + p.id, p.sock ? 30000 : 4000);
  if (!alive()) return;

  const d = 1 + rnd(6);
  Object.assign(r, { phase: 'moving', dice: d, msg: M('msg.rolled', { name: p.name, n: d }) });
  tv(r, { s: 'dice' });
  fx(p, 'dice');
  push(r);
  await sleep(r, 1400);
  for (let s = 1; s <= d; s++) {
    if (!alive()) return;
    p.pos = (p.pos + 1) % BOARD.length;
    tv(r, { s: 'step' });
    push(r);
    await sleep(r, 380);
    if (p.pos === r.starAt) {
      await starStop(r, p, alive);
      if (!alive()) return;
      r.phase = 'moving'; push(r);
    }
  }

  const space = BOARD[p.pos];
  if (space === 'blue') {
    p.coins += 3;
    r.msg = M('msg.coins', { name: p.name, n: 3 });
    fx(p, 'coin', 'fx.coins', { n: 3 });
    push(r);
    await sleep(r, 1600);
  } else if (space === 'red') {
    const lost = Math.min(3, p.coins);
    p.coins -= lost;
    r.msg = lost ? M('msg.lose', { name: p.name, n: lost }) : M('msg.noLose', { name: p.name });
    fx(p, 'lose', lost ? 'fx.lose' : null, { n: lost });
    tv(r, { s: 'boo' });
    push(r);
    await sleep(r, 1600);
  } else if (space === 'q') {
    const q = makeQuestion(r, p, { ctx: 'turn' });
    Object.assign(r, {
      phase: 'question', reveal: null, msg: M('msg.question', { name: p.name }),
      q: { pid: p.id, prompt: q.prompt, from: q.from, to: q.to, learning: q.learning, time: q.time, n: q.options.length, at: Date.now() },
    });
    push(r);
    if (q.from === q.learning) tv(r, { say: q.word, lang: q.learning });
    const res = await ask(r, p, q);
    if (!alive()) return;
    if (res.correct) { p.coins += 5; fx(p, 'coin', 'fx.coins', { n: 5 }); }
    r.reveal = { answer: q.answer, correct: res.correct, word: q.word, prompt: q.prompt };
    r.msg = res.correct ? M('msg.correct', { name: p.name, n: 5 }) : M('msg.answerWas', { answer: q.answer });
    tv(r, { s: res.correct ? 'yay' : 'aww', say: q.word, lang: q.learning, delay: 700 });
    push(r);
    await sleep(r, 3200);
  } else {
    await sleep(r, 600);
  }
}

async function starStop(r, p, alive) { // alive also checks the player is still in the game
  if (p.coins < STAR_COST) {
    r.msg = M('msg.starNeed', { name: p.name, n: STAR_COST });
    push(r);
    await sleep(r, 1400);
    return;
  }
  Object.assign(r, { phase: 'star', msg: M('msg.starCan', { name: p.name, n: STAR_COST }) });
  push(r);
  fx(p, 'yourturn', 'fx.buyStar');
  tv(r, { s: 'sparkle' });
  const buy = await wait(r, 'star:' + p.id, p.sock ? 15000 : 1500);
  if (!alive()) return;
  if (buy) {
    p.coins -= STAR_COST; p.stars++;
    r.msg = M('msg.starGot', { name: p.name });
    fx(p, 'star', 'fx.gotStar');
    tv(r, { s: 'star' });
    r.starAt = pickStar(r);
  } else {
    r.msg = M('msg.starSkip', { name: p.name });
  }
  push(r);
  await sleep(r, 1800);
}

async function minigame(r, alive, type) {
  Object.assign(r, {
    phase: 'intro', turn: null, q: null, reveal: null,
    mini: { type, scores: Object.fromEntries(r.players.map(p => [p.id, 0])), i: 0, n: 4, left: 30, result: null },
    msg: type === 'listen' ? M('msg.miniListen') : M('msg.miniSpeed'),
  });
  tv(r, { s: 'mini' });
  push(r);
  await sleep(r, 5000);
  if (!alive()) return;

  if (type === 'listen') {
    // Everyone hears the same word from the TV, in the room's learning language (MINIGAMES.listen), and
    // picks its meaning in their own language. Choices and time depend on each player's level.
    const base = Math.min(...r.players.map(p => p.level));
    const learn = roomLearning(r);
    for (let i = 0; i < 4; i++) {
      if (!alive()) return;
      const pool = r.words.filter(w => w.lvl <= Math.min(5, base + 1) && w[learn]);
      const w = pick(pool);
      Object.assign(r, { phase: 'listen', reveal: null, msg: M('msg.word', { i: i + 1, n: 4 }) });
      r.mini.i = i + 1;
      r.players.forEach(p => { p.answered = false; });
      push(r);
      tv(r, { say: w[learn], lang: learn, repeat: true });
      await sleep(r, 900);
      const results = await Promise.all(r.players.map(async p => [p, await ask(r, p, makeQuestion(r, p, { word: w, learn, dir: 'meaning', ctx: 'listen' }))]));
      if (!alive()) return;
      let best = null;
      for (const [p, res] of results) {
        if (!res.correct) continue;
        r.mini.scores[p.id]++;
        if (!best || res.ms < best[1].ms) best = [p, res];
      }
      if (best) { r.mini.scores[best[0].id]++; fx(best[0], 'bonus', 'fx.fastest'); }
      // The meaning in every language the word has, so each screen can show its own.
      const meanings = Object.fromEntries(Object.entries(w).filter(([k, v]) => k !== learn && /^[a-z]{2,3}$/.test(k) && typeof v === 'string'));
      const common = meanings[r.common] || meanings.en || Object.values(meanings)[0];
      r.reveal = { word: w[learn], learning: learn, answer: common, meanings, fastest: best ? best[0].name : null };
      r.msg = M('msg.means', { word: w[learn], meaning: common });
      tv(r, { s: 'reveal', say: w[learn], lang: learn, delay: 500 });
      push(r);
      await sleep(r, 3400);
    }
  } else {
    // Everyone answers their own questions, at their own level, for 30 seconds.
    const end = clock(r) + 30000 / SPEED;
    r.phase = 'speed'; r.mini.left = 30; r.msg = M('msg.speedGo');
    push(r);
    const tick = setInterval(() => {
      if (r.paused) return;
      r.mini.left = Math.max(0, Math.ceil((end - clock(r)) / 1000));
      if (r.mini.left <= 5 && r.mini.left > 0) tv(r, { s: 'tick' });
      push(r);
    }, 1000);
    await Promise.all(r.players.map(async p => {
      while (alive() && r.players.includes(p) && clock(r) < end - 300) {
        const q = makeQuestion(r, p, { ctx: 'speed' });
        const left = (end - clock(r)) / 1000;
        if (left < q.time) { q.time = Math.max(1, left); q.capped = true; }
        const res = await ask(r, p, q);
        if (res.correct) { r.mini.scores[p.id]++; push(r); }
        if (!p.sock) await sleep(r, 1000);
        else await sleep(r, 450);
      }
    }));
    clearInterval(tick);
    if (!alive()) return;
    tv(r, { s: 'whistle' });
  }

  const sc = r.mini.scores;
  r.players.forEach(p => { if (sc[p.id] == null) sc[p.id] = 0; }); // anyone who joined during the minigame
  const order = r.players.slice().sort((a, b) => sc[b.id] - sc[a.id]);
  const prizes = [10, 5, 3];
  r.mini.result = order.map(p => {
    const place = 1 + order.filter(o => sc[o.id] > sc[p.id]).length;
    const prize = sc[p.id] > 0 ? (prizes[place - 1] || 0) : 0;
    p.coins += prize;
    if (prize) fx(p, 'coin', 'fx.coins', { n: prize });
    return { id: p.id, place, score: sc[p.id], prize };
  });
  Object.assign(r, { phase: 'miniend', msg: M('msg.miniResults') });
  tv(r, { s: 'fanfare' });
  push(r);
  await sleep(r, 5500);
}

function finish(r) {
  const order = r.players.slice().sort((a, b) => b.stars - a.stars || b.coins - a.coins);
  r.ranking = order.map(p => ({
    id: p.id, place: 1 + order.filter(o => o.stars > p.stars || (o.stars === p.stars && o.coins > p.coins)).length,
  }));
  Object.assign(r, { phase: 'end', turn: null, q: null, reveal: null, msg: M('msg.gameOver') });
  tv(r, { s: 'fanfare' });
  for (const x of r.ranking) {
    const p = r.players.find(o => o.id === x.id);
    fx(p, x.place === 1 ? 'star' : 'done', x.place === 1 ? 'fx.win' : null);
  }
  push(r);
}

function toLobby(r) {
  r.gen++;
  cancelAll(r);
  Object.assign(r, { phase: 'lobby', turn: null, dice: null, q: null, reveal: null, mini: null, ranking: null, msg: null, round: 0, paused: false, pausedAt: 0 });
  r.players = r.players.filter(p => p.sock);
  r.players.forEach(p => { p.q = null; p.coins = 0; p.stars = 0; p.pos = 0; });
  push(r);
}

// ---------- connections ----------

io.on('connection', s => {
  const hostRoom = () => (s.data.host ? rooms.get(s.data.code) : null);
  const me = () => {
    const r = rooms.get(s.data.code);
    const p = r && r.players.find(x => x.id === s.data.pid);
    return p ? [r, p] : [null, null];
  };
  const reply = cb => (typeof cb === 'function' ? cb : () => {});

  s.on('host:create', (_, cb) => {
    const r = createRoom();
    s.join(r.code); s.join(r.code + ':tv');
    s.data = { code: r.code, host: true };
    reply(cb)({ code: r.code, hostKey: r.hostKey });
    push(r);
  });

  s.on('host:rejoin', (o, cb) => {
    const r = rooms.get(String((o && o.code) || '').toUpperCase());
    if (!r || r.hostKey !== (o && o.hostKey)) return reply(cb)({ ok: false });
    s.join(r.code); s.join(r.code + ':tv');
    s.data = { code: r.code, host: true };
    reply(cb)({ ok: true, code: r.code });
    push(r);
  });

  s.on('host:settings', o => {
    const r = hostRoom();
    if (!r || !o) return;
    // The TV's screen language is the room's common language; it can change at any time.
    if (SPEAKS.includes(o.common) && o.common !== r.common) { r.common = o.common; push(r); }
    if (r.phase !== 'lobby') return;
    if ([3, 5, 8, 10, 15].includes(+o.rounds)) r.settings.rounds = +o.rounds;
    const dir = { nl: 'meaning', en: 'say' }[o.dir] || o.dir; // older TV pages sent 'nl' / 'en'
    if (DIRS.includes(dir)) r.settings.dir = dir;
    push(r);
  });

  s.on('host:start', () => {
    const r = hostRoom();
    if (!r || r.phase !== 'lobby' || !r.players.length) return;
    runGame(r).catch(e => { console.error(e); toLobby(r); });
  });

  s.on('host:skip', () => {
    const r = hostRoom();
    if (!r || !r.turn) return;
    resolve(r, 'roll:' + r.turn, true);
    resolve(r, 'star:' + r.turn, false);
  });

  s.on('host:lobby', () => { const r = hostRoom(); if (r) toLobby(r); });

  s.on('host:pause', on => {
    const r = hostRoom();
    if (!r || ['lobby', 'end'].includes(r.phase)) return;
    if (on && !r.paused) {
      r.paused = true; r.pausedAt = Date.now();
    } else if (!on && r.paused) {
      r.pausedTotal += Date.now() - r.pausedAt;
      r.paused = false; r.pausedAt = 0;
      // Phones get their question again with the time that was left.
      r.players.forEach(p => { if (p.q) sendQuestion(r, p); });
    } else return;
    push(r);
  });

  // The TV can remove anyone in the lobby, and players who have lost their connection during a game.
  s.on('host:kick', pid => {
    const r = hostRoom();
    if (!r) return;
    const p = r.players.find(x => x.id === pid);
    if (!p || (r.phase !== 'lobby' && p.sock)) return;
    if (p.sock) io.to(p.sock).emit('kicked');
    r.players = r.players.filter(x => x !== p);
    // Stop anything the game was waiting for from this player.
    ['roll:', 'star:', 'a:'].forEach(k => resolve(r, k + p.id, null));
    p.q = null;
    if (r.phase !== 'lobby' && !r.players.length) return toLobby(r);
    push(r);
  });

  s.on('p:join', (o, cb) => {
    cb = reply(cb); o = o || {};
    const r = rooms.get(String(o.code || '').trim().toUpperCase());
    if (!r) return cb({ err: M('err.noRoom') });
    const name = String(o.name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    let p = o.pid && r.players.find(x => x.id === o.pid);
    if (!p && name) {
      const same = r.players.find(x => nameKey(x.name) === nameKey(name));
      if (same) {
        if (same.sock && io.sockets.sockets.get(same.sock)) return cb({ err: M('err.nameTaken', { name }) });
        p = same;
      }
    }
    if (!p) {
      if (!name) return cb({ err: M('err.noName') });
      if (r.players.length >= 8) return cb({ err: M('err.full') });
      const taken = r.players.map(x => x.animal);
      const animal = ANIMALS.includes(o.animal) && !taken.includes(o.animal) ? o.animal : ANIMALS.find(a => !taken.includes(a));
      profile(name); // creates the saved player on first join
      // Players can also join a game that has started: they get the starting coins and play from the next turn.
      const late = r.phase !== 'lobby';
      const learning = LEARNABLE.includes(o.learning) ? o.learning : LEARNABLE[0];
      p = { id: id(6), name, animal, level: savedLevel(name, learning), coins: late ? 5 : 0, stars: 0, pos: 0, seen: new Set(), sock: null, q: null, late, speaks: 'en', learning };
      r.players.push(p);
      saveProfiles();
    }
    if (p.sock && p.sock !== s.id) { const old = io.sockets.sockets.get(p.sock); if (old) old.leave(r.code); }
    setPrefs(p, o);
    p.sock = s.id;
    s.join(r.code);
    s.data = { code: r.code, pid: p.id };
    cb({ ok: true, pid: p.id, code: r.code });
    if (p.late) { p.late = false; r.msg = M('msg.joined', { name: p.name }); tv(r, { s: 'yay' }); setTimeout(() => fx(p, 'yourturn', 'fx.welcome'), 600); }
    push(r);
    if (p.q) sendQuestion(r, p);
  });

  s.on('p:update', o => {
    const [r, p] = me();
    if (!r || !o) return;
    setPrefs(p, o); // languages and accessibility settings can change at any time
    if (r.phase !== 'lobby') return push(r);
    if (ANIMALS.includes(o.animal) && !r.players.some(x => x !== p && x.animal === o.animal)) p.animal = o.animal;
    if (+o.level >= 1 && +o.level <= 5) { p.level = +o.level; saveLevel(p); }
    push(r);
  });

  s.on('p:roll', () => { const [r, p] = me(); if (r && !r.paused && r.phase === 'turn' && r.turn === p.id) resolve(r, 'roll:' + p.id, true); });
  s.on('p:star', buy => { const [r, p] = me(); if (r && !r.paused && r.phase === 'star' && r.turn === p.id) resolve(r, 'star:' + p.id, !!buy); });

  s.on('p:answer', o => {
    const [r, p] = me();
    if (!r || r.paused || !p.q || !o || o.id !== p.q.id) return;
    const q = p.q;
    p.q = null; p.answered = true;
    resolve(r, 'a:' + p.id, { correct: q.options[o.choice] === q.answer, ms: clock(r) - q.sent });
    if (q.ctx === 'listen') push(r);
  });

  s.on('p:leave', () => {
    const [r, p] = me();
    if (!r || r.phase !== 'lobby') return;
    r.players = r.players.filter(x => x !== p);
    s.leave(r.code);
    s.data = {};
    push(r);
  });

  s.on('disconnect', () => {
    const [r, p] = me();
    if (r && p.sock === s.id) { p.sock = null; push(r); }
  });

  s.data = s.data || {};
});

// Forget rooms nobody has touched for 3 hours.
setInterval(() => {
  for (const [code, r] of rooms) {
    const empty = !(io.sockets.adapter.rooms.get(code) || new Set()).size;
    if (empty && Date.now() - r.last > 3 * 3600 * 1000) { r.gen++; cancelAll(r); rooms.delete(code); }
  }
}, 10 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log('Dutch Party is running on port ' + PORT);
  console.log('Open http://<this-machine>:' + PORT + '/tv on the TV; phones join by scanning the QR code.');
});
