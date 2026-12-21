'use strict';
// Quick checks on a real server with a temporary data folder: things that must never lose anyone's
// progress, crash the game or leave everyone waiting.
//   node scripts/test-server.js

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { io } = require('socket.io-client');

let failed = 0;
const check = (ok, msg) => { if (!ok) failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg); };
const pause = ms => new Promise(r => setTimeout(r, ms));
async function until(test, ms) { const t0 = Date.now(); while (!test() && Date.now() - t0 < ms) await pause(20); return Date.now() - t0; }
const emit = (s, ev, data) => Promise.race([new Promise(r => s.emit(ev, data, r)), pause(3000)]);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dutch-party-test-'));
const json = f => JSON.parse(fs.readFileSync(f, 'utf8'));

let port = 3700 + Math.floor(Math.random() * 90);
async function start(dir) {
  port++;
  const url = 'http://localhost:' + port;
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, GAME_SPEED: '8', PUBLIC_URL: '' } });
  const srv = { out: '', exited: false, sockets: [] };
  p.stdout.on('data', d => { srv.out += d; });
  p.stderr.on('data', d => { srv.out += d; });
  p.on('exit', () => { srv.exited = true; });
  srv.connect = () => { const s = io(url, { transports: ['websocket'] }); srv.sockets.push(s); return s; };
  srv.stop = async () => { srv.sockets.forEach(s => s.close()); p.kill(); await until(() => srv.exited, 3000); };
  await until(() => /running on port/.test(srv.out) || srv.exited, 30000);
  srv.host = srv.connect();
  srv.host.on('state', s => { srv.st = s; });
  srv.host.on('tv', o => { if (o.key) srv.host.emit('host:said', o.key); });
  srv.code = (await emit(srv.host, 'host:create', null) || {}).code;
  srv.join = async name => { const s = srv.connect(); const r = await emit(s, 'p:join', { code: srv.code, name }); return { s, name, pid: r && r.pid, reply: r }; };
  return srv;
}

async function savedPlayers() {
  console.log('Saved players');
  const dir = tmp(), file = path.join(dir, 'players.json');
  const anna = { name: 'Anna', levels: { nl: 4 }, answered: 900, correct: 700, progress: { nl: { dog: { r: 4, w: 1, box: 3, last: 1, due: 2 } } } };
  fs.writeFileSync(file, JSON.stringify({ anna }));
  let srv = await start(dir);
  await srv.join('Bram');
  await pause(900);
  await srv.stop();
  check(json(file).anna.answered === 900 && json(file).bram, 'a new player is added and the others are kept');
  // Half a file, as after a power cut in an unlucky place.
  const half = fs.readFileSync(file, 'utf8').slice(0, -30);
  fs.writeFileSync(file, half);
  srv = await start(dir);
  await srv.join('Cas');
  await pause(900);
  await srv.stop();
  const now = json(file);
  check(now.anna && now.anna.answered === 900 && now.anna.progress.nl.dog.box === 3, 'after damage, everyone comes back from the last good copy');
  check(now.cas, 'and new players are saved as usual');
  const kept = fs.readdirSync(dir).find(f => /^players\.damaged-/.test(f));
  check(kept && fs.readFileSync(path.join(dir, kept), 'utf8') === half, 'the damaged file is kept');
  check(/damaged/.test(srv.out), 'and the server says so');
  // Damaged, with no copy: start empty, but never throw the file away.
  const dir2 = tmp();
  fs.writeFileSync(path.join(dir2, 'players.json'), half);
  srv = await start(dir2);
  check(!srv.exited && fs.readdirSync(dir2).some(f => /^players\.damaged-/.test(f)), 'damaged with no copy: the game starts and keeps the file');
  await srv.stop();
}

async function oddNames() {
  console.log('Odd names');
  const srv = await start(tmp());
  for (const n of ['constructor', '__proto__', 'toString']) {
    const { reply } = await srv.join(n);
    check(reply && reply.ok && !srv.exited, `"${n}" can join`);
  }
  await srv.stop();
}

// A player who lost their connection is removed by the TV while the game waits for them: it goes on.
async function removedWhileWaiting() {
  console.log('Removing a player the game is waiting for');
  const srv = await start(tmp());
  srv.host.emit('host:settings', { board: 'grachten', minigames: [], rounds: 15 });
  const all = [];
  for (const n of ['Aydan', 'Bram', 'Cas', 'Daan']) {
    const b = await srv.join(n);
    all.push(b);
    b.s.on('state', x => {
      if (x.phase === 'turn' && x.turn === b.pid) setTimeout(() => b.s.emit('p:roll'), 20);
      if (x.phase === 'star' && x.turn === b.pid) b.s.emit('p:star', false);
    });
    b.s.on('q', q => b.s.emit('p:answer', { id: q.id, choice: 0 }));
  }
  srv.host.emit('host:start');
  const remove = async pid => { all.find(b => b.pid === pid).s.disconnect(); await pause(150); srv.host.emit('host:kick', pid); };
  await until(() => srv.st.phase === 'pass', 30000);
  if (srv.st.phase === 'pass') { await remove(srv.st.pass.pid); check(await until(() => srv.st.phase !== 'pass', 20000) < 1500, 'during the store joke'); }
  await until(() => srv.st.phase === 'fork' || srv.st.phase === 'end', 60000);
  if (srv.st.phase === 'fork') { const f = srv.st.fork; await remove(f.pid); check(await until(() => !srv.st.fork, 25000) < 1500, 'while choosing a way at a fork'); }
  check(!srv.exited, 'the server is still running');
  await srv.stop();
}

(async () => {
  await savedPlayers();
  await oddNames();
  await removedWhileWaiting();
  console.log(failed ? `Server checks: ${failed} problem(s).` : 'Server checks passed.');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
