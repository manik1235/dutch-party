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
// A fingerprint of the game's code. Pages compare it when they (re)connect and reload themselves when
// it has changed, so a phone never keeps running an old version after an update.
const BUILD = (() => {
  const h = crypto.createHash('sha1');
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).forEach(e => {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f); else h.update(e.name).update(fs.readFileSync(f));
  });
  ['public', 'minigames', 'lib'].forEach(d => walk(path.join(__dirname, d)));
  h.update(fs.readFileSync(__filename));
  return h.digest('hex').slice(0, 10);
})();
const INTRO_MAX = 45000; // minigame instructions stay up until everyone is ready, or this long
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const WORDS_FILE = path.join(DATA, 'words.json');
const PROFILES_FILE = path.join(DATA, 'players.json');
const DEFAULT_WORDS = path.join(__dirname, 'words.default.json');
const SENTENCES_FILE = path.join(DATA, 'sentences.json');
const DEFAULT_SENTENCES = path.join(__dirname, 'sentences.default.json');

fs.mkdirSync(DATA, { recursive: true });
if (!fs.existsSync(WORDS_FILE)) fs.copyFileSync(DEFAULT_WORDS, WORDS_FILE);

// ---------- words and saved players ----------
// See lib/data.js for the file formats. Old-format files are converted (with a backup) when read.

const Progress = require('./lib/progress');
const { loadWords: readWords, loadSentences: readSentences, loadProfiles, languageCounts, isLang } = require('./lib/data');
const loadWords = () => readWords(WORDS_FILE, DEFAULT_WORDS);
const loadSentences = () => readSentences(SENTENCES_FILE, DEFAULT_SENTENCES);
loadWords(); // convert the lists now, so any conversion message shows at start-up
loadSentences();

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
  return profiles[k] || (profiles[k] = { name: String(name).trim(), levels: {}, answered: 0, correct: 0, progress: {} });
}
// A player's level is kept per learning language.
const savedLevel = (name, lang) => profile(name).levels[lang] || 1;
function saveLevel(p) { profile(p.name).levels[p.learning] = p.level; saveProfiles(); }
// Today in the server's local time, for streaks.
const today = () => new Date().toLocaleDateString('sv-SE');
// What a player has done this game, for the summary at the end.
const newSession = () => ({ asked: 0, right: 0, learned: [], missed: [] });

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

// Minigames live in minigames/ (one file each); see minigames/index.js. Each declares its language roles.
const MINIGAMES = require('./minigames');
const MINIGAME_IDS = MINIGAMES.map(m => m.id);
// Which minigames a new room starts with; the TV changes this in the lobby. DP_MINIGAMES=floor,bridge
// sets a different starting choice (handy for testing).
const DEFAULT_MINIGAMES = (process.env.DP_MINIGAMES || '').split(',').map(x => x.trim()).filter(x => MINIGAME_IDS.includes(x));
if (!DEFAULT_MINIGAMES.length) DEFAULT_MINIGAMES.push(...MINIGAME_IDS);

// The next minigame. 'shuffle' deals the chosen minigames like a shuffled deck: each one comes up once
// before any repeats, and never twice in a row. 'inorder' takes turns in the listed order.
function nextMinigame(r) {
  // Games that split players into teams need enough players: skip them when there are too few.
  const here = r.players.filter(p => p.sock).length;
  const fits = id => (MINIGAMES.find(m => m.id === id).minPlayers || 1) <= here;
  // Only the games the TV chose; if none of them can be played right now, there's no minigame this round.
  const chosen = MINIGAME_IDS.filter(x => r.settings.minigames.includes(x) && fits(x));
  if (!chosen.length) return null;
  if (r.settings.order === 'inorder') return MINIGAMES.find(m => m.id === chosen[(r.round - 1) % chosen.length]);
  r.deck = (r.deck || []).filter(x => chosen.includes(x));
  if (!r.deck.length) {
    r.deck = shuffle(chosen);
    if (r.deck.length > 1 && r.deck[0] === r.lastMini) r.deck.push(r.deck.shift());
  }
  r.lastMini = r.deck.shift();
  return MINIGAMES.find(m => m.id === r.lastMini);
}

// The learning language most players in the room share, for shared prompts like the listening game.
function roomLearning(r) {
  const n = {};
  r.players.forEach(p => { n[p.learning] = (n[p.learning] || 0) + 1; });
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || LEARNABLE[0];
}
const { BOARDS, BOARD_IDS } = require('./lib/boards');
const { makeTeams } = require('./lib/teams');
// The board a game is played on (the TV chooses in the lobby; 'random' picks one each game).
const boardFor = r => BOARDS[r.settings.board] || BOARDS[pick(BOARD_IDS)];
// What the screens need to draw a board.
const boardView = b => ({ id: b.id, layout: b.layout, spaces: b.spaces.map(s => ({ type: s.type, x: s.x, y: s.y, next: s.next })), forks: b.forks, landmarks: b.landmarks });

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
    code: newCode(), hostKey: id(8), phase: 'lobby', settings: { rounds: 5, dir: 'mixed', minigames: DEFAULT_MINIGAMES.slice(), order: 'shuffle', board: 'classic' }, common: 'en', board: BOARDS.classic,
    players: [], round: 0, turn: null, dice: null, starAt: null, msg: null, q: null, reveal: null,
    mini: null, ranking: null, gen: 0, waits: {}, words: [], last: Date.now(),
    paused: false, pausedAt: 0, pausedTotal: 0,
  };
  rooms.set(r.code, r);
  return r;
}

function publicState(r) {
  return {
    code: r.code, phase: r.phase, settings: r.settings, board: boardView(r.board), boards: BOARD_IDS, fork: r.fork || null, landmark: r.landmark || null, rounds: r.settings.rounds, round: r.round, pass: r.pass || null,
    turn: r.turn, dice: r.dice, starAt: r.starAt, starCost: STAR_COST, msg: r.msg, q: r.q, reveal: r.reveal,
    mini: r.mini, ranking: r.ranking, paused: r.paused, common: r.common, learning: roomLearning(r),
    minigames: MINIGAMES.map(m => ({ id: m.id, team: !!m.team, sides: !!m.sides, minPlayers: m.minPlayers || 1 })),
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
  // Which word: spaced repetition from this player's progress (see lib/progress.js).
  const stats = Progress.bank(profile(p.name), learn);
  let pool = Progress.levelPool(r.words.filter(w => w[learn]), stats, L.pools);
  if (pool.length < L.opts) pool = r.words.filter(w => w[learn]);
  const own = ownLanguage(r, p, learn, pool, L.opts) || ownLanguage(r, p, learn, r.words, L.opts);
  pool = pool.filter(w => w[own]);
  let w = word && word[own] ? word : null;
  if (!w) w = Progress.choose(pool, stats, { recent: p.recent });
  p.recent.push(w.id);
  if (p.recent.length > 20) p.recent.shift();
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

// Remembers how a player did on a word, for spaced repetition and the progress screen.
function learnt(r, p, q, correct, ms) {
  const w = r.words.find(x => x.id === q.wid);
  if (!w) return;
  const prof = profile(p.name);
  Progress.markDay(prof, today());
  const { learned } = Progress.record(Progress.bank(prof, q.learning), w, correct, ms);
  const ses = p.session || (p.session = newSession());
  ses.asked++;
  if (correct) ses.right++;
  else if (!ses.missed.includes(w.id)) ses.missed.push(w.id);
  if (learned) { ses.learned.push(w.id); fx(p, 'yay', 'fx.learned', { word: w[q.learning] }); }
  saveProfiles();
}

// Ask one player a question and wait for the answer.
async function ask(r, p, q) {
  q.id = id(4); q.sent = clock(r);
  p.q = q; p.answered = false;
  sendQuestion(r, p);
  const gen = r.gen;
  const v = await wait(r, 'a:' + p.id, q.time * 1000 + 800);
  p.q = null;
  // The game ended while the question was open: it doesn't count, and there's no result to show.
  if (r.gen !== gen) return { correct: false, ms: Infinity };
  const correct = !!(v && v.correct);
  // A question cut short by the end of a minigame, or asked while the phone was away, doesn't count against the level.
  if (v || (!q.capped && p.sock)) { grade(r, p, correct); learnt(r, p, q, correct, v ? v.ms : Infinity); }
  if (p.sock) io.to(p.sock).emit('res', { id: q.id, correct, answer: q.answer, word: q.word, from: q.from, learning: q.learning, timeout: !v });
  return { correct, ms: v ? v.ms : Infinity };
}

// ---------- the game ----------

function pickStar(r) {
  const taken = new Set(r.players.map(p => p.pos));
  const all = r.board.spaces.map((sp, i) => i).filter(i => r.board.spaces[i].type !== 'start');
  const spots = all.filter(i => i !== r.starAt && !taken.has(i));
  return pick(spots.length ? spots : all);
}

async function runGame(r) {
  const g = ++r.gen;
  const alive = () => r.gen === g;
  r.words = loadWords();
  r.sentences = loadSentences();
  for (const p of r.players) { p.coins = 5; p.stars = 0; p.pos = 0; p.recent = []; p.session = newSession(); p.up = 0; p.down = 0; }
  r.ranking = null; r.mini = null;
  r.board = boardFor(r);
  Object.assign(r, { paused: false, pausedAt: 0, pausedTotal: 0, fork: null, landmark: null, pass: null });
  r.starAt = pickStar(r);
  r.round = 1;
  r.deck = []; r.lastMini = null;
  tv(r, { s: 'start' });
  while (alive() && r.round <= r.settings.rounds) {
    for (const p of r.players.slice()) {
      if (!alive()) return;
      if (!r.players.includes(p)) continue;
      await turn(r, p, alive);
      if (alive() && r.players.includes(p)) await seasonPass(r, p, alive);
    }
    if (!alive()) return;
    const mg = nextMinigame(r);
    if (mg) await minigame(r, alive, mg);
    else {
      // No minigame chosen, or none playable with this many players: straight on to the next round.
      Object.assign(r, { phase: 'turn', turn: null, q: null, reveal: null, mini: null });
      r.msg = M(r.settings.minigames.length ? 'msg.noMiniPlayers' : 'msg.noMini');
      push(r);
      await sleep(r, 2200);
    }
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
    const ways = r.board.spaces[p.pos].next;
    p.pos = ways.length > 1 ? await chooseWay(r, p, alive, ways) : ways[0];
    if (!alive()) return;
    tv(r, { s: 'step' });
    push(r);
    await sleep(r, 380);
    if (p.pos === r.starAt) {
      await starStop(r, p, alive);
      if (!alive()) return;
      r.phase = 'moving'; push(r);
    }
  }

  // A landmark next to this space: the TV names it, in Dutch.
  const lm = r.board.landmarks.findIndex(l => l.near.includes(p.pos));
  if (lm >= 0) {
    r.landmark = { i: lm, at: Date.now() };
    if (roomLearning(r) === 'nl') tv(r, { say: r.board.landmarks[lm].nl, lang: 'nl' });
    push(r);
    await sleep(r, 1500);
    if (!alive()) return;
  }

  const space = r.board.spaces[p.pos].type;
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

// An easter egg for Aydan, who asked whether the game would get a season pass. After his first turn
// (any player whose name contains "Aydan"), the TV turns into a garish store offering the "Gouden Klomp
// Pass". It's a joke: nothing can be bought, nothing is asked for, and either button (or the TV's Skip)
// carries on the game. It only ever shows once per player: it's remembered in their profile.
async function seasonPass(r, p, alive) {
  const prof = profile(p.name);
  if (!/aydan/i.test(p.name) || prof.seasonPass || !p.sock) return;
  prof.seasonPass = true;
  saveProfiles();
  Object.assign(r, { phase: 'pass', turn: p.id, dice: null, q: null, reveal: null, pass: { pid: p.id, result: null }, msg: M('msg.passOffer') });
  tv(r, { s: 'fanfare' });
  fx(p, 'bonus', 'fx.passOffer');
  push(r);
  const v = await wait(r, 'pass:' + p.id, 45000);
  if (!alive()) return;
  r.pass.result = v === 'buy' ? 'buy' : 'no';
  r.msg = M(v === 'buy' ? 'msg.passDeclined' : 'msg.passWise');
  tv(r, { s: v === 'buy' ? 'boo' : 'coin' });
  push(r);
  await sleep(r, 4200);
  r.pass = null;
}

// At a fork, the player picks a way on their phone (the TV shows both). Bots and absent players get one
// at random after a while.
async function chooseWay(r, p, alive, ways) {
  const opts = r.board.forks[p.pos] || ways.map(to => ({ to, nl: '', en: '' }));
  r.fork = { pid: p.id, at: p.pos, options: opts };
  r.phase = 'fork';
  r.msg = M('msg.fork', { name: p.name });
  fx(p, 'yourturn', 'fx.chooseWay');
  push(r);
  const v = await wait(r, 'fork:' + p.id, p.sock ? 20000 : 1500);
  // The game may have ended (or this player been removed) while they were choosing: then touch nothing,
  // or the lobby would be overwritten with this turn's state.
  if (!alive()) return ways[0];
  r.fork = null;
  r.phase = 'moving';
  const pickTo = typeof v === 'number' && ways.includes(v) ? v : pick(ways);
  r.msg = M('msg.wentWay', { name: p.name, way: (opts.find(o => o.to === pickTo) || {}).nl || '' });
  push(r);
  return pickTo;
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

// What a minigame can use: the room, timing that respects pause, questions, sounds and messages.
function gameContext(r, alive) {
  return {
    r, alive, M, pick, shuffle, id, SPEED,
    players: () => r.players.slice(),
    clock: () => clock(r),
    sleep: ms => sleep(r, ms),
    push: () => push(r),
    tv: o => tv(r, o),
    fx,
    ask: (p, q) => ask(r, p, q),
    makeQuestion: (p, o) => makeQuestion(r, p, o),
    // Records an answer for learning progress (spaced repetition), for games that ask their own way.
    learnt: (p, q, correct, ms) => learnt(r, p, q, correct, ms),
    roomLearning: () => roomLearning(r),
    // The team's level for shared games: the rounded average of everyone's level.
    teamLevel: () => Math.max(1, Math.round(r.players.reduce((n, p) => n + p.level, 0) / Math.max(1, r.players.length))),
    // An entry's forms in every language except the one being learned: { en: 'dog', … }.
    meanings: (w, learn) => Object.fromEntries(Object.entries(w).filter(([k, v]) => k !== learn && isLang(k) && typeof v === 'string')),
  };
}

async function minigame(r, alive, mg) {
  Object.assign(r, {
    phase: 'intro', turn: null, q: null, reveal: null,
    mini: { type: mg.id, team: !!mg.team, music: mg.music, scores: Object.fromEntries(r.players.map(p => [p.id, 0])), i: 0, n: 0, left: 0, result: null },
    msg: M(mg.msg),
  });
  // Games with sides: the teams are made now, so the instructions can show who's on which team.
  if (mg.sides) r.mini.sides = makeTeams(r.players.filter(p => p.sock), roomLearning(r));
  tv(r, { s: 'mini' });
  push(r);
  // The instructions stay up until every connected player taps "I'm ready" (or the TV starts it).
  const until = clock(r) + INTRO_MAX / SPEED;
  r.mini.ready = {};
  r.mini.left = Math.ceil(INTRO_MAX / 1000);
  await sleep(r, 1500);
  while (alive() && clock(r) < until) {
    const waiting = r.players.filter(p => p.sock && !r.mini.ready[p.id]);
    if (!waiting.length) break;
    const left = Math.ceil((until - clock(r)) / 1000);
    if (left !== r.mini.left) { r.mini.left = left; push(r); }
    await sleep(r, 200);
  }
  if (!alive()) return;
  r.mini.ready = null;
  const out = await mg.run(gameContext(r, alive));
  if (!alive() || !out) return;

  if (out.team) {
    // Team games: everyone gets the same reward.
    const { done, prize, crossed, unit } = out.team;
    r.mini.teamResult = { done, prize, crossed: !!crossed, unit: unit || 'tv.teamIslands' };
    r.mini.result = r.players.map(p => {
      p.coins += prize;
      if (prize) fx(p, 'coin', 'fx.coins', { n: prize });
      return { id: p.id, place: 1, score: done, prize };
    });
  } else {
    const sc = out.scores;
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
  }
  Object.assign(r, { phase: 'miniend', msg: M('msg.miniResults') });
  tv(r, { s: 'fanfare' });
  push(r);
  await sleep(r, 5500);
}

function finish(r) {
  const order = r.players.slice().sort((a, b) => b.stars - a.stars || b.coins - a.coins);
  r.ranking = order.map(p => {
    const ses = p.session || newSession();
    const show = id => { const w = r.words.find(x => x.id === id); return w ? { word: w[p.learning], meaning: w[p.speaks] || w.en || '' } : null; };
    // Only words that are still known at the end count as learned, and those aren't "to practise".
    const stats = Progress.bank(profile(p.name), p.learning);
    const known = id => Progress.isKnown(stats[id], r.words.find(x => x.id === id));
    return {
      id: p.id, place: 1 + order.filter(o => o.stars > p.stars || (o.stars === p.stars && o.coins > p.coins)).length,
      // What this player practised: shown on their phone and, briefly, on the TV.
      asked: ses.asked, right: ses.right, learned: ses.learned.filter(known).map(show).filter(Boolean),
      missed: ses.missed.filter(id => !known(id)).map(show).filter(Boolean).slice(0, 8), streak: Progress.currentStreak(profile(p.name), today()),
    };
  });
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
  r.tap = null;
  r.onLeave = null;
  cancelAll(r);
  Object.assign(r, { phase: 'lobby', turn: null, dice: null, q: null, reveal: null, mini: null, ranking: null, msg: null, round: 0, paused: false, pausedAt: 0, fork: null, landmark: null, pass: null });
  r.players = r.players.filter(p => p.sock);
  r.players.forEach(p => { p.q = null; p.coins = 0; p.stars = 0; p.pos = 0; });
  push(r);
}

// ---------- connections ----------

io.on('connection', s => {
  s.emit('build', BUILD);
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
    if (BOARD_IDS.includes(o.board) || o.board === 'random') { r.settings.board = o.board; if (r.phase === 'lobby') r.board = BOARDS[o.board] || BOARDS.classic; }
    const dir = { nl: 'meaning', en: 'say' }[o.dir] || o.dir; // older TV pages sent 'nl' / 'en'
    if (DIRS.includes(dir)) r.settings.dir = dir;
    if (Array.isArray(o.minigames)) {
      const chosen = MINIGAME_IDS.filter(x => o.minigames.includes(x));
      r.settings.minigames = chosen; // none is fine too: then it's just the board
    }
    if (['shuffle', 'inorder'].includes(o.order)) r.settings.order = o.order;
    push(r);
  });

  s.on('host:start', () => {
    const r = hostRoom();
    if (!r || r.phase !== 'lobby' || !r.players.length) return;
    runGame(r).catch(e => { console.error(e); toLobby(r); });
  });

  // "Say it again": the TV's speaker button, or a phone's. The running minigame decides what to say
  // (r.again), and it's rate-limited so a mashed button doesn't stutter.
  const again = r => {
    if (!r || r.paused || typeof r.again !== 'function' || Date.now() - (r.againAt || 0) < 1500) return;
    r.againAt = Date.now();
    r.again();
  };
  s.on('host:again', () => again(hostRoom()));
  s.on('p:again', () => { const [r] = me(); again(r); });

  s.on('host:skip', () => {
    const r = hostRoom();
    if (r && r.phase === 'intro' && r.mini && r.mini.ready) { r.players.forEach(p => { r.mini.ready[p.id] = true; }); return push(r); }
    if (!r || !r.turn) return;
    resolve(r, 'roll:' + r.turn, true);
    resolve(r, 'star:' + r.turn, false);
    resolve(r, 'fork:' + r.turn, null); // a fork: a way at random
    resolve(r, 'pass:' + r.turn, 'no'); // the season pass: "no thanks"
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
    if (r.onLeave) r.onLeave(p); // a team game hands their tiles to someone else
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
      p = { id: id(6), name, animal, level: savedLevel(name, learning), coins: late ? 5 : 0, stars: 0, pos: 0, recent: [], session: newSession(), sock: null, q: null, late, speaks: 'en', learning };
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

  s.on('p:ready', () => {
    const [r, p] = me();
    if (r && r.phase === 'intro' && r.mini && r.mini.ready && !r.mini.ready[p.id]) { r.mini.ready[p.id] = true; push(r); }
  });
  s.on('p:tile', o => { const [r, p] = me(); if (r && !r.paused && r.tap) r.tap(p, o); });
  s.on('p:pass', v => { const [r, p] = me(); if (r && r.phase === 'pass' && r.pass && r.pass.pid === p.id && !r.pass.result) resolve(r, 'pass:' + p.id, v === 'buy' ? 'buy' : 'no'); });
  s.on('p:fork', to => { const [r, p] = me(); if (r && !r.paused && r.phase === 'fork' && r.fork && r.fork.pid === p.id) resolve(r, 'fork:' + p.id, +to); });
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

  // A player's learning progress, for the "My words" screen on their phone.
  s.on('p:progress', (o, cb) => {
    cb = reply(cb);
    const [r, p] = me();
    if (!p) return cb({ err: true });
    const words = r.words && r.words.length ? r.words : loadWords();
    const prof = profile(p.name);
    cb({ ...Progress.summary(words, Progress.bank(prof, p.learning), p.learning, p.speaks), lang: p.learning, streak: Progress.currentStreak(prof, today()), best: (prof.streak && prof.streak.best) || 0 });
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
