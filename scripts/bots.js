#!/usr/bin/env node
'use strict';
// Plays whole games against a fresh server with bot players, to check that nothing is broken.
//
//   npm test                                 3 bots, 15 rounds: every minigame at least once (a few minutes)
//   node scripts/bots.js --only hide         just one minigame, 3 rounds (well under a minute)
//   node scripts/bots.js --players 5 --rounds 8 --board classic
//
// How the bots play each minigame, and what's checked during it, is in that minigame's file
// (module.exports.test: play, check, done). This file plays the board and checks the game as a whole.
//
// It starts its own server on a spare port with a temporary data folder, so it never touches
// the real data/ folder or a game that's running. Exit code 0 means every check passed.

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { io } = require('socket.io-client');

const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? (typeof def === 'number' ? +process.argv[i + 1] : process.argv[i + 1]) : def; };
const PLAYERS = Math.min(7, Math.max(1, arg('players', 3)));
const BOARD = arg('board', 'grachten'); // the canal board has forks and landmarks to test
const MINIGAMES = require('../minigames');
const ONLY = arg('only', null) ? arg('only', '').split(',') : null; // play only these minigames
if (ONLY && ONLY.some(id => !MINIGAMES.some(m => m.id === id))) { console.log('No minigame called ' + ONLY.join(', ') + '. There are: ' + MINIGAMES.map(m => m.id).join(', ')); process.exit(1); }
const ROUNDS = arg('rounds', ONLY ? 3 : 15); // 15 (a lobby choice) plays every minigame at least once
const SPEED = arg('speed', 8);
const LIMIT_MS = 8 * 60 * 1000; // a full game takes about 3.5 minutes

const PORT = 3900 + Math.floor(Math.random() * 90);
const URL = 'http://localhost:' + PORT;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dutch-party-test-'));
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's ', ...a);

const problems = [];
// Every message the server sends must be a key that exists in the English locale file.
const EN = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'locales', 'en.json'), 'utf8'));
const checkMsg = (where, m) => { if (m && !(m.k in EN)) fail(where + ' sent unknown text key "' + m.k + '"'); if (typeof m === 'string' && m) fail(where + ' sent plain text instead of a key: ' + m); };
const fail = msg => { problems.push(msg); log('PROBLEM: ' + msg); };

let server;
let serverErr = '';
const sockets = [];
const tappers = [];

function finish(code) {
  sockets.forEach(s => s.close());
  for (const t of tappers) clearInterval(t);
  if (server) server.kill();
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) { /* */ }
  if (serverErr.trim()) { console.log('\nServer errors:\n' + serverErr); code = 1; }
  console.log(code === 0 && !problems.length ? '\nAll checks passed.' : '\nFAILED:\n- ' + (problems.join('\n- ') || 'see above'));
  process.exit(code === 0 && !problems.length ? 0 : 1);
}

// Old-format data files, as an earlier version of the game saved them, to check they're converted.
function writeOldData() {
  const words = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'words.default.json'), 'utf8')).map(w => ({ nl: w.nl, en: w.en, lvl: w.lvl }));
  fs.writeFileSync(path.join(dataDir, 'words.json'), JSON.stringify(words));
  fs.writeFileSync(path.join(dataDir, 'players.json'), JSON.stringify({ anna: { name: 'Anna', level: 3, answered: 10, correct: 7 } }));
}
// Learning progress: every answer is saved per word, the end screen has a summary, and phones can
// ask for their progress.
async function checkProgress(s, all) {
  const bots = all.filter(b => s.players.some(p => p.id === b.pid)); // not the one removed by the TV
  for (const b of bots) {
    const r = s.ranking.find(x => x.id === b.pid);
    if (b.questions && (!r || !(r.asked > 0))) fail(b.name + "'s end summary has no words practised");
    if (r && r.right > r.asked) fail(b.name + ' has more right answers than questions in the summary');
  }
  await pause(800); // players.json is saved shortly after changes
  const players = JSON.parse(fs.readFileSync(path.join(dataDir, 'players.json'), 'utf8'));
  for (const b of bots) {
    const prog = players[b.name.toLowerCase()] && players[b.name.toLowerCase()].progress;
    const n = prog && prog.nl ? Object.keys(prog.nl).length : 0;
    if (b.questions && !n) fail(b.name + ' has no word progress saved');
    if (b.questions && !(players[b.name.toLowerCase()].streak || {}).days) fail(b.name + ' has no streak saved');
  }
  if (!bots[0].questions) return; // a short game (--only) where nobody landed on a question
  const d = await new Promise(res => bots[0].s.emit('p:progress', null, res));
  if (!d || d.err || d.known + d.learning + d.fresh !== d.total || !(d.learning + d.known > 0) || !(d.streak >= 1)) fail('the progress screen data looks wrong: ' + JSON.stringify(d && { ...d, tricky: d.tricky && d.tricky.length, recent: d.recent && d.recent.length }));
  else log(`progress for ${bots[0].name}: ${d.known} known, ${d.learning} practising, ${d.fresh} new, ${d.tricky.length} tricky, streak ${d.streak}`);
  await checkPractice(bots[0], d);
}

// A "practise my tricky words" round, answered right, on the first bot's phone.
async function checkPractice(b, before) {
  const call = (ev, o) => new Promise(res => b.s.emit(ev, o, res));
  let d = await call('p:practice', { start: true });
  if (!before.practice) { if (!d.none) fail('practice: offered no words, but a round started'); return; }
  if (!d.q) return fail('practice: no first question: ' + JSON.stringify(d));
  let n = 0, total = d.q.total;
  while (d.q && n < 20) {
    n++;
    const q = d.q;
    const r = await call('p:practiceAnswer', { id: q.id, i: Math.floor(Math.random() * q.options.length) });
    if (!r || r.err || typeof r.correct !== 'boolean' || !r.answer) return fail('practice: a bad answer reply: ' + JSON.stringify(r));
    const again = await call('p:practiceAnswer', { id: q.id, i: 0 });
    if (!again.err) fail('practice: the same question was answered twice');
    d = await call('p:practice', {});
  }
  if (!d.done || d.total !== total || n !== total) return fail('practice: the round did not end after its words: ' + JSON.stringify(d));
  log(`practice round: ${d.right} of ${d.total} right`);
}

function checkConvertedData() {
  const files = fs.readdirSync(dataDir);
  const words = JSON.parse(fs.readFileSync(path.join(dataDir, 'words.json'), 'utf8'));
  if (!words.every(w => typeof w.id === 'string' && w.nl && w.en)) fail('words.json was not converted to words with ids');
  if (new Set(words.map(w => w.id)).size !== words.length) fail('converted words.json has duplicate ids');
  if (!files.some(f => /^words\.before-.*\.json$/.test(f))) fail('no backup of the old words.json');
  if (!files.some(f => /^players\.before-.*\.json$/.test(f))) fail('no backup of the old players.json');
  const players = JSON.parse(fs.readFileSync(path.join(dataDir, 'players.json'), 'utf8'));
  if (!players.anna || !players.anna.levels || 'level' in players.anna) fail('players.json was not converted to levels per language');
  log('old-format data files converted, with backups');
}

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, GAME_SPEED: String(SPEED), PUBLIC_URL: '', DP_TEST: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout.on('data', d => { if (/running on port/.test(String(d))) resolve(); });
    server.stderr.on('data', d => { serverErr += d; });
    server.on('exit', c => reject(new Error('server exited with code ' + c)));
    setTimeout(() => reject(new Error('server did not start')), 30000); // slow disks can take a while
  });
}

const connect = () => { const s = io(URL, { transports: ['websocket'] }); sockets.push(s); return s; };
const emit = (s, ev, data) => new Promise(res => s.emit(ev, data, res));
const pause = ms => new Promise(r => setTimeout(r, ms));

// A bot rolls when it's its turn, buys stars, and answers every question with a random choice.
function bot(code, name) {
  const s = connect();
  const me = { name, s, pid: null, answered: 0, right: 0, questions: 0 };
  s.on('state', st => {
    me.lastState = st;
    me.stateAt = Date.now();
    if (st.paused) return;
    if (st.phase === 'turn' && st.turn === me.pid) setTimeout(() => s.emit('p:roll'), 30);
    if (st.phase === 'star' && st.turn === me.pid) setTimeout(() => s.emit('p:star', true), 30);
    if (st.phase === 'fork' && st.fork && st.fork.pid === me.pid && me.forkAt !== st.fork.at + ':' + st.round + ':' + st.turn) {
      me.forkAt = st.fork.at + ':' + st.round + ':' + st.turn;
      const o = st.fork.options[Math.floor(Math.random() * st.fork.options.length)];
      setTimeout(() => s.emit('p:fork', o.to), 40);
    }
    if (st.phase === 'intro' && st.mini.ready && !st.mini.ready[me.pid]) setTimeout(() => s.emit('p:ready'), 50 + Math.random() * 300);
  });
  s.on('q', q => {
    me.questions++;
    if (!Array.isArray(q.options) || q.options.length < 2) fail(name + ' got a question with too few options');
    if (new Set(q.options).size !== q.options.length) fail(name + ' got duplicate options: ' + q.options.join(', '));
    setTimeout(() => s.emit('p:answer', { id: q.id, choice: Math.floor(Math.random() * q.options.length) }), 40 + Math.random() * 200);
  });
  s.on('res', r => { me.answered++; if (r.correct) me.right++; });
  // In a minigame, each one's own bot plays (see `test` in its file in minigames/).
  me.tapper = setInterval(() => {
    const st = me.lastState;
    if (!st || st.paused || !st.mini) return;
    const tap = o => s.emit('p:tile', o);
    for (const mg of MINIGAMES) if (mg.test && mg.test.play) mg.test.play(st, me, tap);
  }, 150);
  tappers.push(me.tapper);
  s.on('fx', o => checkMsg('fx to ' + name, o.m));
  s.on('q', q => {
    if (!q.from || !q.to || !q.learning) fail('question without from/to/learning languages');
    // Everyone learns Dutch; answers are in their own language, or English for Bram, who speaks Dutch.
    if (q.learning !== 'nl' || ![q.from, q.to].includes('nl') || q.from === q.to || ![q.from, q.to].includes('en')) fail(name + ' got a question from ' + q.from + ' to ' + q.to + ' while learning ' + q.learning);
    // Anna asked for double time: her full-length questions must be 2× a level's time (20, 18, 15, 12 or 10 s).
    if (q.ctx !== 'speed') {
      const base = [20, 18, 15, 12, 10].map(x => x * 1000);
      const want = name === 'Anna' ? base.map(x => x * 2) : base;
      if (!want.includes(q.total)) fail(name + ' got ' + q.total / 1000 + ' s for a question, expected one of ' + want.map(x => x / 1000).join('/'));
    }
  });
  me.join = async () => {
    const r = await emit(s, 'p:join', { code, name, speaks: name === 'Bram' ? 'nl' : 'en', learning: 'nl', more: name === 'Anna' ? 100 : 0 });
    if (!r || r.err) throw new Error(name + ' could not join: ' + (r && r.err));
    me.pid = r.pid;
  };
  return me;
}

(async () => {
  setTimeout(() => { fail('game did not finish within ' + LIMIT_MS / 60000 + ' minutes'); finish(1); }, LIMIT_MS).unref();
  writeOldData();
  await startServer();
  log('server up on port ' + PORT + ' (speed ×' + SPEED + ')');

  const host = connect();
  let firstState = null;
  host.on('state', s => { firstState = s; });
  // Like a real TV: say when it has finished a line the game waits for (here at once).
  host.on('tv', o => { if (o.key) host.emit('host:said', o.key); });
  const st0 = () => firstState;
  const { code } = await emit(host, 'host:create', null);
  log('room ' + code);

  const names = ['Anna', 'Bram', 'Cas', 'Daan', 'Eva', 'Fenna', 'Gijs'].slice(0, PLAYERS);
  const bots = names.map(n => bot(code, n));
  for (const b of bots) await b.join();
  log(PLAYERS + ' players joined');
  await pause(200);
  const anna = st0().players.find(p => p.name === 'Anna');
  if (!anna || anna.level !== 3) fail('Anna\'s saved level 3 (old format) was not kept: ' + (anna && anna.level));

  // Joining with a name that's already connected must be refused.
  const dupe = connect();
  const d = await emit(dupe, 'p:join', { code, name: names[0] });
  if (!d.err) fail('a second player with the same name was allowed in');
  else checkMsg('join error', d.err);

  host.emit('host:settings', Object.assign({ rounds: ROUNDS, dir: 'mixed', board: BOARD }, ONLY ? { minigames: ONLY } : {}));
  await pause(100);

  const seen = new Set();
  let st = null;
  let late = null;
  let pauseTested = false;
  let kickTested = false;
  const seenTeam = new Set();
  // Each minigame's checks (see `test` in its file), with a notebook each for what they've seen.
  // The tile floor and the sentence bridge share theirs, so it's by test, not by minigame.
  const tests = [...new Set(MINIGAMES.map(m => m.test).filter(Boolean))];
  const notes = new Map(tests.map(x => [x, {}]));
  const failIn = s => msg => fail((s.mini && s.mini.type ? s.mini.type + ': ' : '') + msg);
  const lastPos = {}; let forksSeen = 0, badStep = null; const landmarksSeen = new Set();
  let bridgeOpened = 0, bridgeWas = false, duels = 0, duelKey = '', duelBad = '';
  let readySeen = false;
  const minisPlayed = [];
  let ended = false;
  host.on('state', async s => {
    st = s;
    // Board checks first, before anything below waits (a later update can arrive meanwhile).
    if (s.board && s.phase !== 'lobby') {
      if (s.board.id !== BOARD && BOARD !== 'random') fail('the game is on board ' + s.board.id + ', not ' + BOARD);
      for (const p of s.players) {
        const was = lastPos[p.id];
        if (was != null && was !== p.pos && s.phase === 'moving') {
          // One step at a time, along the map.
          if (!s.board.spaces[was].next.includes(p.pos)) badStep = `${p.name} went from ${was} to ${p.pos}`;
          // Nobody crosses the drawbridge while it's open.
          const br = s.board.bridge;
          if (br && s.bridgeOpen && was === br.fork && p.pos === br.way) badStep = `${p.name} crossed the open drawbridge`;
        }
        lastPos[p.id] = p.pos;
      }
      if (s.phase === 'fork') forksSeen++;
      if (s.bridgeOpen && !bridgeWas) bridgeOpened++;
      bridgeWas = s.bridgeOpen;
      // Duels: two different players; the winner (if any) answered right.
      const d = s.phase === 'duel' && s.duel;
      if (d) {
        if (d.a === d.b) duelBad = 'a player duelled themselves';
        if (d.result && d.result.winner && !d.result.right[d.result.winner]) duelBad = 'a duel was won with a wrong answer';
        if (d.result && d.result.coins > 3) duelBad = 'a duel moved more than 3 coins';
        if (d.result && duelKey !== d.at) { duelKey = d.at; duels++; }
      }
      if (s.players.some(p => p.coins < 0)) duelBad = 'a player has fewer than 0 coins';
      if (s.landmark) landmarksSeen.add(s.landmark.i);
    }

    checkMsg('state', s.msg);
    if (s.phase === 'intro' && s.mini && s.mini.ready && Object.keys(s.mini.ready).length) readySeen = true;
    if (!seen.has(s.phase)) { seen.add(s.phase); log('phase: ' + s.phase); }
    if (s.phase === 'intro' && s.mini && minisPlayed[minisPlayed.length - 1] !== s.round + s.mini.type) minisPlayed.push(s.round + s.mini.type);

    // A latecomer joins once the game has started.
    if (!late && s.phase === 'moving') {
      late = bot(code, 'Late');
      late.join().then(() => log('a late player joined mid-game')).catch(e => fail(e.message));
    }

    // From round 2, during the third player's own turn: removing a connected player must be refused; a disconnected one
    // can be removed and the game goes on with the next player.
    if (!kickTested && bots.length >= 3 && s.round >= 2 && s.phase === 'turn' && s.turn === bots[2].pid && !s.paused) {
      kickTested = true;
      const stay = bots[1], leave = bots[2];
      host.emit('host:kick', stay.pid);
      leave.s.disconnect();
      await pause(400);
      host.emit('host:kick', leave.pid);
      await pause(400);
      if (!st.players.some(p => p.id === stay.pid)) fail('a connected player was removed during the game');
      if (st.players.some(p => p.id === leave.pid)) fail('a disconnected player could not be removed');
      else log(leave.name + ' disconnected and was removed by the TV; the game goes on');
      bots.splice(2, 1);
    }

    // Pause during the timed minigame: nothing may change while paused, and it must carry on after.
    if (!pauseTested && s.phase === 'speed' && !s.paused) {
      pauseTested = true;
      // From two phones at once (both just pause), then an unpause straight after, which must be
      // ignored (the settle time), then resume from a phone.
      // (bots[] may be down to two by now: the TV removes one earlier in the test.)
      const [b1, b2] = bots;
      b1.s.emit('p:pause', true);
      b2.s.emit('p:pause', true);
      await pause(300);
      b1.s.emit('p:pause', false);
      const before = JSON.stringify([st.phase, st.mini.left, st.mini.scores]);
      await pause(1500);
      const after = JSON.stringify([st.phase, st.mini.left, st.mini.scores]);
      if (!st.paused) fail('pause did not stick (two phones pausing at once, then a quick unpause)');
      if (before !== after) fail('the game changed while paused: ' + before + ' → ' + after);
      b2.s.emit('p:pause', false);
      await pause(300);
      if (st.paused) fail('a phone could not resume the game');
      log('pause and resume from phones during the minigame: ok');
    }

    for (const x of tests) if (x.check) x.check(s, notes.get(x), failIn(s), log);
    if (s.phase === 'miniend' && s.mini.teamResult && !seenTeam.has(s.mini.type)) {
      seenTeam.add(s.mini.type);
      if (s.mini.type === 'koken') log(`team game koken: ${s.mini.teamResult.done} dishes, +${s.mini.teamResult.prize} coins each`);
      if (!s.mini.result.every(x => x.prize === s.mini.teamResult.prize)) fail('team game rewards are not the same for everyone');
    }

    if (s.phase === 'end' && !ended) {
      ended = true;
      await pause(300);
      const want = ['turn', 'moving', 'intro', 'miniend', 'end'];
      // Every minigame that could run did, and (in random order) each once before any repeats.
      const played = minisPlayed.map(x => x.replace(/^\d+/, ''));
      log('minigames played: ' + played.join(', '));
      const could = MINIGAMES.filter(m => (!ONLY || ONLY.includes(m.id)) && (m.minPlayers || 1) <= PLAYERS).map(m => m.id);
      if (ROUNDS >= could.length) for (const id of could) if (!played.includes(id)) fail(id + ' never ran');
      const first = played.slice(0, could.length);
      if (ROUNDS >= could.length && new Set(first).size !== could.length) fail('a minigame repeated before all ' + could.length + ' were played: ' + first.join(', '));
      // What each minigame that ran says should have happened by now.
      for (const x of tests) {
        const ids = MINIGAMES.filter(m => m.test === x).map(m => m.id).filter(id => played.includes(id));
        if (ids.length && x.done) x.done(notes.get(x), msg => fail(ids.join('/') + ': ' + msg), log);
      }
      if (badStep) fail('a move went wrong on the map: ' + badStep);
      if (duelBad) fail('duel: ' + duelBad);
      log(`board: ${duels} duels, the drawbridge opened ${bridgeOpened} times`);
      if (BOARD === 'grachten') {
        log(`board ${BOARD}: ${forksSeen} fork updates, landmarks named: ${landmarksSeen.size}`);
        if (!forksSeen && ROUNDS >= 5) fail('nobody reached a fork on De grachten'); // a short game may not get there
        if (!landmarksSeen.size) fail('no landmark was ever named');
      }
      for (const w of want) if (!seen.has(w)) fail('never reached phase "' + w + '"');
      if (!pauseTested && played.includes('speed')) fail('pause was not tested during the speed minigame');
      if (!readySeen) fail('minigame intros never waited for players to be ready');
      if (!kickTested && ROUNDS >= 2 && PLAYERS >= 3) fail('removing a disconnected player was not tested');
      if (s.ranking.length !== s.players.length) fail('ranking has ' + s.ranking.length + ' entries for ' + s.players.length + ' players');
      if (late && !s.players.some(p => p.id === late.pid)) fail('the late player is missing at the end');
      for (const p of s.players) {
        if (!(p.coins >= 0) || !(p.stars >= 0)) fail(p.name + ' ended with coins ' + p.coins + ', stars ' + p.stars);
        if (p.level < 1 || p.level > 5) fail(p.name + ' has level ' + p.level);
        if (!p.speaks || p.learning !== 'nl') fail(p.name + ' is missing languages: speaks ' + p.speaks + ', learning ' + p.learning);
        if (p.name === 'Bram' && p.speaks !== 'nl') fail('Bram said he speaks Dutch but the server has ' + p.speaks);
      }
      for (const b of bots.concat(late ? [late] : [])) {
        const p = s.players.find(x => x.id === b.pid);
        log(`${b.name.padEnd(6)} ★${p ? p.stars : '?'} ●${p ? p.coins : '?'}  level ${p ? p.level : '?'}  answered ${b.answered}/${b.questions} (${b.right} right)`);
        if (b !== late && b.questions === 0 && !ONLY) fail(b.name + ' never got a question');
      }
      checkConvertedData();
      await checkProgress(s, bots.concat(late ? [late] : []));
      // Back to the lobby must work and keep the players.
      host.emit('host:lobby');
      await pause(300);
      if (st.phase !== 'lobby') fail('could not return to the lobby');
      await checkMinigameMode();
      finish(0);
    }
  });

  // Minigame mode (the ▶ in the TV's minigame list): one minigame with the lobby's players, then
  // straight back to the lobby, with no rounds on the board.
  async function checkMinigameMode() {
    const id = ONLY ? ONLY[0] : 'listen';
    host.emit('host:play', id);
    await pause(400);
    if (st.solo !== id || st.phase === 'lobby') return fail(`minigame mode: ${id} did not start (phase ${st.phase})`); // the intro may already be over at test speed
    if (st.players.some(p => p.coins !== 5 || p.stars !== 0)) fail('minigame mode: players should start with 5 coins and no stars');
    const t0 = Date.now();
    while (st.phase !== 'lobby' && Date.now() - t0 < 120000) {
      if (['turn', 'moving'].includes(st.phase)) return fail('minigame mode went on to the board');
      await pause(200);
    }
    if (st.phase !== 'lobby' || st.solo) return fail('minigame mode did not return to the lobby');
    log(`minigame mode (${id}): played and back in the lobby`);
  }

  host.emit('host:start');
  log('game started: ' + ROUNDS + ' rounds');
})().catch(e => { fail(e.message); finish(1); });
