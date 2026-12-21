#!/usr/bin/env node
'use strict';
// Plays whole games against a fresh server with bot players, to check that nothing is broken.
//
//   npm test                         3 bots, 3 rounds
//   node scripts/bots.js --players 5 --rounds 4 --board classic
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
const ROUNDS = arg('rounds', 10); // 10 rounds: every minigame at least once
const SPEED = arg('speed', 8);
const LIMIT_MS = 4 * 60 * 1000;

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
    if (!(players[b.name.toLowerCase()].streak || {}).days) fail(b.name + ' has no streak saved');
  }
  const d = await new Promise(res => bots[0].s.emit('p:progress', null, res));
  if (!d || d.err || d.known + d.learning + d.fresh !== d.total || !(d.learning + d.known > 0) || !(d.streak >= 1)) fail('the progress screen data looks wrong: ' + JSON.stringify(d && { ...d, tricky: d.tricky && d.tricky.length, recent: d.recent && d.recent.length }));
  else log(`progress for ${bots[0].name}: ${d.known} known, ${d.learning} practising, ${d.fresh} new, ${d.tricky.length} tricky, streak ${d.streak}`);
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
  // Team crossings: pick a piece (usually the right one), then "talk": if the others disagree, now and
  // then switch to what most of them picked. Agreeing on a wrong piece tests damage and falls.
  me.tapper = setInterval(() => {
    const st = me.lastState;
    // Teken het: the drawer scribbles a few strokes; the others guess (usually right).
    const dr = st && st.phase === 'draw' && !st.paused && st.mini.draw;
    if (dr && dr.id && !dr.reveal) {
      if (dr.drawer === me.pid && me.drawSent !== dr.id) {
        me.drawSent = dr.id;
        for (let n = 0; n < 3; n++) setTimeout(() => s.emit('p:tile', { id: dr.id, ink: { s: n, c: '#1b1f3b', w: 10, pts: [[100 + n * 200, 200], [300 + n * 200, 600]] } }), 100 * (n + 1));
      } else if (dr.drawer !== me.pid && !dr.guesses[me.pid] && me.guessSent !== dr.id) {
        me.guessSent = dr.id;
        const i = Math.random() < 0.7 ? dr.answer : (dr.answer + 1) % dr.options.length;
        setTimeout(() => s.emit('p:tile', { id: dr.id, guess: i }), 400 + Math.random() * 600);
      }
      return;
    }
    // Lingo: when it's my turn to type, send a guess key by key (right about half the time).
    const lg = st && st.phase === 'lingo' && !st.paused && st.mini.lingo;
    if (lg && lg.typer === me.pid && lg.turnId && lg.word && lg.word.secret && me.lingoSent !== lg.turnId) {
      me.lingoSent = lg.turnId;
      const word = lg.word.secret.slice();
      if (Math.random() < 0.5) for (const k of [1, 3]) word[k] = 'abcdefghijklmnoprstuvwz'[Math.floor(Math.random() * 23)];
      const keys = word.slice(1).concat('enter');
      keys.forEach((k, n) => setTimeout(() => s.emit('p:tile', { id: lg.turnId, key: k }), 120 * (n + 1)));
      return;
    }
    // Fietsrace: answer my question after a moment, usually right.
    const rc = st && st.phase === 'race' && !st.paused && st.mini.race;
    if (rc && !rc.winner) {
      const q = rc.q[me.pid];
      if (q && me.raceSent !== q.id) {
        me.raceSent = q.id;
        const i = Math.random() < 0.8 ? q.answer : (q.answer + 1) % q.options.length;
        setTimeout(() => s.emit('p:tile', { id: q.id, i }), 300 + Math.random() * 500);
      }
      return;
    }
    // Woordregen: tap when a word of my topic is on screen (and now and then by mistake).
    const rn = st && st.phase === 'rain' && !st.paused && st.mini.rain;
    if (rn && !rn.over && rn.topics[me.pid]) {
      const now = rn.now + (Date.now() - me.stateAt);
      const mine = rn.drops.find(d => d.tags.includes(rn.topics[me.pid]) && !d.caught.includes(me.pid) && (now - d.born) / rn.fallMs > 0.25 && (now - d.born) / rn.fallMs < 0.85);
      const key = mine ? 'd' + mine.id : null;
      if (mine && me.rainSent !== key) { me.rainSent = key; s.emit('p:tile', { id: rn.id }); return; }
      if (Math.random() < 0.004) s.emit('p:tile', { id: rn.id }); // a slip
      return;
    }
    // Echo: spell the word, letter by letter, now and then with a slip that gets undone.
    const e = st && st.phase === 'echo' && !st.paused && st.mini.echo;
    if (e && e.word && !e.reveal && e.tiles[me.pid] && !e.done[me.pid]) {
      const tiles = e.tiles[me.pid], built = e.built[me.pid] || [];
      const key = e.id + ':' + built.join(',');
      if (me.echoWait === key) return;
      me.echoWait = key;
      // A wrong letter: take it out by tapping its slot (the next letter then fills that gap).
      const wrongAt = built.findIndex((i, k) => i != null && tiles[i] !== e.word[k]);
      if (wrongAt >= 0) { s.emit('p:tile', { id: e.id, slot: wrongAt }); me.echoFixes = (me.echoFixes || 0) + 1; return; }
      const gap = built.indexOf(null);
      if (gap < 0) return;
      const free = tiles.map((x, i) => [x, i]).filter(([, i]) => !built.includes(i));
      const right = free.find(([x]) => x === e.word[gap]);
      const slip = Math.random() < 0.12 ? free.find(([x]) => x !== e.word[gap]) : null;
      const pickOne = slip || right;
      if (pickOne) s.emit('p:tile', { id: e.id, i: pickOne[1] });
      return;
    }
    // Koken: tap an ingredient the recipe still needs (usually), then wait to see what happened.
    const k = st && st.phase === 'cook' && !st.paused && st.mini.cook;
    if (k) {
      const hand = k.hands[me.pid] || [];
      const at = k.event ? k.event.at : 0;
      if (!hand.length || me.cookWait === k.deal + at || (k.event && ['done', 'burnt'].includes(k.event.type) && Date.now() - at < 2500)) return;
      const need = hand.map((x, i) => [x, i]).filter(([x]) => k.lines.some(l => l.id === x.id && l.got < l.need));
      if (!need.length && Math.random() < 0.9) return; // nothing for me: let the others cook
      const pickOne = need.length && Math.random() < 0.85 ? need[Math.floor(Math.random() * need.length)] : [null, Math.floor(Math.random() * hand.length)];
      me.cookWait = k.deal + at;
      s.emit('p:tile', { id: k.deal, i: pickOne[1] });
      return;
    }
    const c = st && st.mini && st.mini.cross;
    if (!c || st.phase !== 'tiles' || st.paused || c.landing || !c.pieces.length) return;
    const open = c.pieces.filter(x => !x.sunk);
    const mineNow = c.picks[me.pid];
    // Remember what was sent: tapping the same piece twice before the state comes back would undo it.
    const round = c.stepId + c.pieces.filter(x => x.sunk).length; // picks reset when a piece sinks
    const pickIt = i => { const k = round + ':' + i; if (c.picks[me.pid] !== i && me.sentPick !== k) { me.sentPick = k; s.emit('p:tile', { id: c.stepId, i }); } };
    if (mineNow == null && !(me.sentPick || '').startsWith(round + ':')) {
      const right = open.find(x => x.label === c.next);
      pickIt(right && Math.random() < 0.8 ? right.i : open[Math.floor(Math.random() * open.length)].i);
      return;
    }
    const others = Object.entries(c.picks).filter(([id]) => id !== me.pid).map(([, i]) => i);
    if (others.length && others.some(i => i !== mineNow) && Math.random() < 0.3) {
      const n = {}; others.forEach(i => { n[i] = (n[i] || 0) + 1; });
      pickIt(+Object.keys(n).sort((x, y) => n[y] - n[x])[0]);
    }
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

  host.emit('host:settings', { rounds: ROUNDS, dir: 'mixed', board: BOARD });
  await pause(100);

  const seen = new Set();
  let st = null;
  let late = null;
  let pauseTested = false;
  let kickTested = false;
  const seenTeam = new Set();
  let seenEcho = false, seenRain = false, rainCaught = false, seenRace = false, raceWinner = null, seenLingo = false, lingoSolved = false, seenDraw = false, drawRight = false;
  const lastPos = {}; let forksSeen = 0, badStep = null; const landmarksSeen = new Set();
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
        }
        lastPos[p.id] = p.pos;
      }
      if (s.phase === 'fork') forksSeen++;
      if (s.landmark) landmarksSeen.add(s.landmark.i);
    }

    checkMsg('state', s.msg);
    if (s.phase === 'intro' && s.mini && s.mini.ready && Object.keys(s.mini.ready).length) readySeen = true;
    if (s.phase === 'listen' && s.reveal && !(s.reveal.word && s.reveal.meanings && s.reveal.meanings.en)) fail('listening game reveal is missing the word or its meanings');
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
      host.emit('host:pause', true);
      await pause(300);
      const before = JSON.stringify([st.phase, st.mini.left, st.mini.scores]);
      await pause(1500);
      const after = JSON.stringify([st.phase, st.mini.left, st.mini.scores]);
      if (!st.paused) fail('pause did not stick');
      if (before !== after) fail('the game changed while paused: ' + before + ' → ' + after);
      host.emit('host:pause', false);
      log('pause and resume during the minigame: ok');
    }

    if (s.phase === 'intro' && s.mini.sides) {
      const ids = s.mini.sides.flatMap(tm => tm.members);
      const sizes = s.mini.sides.map(tm => tm.members.length);
      if (new Set(ids).size !== ids.length) fail('Fietsrace: a player is on two teams');
      if (Math.max(...sizes) - Math.min(...sizes) > 1) fail('Fietsrace: teams are uneven: ' + sizes.join(' vs '));
      if (s.mini.sides.some(tm => !tm.name)) fail('Fietsrace: a team has no name');
    }
    if (s.phase === 'draw' && s.mini.draw && s.mini.draw.id) {
      seenDraw = true;
      const d = s.mini.draw;
      if (d.options.length !== 4 || new Set(d.options).size !== 4) fail('Teken het: the options should be 4 different words: ' + d.options.join(', '));
      if (d.guesses[d.drawer]) fail('Teken het: the drawer guessed their own drawing');
      if (d.reveal && d.reveal.right.length) drawRight = true;
    }
    if (s.phase === 'lingo' && s.mini.lingo) {
      seenLingo = true;
      for (const row of s.mini.lingo.rows) if (row.tokens.length !== 5 || row.marks.length !== 5) fail('Lingo: a row without 5 letters');
      if (s.mini.lingo.reveal && s.mini.lingo.reveal.solvedBy) lingoSolved = true;
    }
    if (s.phase === 'race' && s.mini.race) {
      seenRace = true;
      if (s.mini.race.winner) raceWinner = s.mini.race.winner;
      if (s.mini.race.teams.some(tm => tm.pos < 0 || tm.pos > 100)) fail('Fietsrace: a bike left the track');
    }
    if (s.phase === 'rain' && s.mini.rain) {
      const rn = s.mini.rain;
      seenRain = true;
      const tps = s.players.filter(p => p.on).map(p => rn.topics[p.id]);
      if (tps.some(x => !x)) fail('Woordregen: a player has no topic');
      if (Object.values(s.mini.scores).some(v => v < 0)) fail('Woordregen: a score went below zero');
      for (const d of rn.drops) if (d.caught.length) rainCaught = true;
    }
    if (s.phase === 'echo' && s.mini.echo && s.mini.echo.word) {
      const e = s.mini.echo;
      seenEcho = true;
      for (const [pid, tiles] of Object.entries(e.tiles)) {
        const p = s.players.find(x => x.id === pid);
        const counts = a => a.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {});
        const have = counts(tiles), need = counts(e.word);
        if (Object.entries(need).some(([x, n]) => (have[x] || 0) < n)) fail('Echo: ' + (p ? p.name : pid) + ' is missing letters for ' + e.word.join(''));
        if (p && p.level === 1 && tiles.length !== e.word.length) fail('Echo: a level 1 player should get only the word\'s letters');
      }
      for (const [pid, d] of Object.entries(e.done)) if (!(s.mini.scores[pid] >= 2)) fail('Echo: a right word should score points');
    }
    if (s.phase === 'cook' && s.mini.cook) {
      const c = s.mini.cook;
      const dealt = Object.values(c.hands).flat();
      for (const l of c.lines) if (l.got < l.need && !dealt.some(x => x.id === l.id)) fail('nobody has the ' + l.id + ' the recipe needs');
      if (Object.keys(c.hands).length && Object.values(c.hands).some(h => !h.length)) fail('a phone got no ingredients');
      if (c.lines.some(l => l.got > l.need)) fail('a recipe line has more than it needs');
    }
    if (s.phase === 'tiles' && s.mini.cross) {
      const c = s.mini.cross;
      if (c.chances < 1 || c.chances > c.maxChances) fail('chances out of range: ' + c.chances);
      if (c.item && c.item.filled.length > c.item.slots) fail('more steps filled than the item has');
      if (c.pieces.length && !c.pieces.some(x => x.label === c.next && !x.sunk)) fail('no piece at this step is the right one');
      if (c.pieces.length && new Set(c.pieces.map(x => x.label)).size !== c.pieces.length) fail('two pieces with the same label: ' + c.pieces.map(x => x.label).join(', '));
    }
    if (s.phase === 'miniend' && s.mini.teamResult && !seenTeam.has(s.mini.type)) {
      seenTeam.add(s.mini.type);
      if (s.mini.type === 'koken') log(`team game koken: ${s.mini.teamResult.done} dishes, +${s.mini.teamResult.prize} coins each`);
      else log(`team game ${s.mini.type}: ${s.mini.teamResult.done} islands, ${s.mini.teamResult.crossed ? 'crossed' : 'not crossed'}, ${s.mini.cross ? s.mini.cross.falls : '?'} falls, +${s.mini.teamResult.prize} coins each`);
      if (!s.mini.result.every(x => x.prize === s.mini.teamResult.prize)) fail('team game rewards are not the same for everyone');
    }

    if (s.phase === 'end' && !ended) {
      ended = true;
      await pause(300);
      const want = ['turn', 'moving', 'intro', 'listen', 'miniend', 'end'];
      if (ROUNDS >= 2) want.push('speed');
      if (ROUNDS >= 3) want.push('tiles');
      if (ROUNDS >= 6 && !['floor', 'bridge', 'koken'].every(x => seenTeam.has(x))) fail('all three team games should have run');
      if (ROUNDS >= 5 && !seen.has('cook')) fail('Koken never reached its kitchen');
      if (ROUNDS >= 6 && !seenEcho) fail('Echo never ran');
      if (ROUNDS >= 7 && !seenRain) fail('Woordregen never ran');
      if (ROUNDS >= 8 && !seenRace) fail('Fietsrace never ran');
      if (seenRace) log('Fietsrace winner: ' + raceWinner);
      if (ROUNDS >= 9 && !seenLingo) fail('Lingo never ran');
      if (ROUNDS >= 10 && !seenDraw) fail('Teken het never ran');
      if (seenDraw && !drawRight) fail('Teken het: nobody ever guessed a drawing');
      if (seenLingo && !lingoSolved) fail('Lingo: nobody ever solved a word');
      if (seenRace && !raceWinner) fail('Fietsrace ended without a winner');
      if (badStep) fail('a move skipped along the map: ' + badStep);
      if (BOARD === 'grachten') {
        log(`board ${BOARD}: ${forksSeen} fork updates, landmarks named: ${landmarksSeen.size}`);
        if (!forksSeen) fail('nobody reached a fork on De grachten');
        if (!landmarksSeen.size) fail('no landmark was ever named');
      }
      if (seenRain && !rainCaught) fail('Woordregen: nobody caught a single word');
      // Random order deals every minigame once before any repeats.
      const firstTen = minisPlayed.slice(0, 10).map(x => x.replace(/^\d+/, ''));
      log('minigames played: ' + minisPlayed.map(x => x.replace(/^\d+/, '')).join(', '));
      if (ROUNDS >= 10 && new Set(firstTen).size !== 10) fail('a minigame repeated before all ten were played: ' + firstTen.join(', '));
      for (const w of want) if (!seen.has(w)) fail('never reached phase "' + w + '"');
      if (!pauseTested && ROUNDS >= 2) fail('the speed minigame never ran, so pause was not tested');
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
        if (b !== late && b.questions === 0) fail(b.name + ' never got a question');
      }
      checkConvertedData();
      await checkProgress(s, bots.concat(late ? [late] : []));
      // Back to the lobby must work and keep the players.
      host.emit('host:lobby');
      await pause(300);
      if (st.phase !== 'lobby') fail('could not return to the lobby');
      finish(0);
    }
  });

  host.emit('host:start');
  log('game started: ' + ROUNDS + ' rounds');
})().catch(e => { fail(e.message); finish(1); });
