'use strict';
// Plays every minigame and a short board game in a real browser, with the TV and two phones as real pages,
// and checks what the bots can't see:
//   - errors in the pages,
//   - screens that spill off the TV or the phone,
//   - animations that start again every time the TV redraws (things that keep popping),
//   - phones whose clock is wrong (the first phone's is 20 seconds behind).
//
//   node scripts/test-screens.js                       everything (a few minutes)
//   node scripts/test-screens.js --only hide,koken     just these minigames ("board" for the board game)
//   node scripts/test-screens.js --shots shots         also saves pictures of every screen in that folder
//
// It uses the Edge or Chrome that's already installed (or the browser at BROWSER_PATH), and is skipped
// when there's none.

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');
const MINIGAMES = require('../minigames');

const arg = name => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = arg('only') ? arg('only').split(',') : null;
const SHOTS = arg('shots');
const PORT = 3600 + Math.floor(Math.random() * 90);
const URL = 'http://localhost:' + PORT;
const pause = ms => new Promise(r => setTimeout(r, ms));
const problems = new Set();
let now = 'start'; // what's being played, for the messages
const fail = msg => { const m = now + ': ' + msg; if (!problems.has(m)) { problems.add(m); console.log('  ✗ ' + m); } };

async function browser() {
  const tries = process.env.BROWSER_PATH ? [{ executablePath: process.env.BROWSER_PATH }] : [{ channel: 'msedge' }, { channel: 'chrome' }];
  for (const t of tries) { try { return await chromium.launch(t); } catch (e) { /* the next one */ } }
  return null;
}

// Checks one screen of the TV. Runs in the page.
async function lookAtTv() {
  const out = [];
  const stage = UI.$('stage'), centre = UI.$('center');
  const root = !stage.hidden ? stage : !UI.$('game').hidden ? centre : null;
  if (!root) return out;
  if (root.scrollHeight > root.clientHeight + 3) out.push(`the screen is ${root.scrollHeight - root.clientHeight}px too tall`);
  if (root.scrollWidth > root.clientWidth + 3) out.push(`the screen is ${root.scrollWidth - root.clientWidth}px too wide`);
  // Draw the same state twice, a moment apart: an animation that ends by itself must have moved on, not
  // started again.
  const progress = () => {
    const at = new Map();
    for (const a of root.getAnimations({ subtree: true })) {
      const tm = a.effect.getTiming(), el = a.effect.target;
      if (!a.animationName || tm.iterations === Infinity) continue;
      let where = '';
      for (let x = el; x && x !== root; x = x.parentElement) where += [...x.parentElement.children].indexOf(x) + '.';
      at.set(`"${a.animationName}" on .${String(el.className).split(' ').join('.')}|${where}`, a.currentTime - tm.delay);
    }
    return at;
  };
  const st = UI.st;
  UI.render();
  const first = progress();
  await new Promise(r => setTimeout(r, 90));
  if (UI.st !== st) return out;
  UI.render();
  for (const [k, ms] of progress()) if (first.has(k) && ms < first.get(k) + 45) out.push(`${k.split('|')[0]} starts again on every redraw`);
  return out;
}

(async () => {
  const b = await browser();
  if (!b) { console.log('Screen checks SKIPPED: no Edge or Chrome found (set BROWSER_PATH to use another browser).'); process.exit(0); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dutch-party-test-'));
  let log = '';
  const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, GAME_SPEED: '3', PUBLIC_URL: '', DP_TEST: '1' } });
  await new Promise((res, rej) => {
    server.stdout.on('data', d => { if (/running on port/.test(String(d))) res(); });
    server.stderr.on('data', d => { log += d; });
    server.on('exit', () => rej(new Error('the server stopped: ' + log)));
  });
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

  const watch = (page, who) => page.on('pageerror', e => fail(`error on ${who}: ${e.message}`));
  const tv = await b.newPage({ viewport: { width: 1280, height: 720 } });
  watch(tv, 'the TV');
  await tv.goto(URL + '/tv');
  await tv.click('#go');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('code').textContent));
  const code = await tv.textContent('#code');
  const phones = [];
  for (const name of ['Anna', 'Bram']) {
    const ctx = await b.newContext({ viewport: { width: 375, height: 667 } }); // a small phone
    if (!phones.length) await ctx.addInitScript(() => { const real = Date.now.bind(Date); Date.now = () => real() - 20000; });
    const page = await ctx.newPage();
    watch(page, `${name}'s phone`);
    await page.goto(URL + '/?room=' + code);
    await page.fill('#name', name);
    await page.click('#jbtn');
    await page.waitForSelector('#play:not([hidden])');
    phones.push({ page, name, pid: await page.evaluate(() => UI.mine() && UI.mine().id).catch(() => null) });
  }
  for (const p of phones) { await p.page.waitForFunction(() => UI.mine()); p.pid = await p.page.evaluate(() => UI.mine().id); }

  // One look at everything, and one step of playing.
  let shot = '';
  async function step() {
    const st = await tv.evaluate(() => UI.st);
    if (st.phase !== 'lobby') for (const m of await tv.evaluate(lookAtTv)) fail(`TV, ${st.phase}: ${m}`);
    const key = [now, st.phase, st.mini && (st.mini.hide || {}).stage, !!(st.reveal || (st.mini && Object.values(st.mini).some(x => x && x.reveal)))].filter(x => x && x !== true).join('-') + (st.reveal ? '-reveal' : '');
    const picture = SHOTS && key !== shot && st.phase !== 'lobby';
    if (picture) { shot = key; await tv.screenshot({ path: path.join(SHOTS, key + '-tv.png') }); }
    for (const p of phones) {
      const wide = await p.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (wide > 1) fail(`phone, ${st.phase}: ${wide}px too wide`);
      if (picture) await p.page.screenshot({ path: path.join(SHOTS, `${key}-${p.name}.png`) });
      const mine = await p.page.evaluate(() => {
        for (const sel of ['#ready', '#cready', '#roll', '#buy', '[data-way]', '.opt[data-opt]']) {
          const all = [...document.querySelectorAll('#main ' + sel + ':not([disabled])')];
          if (all.length) { all[Math.floor(Math.random() * all.length)].click(); break; }
        }
        const cook = UI.st.phase === 'cook' && UI.st.mini.cook;
        return { st: UI.st, stuck: !!cook && !cook.busy && cook.deal && !!document.querySelector('#main [data-ing]:disabled') };
      });
      if (mine.stuck) fail(`${p.name}'s ingredients can't be tapped`);
      p.stateAt = Date.now();
      const tap = o => p.page.evaluate(x => UI.sock.emit('p:tile', x), o).catch(() => {});
      if (mine.st.mini) for (const mg of MINIGAMES) if (mg.test && mg.test.play) mg.test.play(mine.st, p, tap);
    }
    return st;
  }
  async function play(name, start, ms) {
    now = name;
    const t0 = Date.now();
    await start();
    await tv.waitForFunction(() => UI.st.phase !== 'lobby', null, { timeout: 10000 });
    let st = null, phases = new Set();
    while (Date.now() - t0 < ms) {
      st = await step();
      phases.add(st.phase);
      if (st.phase === 'lobby' || st.phase === 'end') break;
      await pause(120);
    }
    if (st.phase !== 'lobby' && st.phase !== 'end') fail(`did not finish in ${ms / 1000} s (at ${st.phase})`);
    if (st.phase !== 'lobby') { await tv.evaluate(() => UI.sock.emit('host:lobby')); await tv.waitForFunction(() => UI.st.phase === 'lobby'); }
    console.log(`  ${name}: ${((Date.now() - t0) / 1000).toFixed(0)} s (${[...phases].filter(x => x !== 'lobby').join(', ')})`);
  }

  for (const m of MINIGAMES) {
    if (ONLY && !ONLY.includes(m.id)) continue;
    await play(m.id, () => tv.evaluate(id => UI.sock.emit('host:play', id), m.id), 90000);
  }
  if (!ONLY || ONLY.includes('board')) {
    await play('board', () => tv.evaluate(() => { UI.sock.emit('host:settings', { board: 'grachten', rounds: 5, minigames: [] }); UI.sock.emit('host:start'); }), 150000);
  }

  await b.close();
  server.removeAllListeners('exit');
  server.kill();
  if (log.trim()) { now = 'server'; fail(log.trim()); }
  console.log(problems.size ? `Screen checks: ${problems.size} problem(s).` : 'Screen checks passed.');
  process.exit(problems.size ? 1 : 0);
})().catch(e => { console.log('Screen checks failed: ' + e.stack); process.exit(1); });
