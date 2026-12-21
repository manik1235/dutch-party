'use strict';
// The game itself: rounds of turns on the board, then a minigame, then the results.
// Everything that waits uses the room's game clock (see lib/rooms.js), so it all freezes while paused.

const Progress = require('./progress');
const { isLang } = require('./data');
const { rnd, pick, shuffle, id } = require('./util');
const { STAR_COST, DUEL_COINS, BRIDGE_CHANCE, INTRO_MAX } = require('./rules');
const { loadWords, loadSentences, profile, saveProfiles, today, newSession } = require('./players');
const { SPEED, clock, sleep, push, M, fx, tv, wait, speak, cancelAll, roomLearning, boardFor, MINIGAME_IDS } = require('./rooms');
const { makeQuestion, ask, learnt } = require('./questions');
const { makeTeams } = require('./teams');
const MINIGAMES = require('../minigames');

// Minigames live in minigames/ (one file each; see minigames/index.js).
// The next minigame. 'shuffle' deals the chosen minigames like a shuffled deck: each one comes up once
// before any repeats, and never twice in a row. 'inorder' takes turns in the listed order.
function nextMinigame(r) {
  // Games that split players into teams need enough players: skip them when there are too few.
  const here = r.players.filter(p => p.sock).length;
  // Some games only exist for one learning language so far (their scenery is written in it).
  const fits = id => { const m = MINIGAMES.find(x => x.id === id); return (m.minPlayers || 1) <= here && (!m.learning || m.learning.includes(roomLearning(r))); };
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

function pickStar(r) {
  const taken = new Set(r.players.map(p => p.pos));
  const all = r.board.spaces.map((sp, i) => i).filter(i => r.board.spaces[i].type !== 'start');
  const spots = all.filter(i => i !== r.starAt && !taken.has(i));
  return pick(spots.length ? spots : all);
}

// A fresh game: words, players and the board set up, everyone at the start with 5 coins.
function setUp(r) {
  r.words = loadWords();
  r.sentences = loadSentences();
  for (const p of r.players) { p.coins = 5; p.stars = 0; p.pos = 0; p.recent = []; p.session = newSession(); p.up = 0; p.down = 0; }
  r.ranking = null; r.mini = null;
  r.board = boardFor(r);
  Object.assign(r, { paused: false, pausedAt: 0, pausedTotal: 0, fork: null, landmark: null, pass: null, bridgeOpen: false, bridgeRounds: 0, duel: null, solo: null, onSkip: null });
}

// Minigame mode, from the lobby's minigame list: just that one minigame with the players in the lobby,
// then back to the lobby. Coins and stars don't carry over (every game starts afresh); learning
// progress counts as usual, as the answers are real.
async function runMinigame(r, mg) {
  const g = ++r.gen;
  const alive = () => r.gen === g;
  setUp(r);
  r.solo = mg.id;
  r.round = 1;
  await minigame(r, alive, mg);
  if (alive()) toLobby(r);
}

async function runGame(r) {
  const g = ++r.gen;
  const alive = () => r.gen === g;
  setUp(r);
  r.starAt = pickStar(r);
  r.round = 1;
  r.deck = []; r.lastMini = null;
  tv(r, { s: 'start' });
  while (alive() && r.round <= r.settings.rounds) {
    await bridgeRound(r, alive);
    if (!alive()) return;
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
    push(r);
    if (roomLearning(r) === 'nl') await speak(r, r.board.landmarks[lm].nl, { min: 1500 });
    else await sleep(r, 1500);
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
  } else if (space === 'duel') {
    await duel(r, p, alive);
  } else if (space === 'q') {
    await spaceQuestion(r, p, alive);
  } else {
    await sleep(r, 600);
  }
}

// A question space: a question for this player, 5 coins if it's right.
async function spaceQuestion(r, p, alive) {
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
}

// A duel: this player against another, picked at random. The TV says a word in the language being
// learned; both pick its meaning on their phone (each at their own level). The fastest right answer
// takes DUEL_COINS from the other. With nobody else to duel, it's an ordinary question.
async function duel(r, p, alive) {
  const others = r.players.filter(x => x !== p && x.sock);
  if (!others.length) return spaceQuestion(r, p, alive);
  const o = pick(others);
  const learn = roomLearning(r);
  const qa = makeQuestion(r, p, { ctx: 'duel', dir: 'meaning', learn });
  const word = r.words.find(w => w.id === qa.wid);
  const qb = makeQuestion(r, o, { ctx: 'duel', dir: 'meaning', learn, word });
  r.duel = { a: p.id, b: o.id, word: qa.word, learning: learn, time: Math.max(qa.time, qb.time), at: Date.now(), result: null };
  Object.assign(r, { phase: 'duel', reveal: null, q: null, msg: M('msg.duel', { a: p.name, b: o.name }) });
  fx(p, 'yourturn', 'fx.duel', { name: o.name });
  fx(o, 'yourturn', 'fx.duel', { name: p.name });
  push(r);
  await speak(r, 'Duel! ' + p.name + ' tegen ' + o.name + '!', { s: 'sparkle', min: 2200 });
  if (!alive()) return;
  r.duel.asking = true;
  push(r);
  tv(r, { say: qa.word, lang: learn });
  const [ra, rb] = await Promise.all([ask(r, p, qa), ask(r, o, qb)]);
  if (!alive() || !r.duel) return;
  // The winner: right, and faster (a draw on time is very unlikely; then the player whose space it is wins).
  const win = ra.correct && (!rb.correct || ra.ms <= rb.ms) ? p : rb.correct ? o : null;
  const lose = win === p ? o : win === o ? p : null;
  const coins = win ? Math.min(DUEL_COINS, lose.coins) : 0;
  if (win) {
    lose.coins -= coins; win.coins += coins;
    fx(win, 'coin', 'fx.duelWon', { n: coins });
    fx(lose, 'lose', coins ? 'fx.duelLost' : null, { n: coins });
  }
  r.duel.asking = false;
  r.duel.result = { winner: win ? win.id : null, coins, answer: qa.answer, meanings: { [p.id]: qa.answer, [o.id]: qb.answer }, right: { [p.id]: ra.correct, [o.id]: rb.correct } };
  r.msg = win ? M(coins ? 'msg.duelWin' : 'msg.duelWinBroke', { name: win.name, other: lose.name, n: coins }) : M('msg.duelNobody');
  push(r);
  await speak(r, win ? win.name + ' wint!' : 'Niemand wint.', { s: win ? 'fanfare' : 'aww', delay: 300, min: 4000 });
  r.duel = null;
}

// The drawbridge, on boards that have one: at the start of each round it may open (up, for the boats)
// or close again. While it's open, nobody can take the way over it. It stays open one or two rounds.
async function bridgeRound(r, alive) {
  const b = r.board.bridge;
  if (!b) return;
  const was = !!r.bridgeOpen;
  let open = was;
  if (was) open = r.bridgeRounds < 2 && Math.random() < 0.4; // close again soon
  else open = r.round > 1 && Math.random() < BRIDGE_CHANCE;
  r.bridgeRounds = open ? r.bridgeRounds + 1 : 0;
  if (open === was) return;
  r.bridgeOpen = open;
  Object.assign(r, { phase: 'turn', turn: null, dice: null, q: null, reveal: null, msg: M(open ? 'msg.bridgeOpen' : 'msg.bridgeClosed') });
  push(r);
  await speak(r, open ? 'De brug is open!' : 'De brug is weer dicht.', { s: open ? 'boo' : 'coin', min: 2400 });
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
  if (!r.players.includes(p)) { r.pass = null; return; } // removed meanwhile: on with the game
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
  // The drawbridge is open: that way is closed, so the player goes the other way (no choice to make).
  const b = r.board.bridge;
  if (r.bridgeOpen && b && b.fork === p.pos) {
    const to = ways.find(w => w !== b.way);
    const way = opts.find(o => o.to === to) || {};
    r.msg = M('msg.bridgeDetour', { name: p.name, way: way.nl || '' });
    push(r);
    await speak(r, 'De brug is open.', { min: 1800 });
    return to;
  }
  r.fork = { pid: p.id, at: p.pos, options: opts };
  r.phase = 'fork';
  r.msg = M('msg.fork', { name: p.name });
  fx(p, 'yourturn', 'fx.chooseWay');
  push(r);
  const v = await wait(r, 'fork:' + p.id, p.sock ? 20000 : 1500);
  // The game may have ended (or this player been removed) while they were choosing: then touch nothing,
  // or the lobby would be overwritten with this turn's state.
  if (!alive()) { if (r.fork && r.fork.pid === p.id) r.fork = null; return ways[0]; }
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
// The waiting loop every minigame needs: phones tap (p:tile goes to onTap) until stop(value) is called or
// the time is up. Time is on the game clock, so it freezes while paused, and r.mini.left counts down on
// the TV, with a tick in the last `tickFrom` seconds. onTick(stop) runs every `every` ms (not while paused),
// just before the countdown.
// Resolves with stop()'s value, or `timeout` when the time ran out or the game ended.
//   until     game-clock time to stop at (a number, or a function for a deadline that moves)
//   countdown false to leave r.mini.left alone
function taps(r, alive, { until, onTap, onTick, onLeave, every = 100, tickFrom = 5, countdown = true, timeout = null }) {
  return new Promise((done, failed) => {
    let over = false;
    const end = () => (typeof until === 'function' ? until() : until);
    const stop = v => {
      if (over) return;
      over = true; clearInterval(watch); r.tap = null; r.onLeave = null;
      done(v === undefined ? timeout : v);
    };
    if (countdown) { r.mini.left = Math.max(0, Math.ceil((end() - clock(r)) / 1000)); push(r); }
    const watch = setInterval(() => {
      if (!alive() || clock(r) >= end()) return stop(timeout);
      if (r.paused) return;
      if (onTick) {
        // A mistake here ends the game properly (back to the lobby), instead of stopping the server.
        try { onTick(stop); } catch (e) { failed(e); return stop(timeout); }
        if (over) return;
      }
      if (countdown) {
        const left = Math.max(0, Math.ceil((end() - clock(r)) / 1000));
        if (left !== r.mini.left) { r.mini.left = left; if (left <= tickFrom && left > 0) tv(r, { s: 'tick' }); push(r); }
      }
    }, every);
    r.tap = (p, o) => (!over && !r.paused && onTap ? onTap(p, o || {}, stop) : null);
    if (onLeave) r.onLeave = () => { if (!over) onLeave(stop); };
  });
}

function gameContext(r, alive) {
  return {
    r, alive, M, pick, shuffle, id, SPEED,
    players: () => r.players.slice(),
    clock: () => clock(r),
    sleep: ms => sleep(r, ms),
    push: () => push(r),
    tv: o => tv(r, o),
    // Has the TV say something and waits until it's done (see speak() in lib/rooms.js).
    speak: (text, o) => speak(r, text, o),
    fx,
    ask: (p, q) => ask(r, p, q),
    // A minigame's time limit in ms: `n` seconds, longer for the player who asked for the most "more
    // time" (p.more), and shorter under GAME_SPEED for tests.
    seconds: n => (n * 1000 * (1 + Math.max(0, ...r.players.map(p => p.more || 0)) / 100)) / SPEED,
    taps: o => taps(r, alive, o),
    makeQuestion: (p, o) => makeQuestion(r, p, o),
    // Records an answer for learning progress (spaced repetition), for games that ask their own way.
    learnt: (p, q, correct, ms) => learnt(r, p, q, correct, ms),
    // A shared word for a minigame, from `pool`, leaving out the ids in `used` (if it can): what the
    // players present are learning comes up more often than what they all know (see lib/progress.js).
    sharedWord(pool, used) {
      const fresh = used ? pool.filter(w => !used.has(w.id)) : pool;
      const learn = roomLearning(r);
      const stats = r.players.filter(p => p.sock).map(p => Progress.bank(profile(p.name), learn));
      return Progress.chooseShared(fresh.length ? fresh : pool, stats);
    },
    // A player showed they know a shared word (spelled it, recognised it): it counts as practice, like
    // a right answer (see learnt() in lib/questions.js). Only successes count: a miss in a game like
    // this says less than a missed question.
    practised(p, word, ms) {
      learnt(r, p, { wid: word.id, learning: roomLearning(r) }, true, ms);
    },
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
  Object.assign(r, { phase: 'lobby', turn: null, dice: null, q: null, reveal: null, mini: null, ranking: null, msg: null, round: 0, paused: false, pausedAt: 0, fork: null, landmark: null, pass: null, bridgeOpen: false, duel: null, solo: null, onSkip: null });
  r.players = r.players.filter(p => p.sock);
  r.players.forEach(p => { p.q = null; p.coins = 0; p.stars = 0; p.pos = 0; });
  push(r);
}

module.exports = { runGame, runMinigame, toLobby };
