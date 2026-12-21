'use strict';
// Rooms (one per TV), the game clock, and sending to the screens.
// server.js hands over Socket.IO with setIo() at start-up.

const { rnd, pick, id } = require('./util');
const { STAR_COST, LEARNABLE } = require('./rules');
const MINIGAMES = require('../minigames');
const { BOARDS, BOARD_IDS } = require('./boards');

let io = null;
const setIo = x => { io = x; };
// Sends to one socket (a phone), if it's still there.
const send = (sock, event, data) => { if (sock) io.to(sock).emit(event, data); };
const isConnected = sock => !!(sock && io.sockets.sockets.get(sock));

const SPEED = +process.env.GAME_SPEED || 1; // only for testing: 4 makes every pause 4× shorter
const rawSleep = ms => new Promise(r => setTimeout(r, ms));

// Each room has a game clock that stops while the game is paused,
// so every pause, countdown and answer time freezes and carries on afterwards.
const clock = r => (r.pausedAt || Date.now()) - r.pausedTotal;
async function sleep(r, ms) {
  const until = clock(r) + ms / SPEED;
  while (clock(r) < until) await rawSleep(Math.min(100, Math.max(10, until - clock(r))));
}

const MINIGAME_IDS = MINIGAMES.map(m => m.id);
// Which minigames a new room starts with; the TV changes this in the lobby. DP_MINIGAMES=floor,bridge
// sets a different starting choice (handy for testing).
const DEFAULT_MINIGAMES = (process.env.DP_MINIGAMES || '').split(',').map(x => x.trim()).filter(x => MINIGAME_IDS.includes(x));
if (!DEFAULT_MINIGAMES.length) DEFAULT_MINIGAMES.push(...MINIGAME_IDS);

// The learning language most players in the room share, for shared prompts like the listening game.
function roomLearning(r) {
  const n = {};
  r.players.forEach(p => { n[p.learning] = (n[p.learning] || 0) + 1; });
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || LEARNABLE[0];
}
// The board a game is played on (the TV chooses in the lobby; 'random' picks one each game).
const boardFor = r => BOARDS[r.settings.board] || BOARDS[pick(BOARD_IDS)];
// What the screens need to draw a board.
const boardView = b => ({ id: b.id, layout: b.layout, spaces: b.spaces.map(s => ({ type: s.type, x: s.x, y: s.y, next: s.next })), forks: b.forks, landmarks: b.landmarks, bridge: b.bridge || null });

const rooms = new Map();

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = Array.from({ length: 4 }, () => A[rnd(A.length)]).join(''); } while (rooms.has(c));
  return c;
}

// Everything about the game being played, as it is when none is. Used for a new room, at the start of
// every game and back in the lobby, so a new field only needs adding here to be reset properly.
const freshGame = () => ({
  round: 0, turn: null, dice: null, starAt: null, msg: null, q: null, reveal: null, mini: null, ranking: null,
  paused: false, pausedAt: 0, pausedTotal: 0,
  fork: null, landmark: null, pass: null, duel: null, bridgeOpen: false, bridgeRounds: 0,
  deck: [], lastMini: null, // the shuffled minigames still to come, and the last one played
  solo: null,               // minigame mode: the one minigame being played
  // What the running minigame listens to: taps, a player leaving, the TV's Next, "say it again".
  tap: null, onLeave: null, onSkip: null, again: null,
});

function createRoom() {
  const r = {
    code: newCode(), hostKey: id(8), phase: 'lobby', settings: { rounds: 5, dir: 'mixed', minigames: DEFAULT_MINIGAMES.slice(), order: 'shuffle', board: 'classic' }, common: 'en', board: BOARDS.classic,
    players: [], gen: 0, waits: {}, words: [], last: Date.now(), ...freshGame(),
  };
  rooms.set(r.code, r);
  return r;
}

function publicState(r) {
  return {
    code: r.code, phase: r.phase, settings: r.settings, board: boardView(r.board), boards: BOARD_IDS, fork: r.fork || null, landmark: r.landmark || null, bridgeOpen: !!r.bridgeOpen, duel: r.duel || null, rounds: r.settings.rounds, round: r.round, pass: r.pass || null,
    turn: r.turn, dice: r.dice, starAt: r.starAt, starCost: STAR_COST, msg: r.msg, q: r.q, reveal: r.reveal,
    mini: r.mini, ranking: r.ranking, paused: r.paused, common: r.common, learning: roomLearning(r),
    minigames: MINIGAMES.map(m => ({ id: m.id, team: !!m.team, sides: !!m.sides, minPlayers: m.minPlayers || 1, learning: m.learning || null })),
    solo: r.solo || null, // minigame mode: the one minigame being played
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
// Has the TV say something and waits until it has finished (it reports back with host:said), so the
// next line doesn't cut it off: voices differ a lot in speed, and online ones take a moment to start.
// Waits at least `min` ms (time to read the screen) and at most `max`.
async function speak(r, text, { lang = 'nl', s, delay, min = 0, max = 7000 } = {}) {
  const key = 'said:' + Math.random().toString(36).slice(2, 8);
  const from = clock(r);
  tv(r, { say: text, lang, s, delay, key });
  await wait(r, key, max);
  const left = min - (clock(r) - from);
  if (left > 0) await sleep(r, left);
}
function resolve(r, key, v) { const f = r.waits[key]; if (f) f(v); }
function cancelAll(r) { for (const k of Object.keys(r.waits)) r.waits[k](null); }

module.exports = {
  setIo, send, isConnected, SPEED, clock, sleep, rooms, freshGame, createRoom, publicState, push, M, fx, tv,
  wait, speak, resolve, cancelAll, roomLearning, boardFor, MINIGAME_IDS,
};
