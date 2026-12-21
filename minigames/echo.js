'use strict';
// Echo: the TV says a word in the learning language, and everyone spells it by tapping letters on their
// phone. Spelling from sound: "ij", "ui", "eu", "g" and friends. Points for every right word, and a
// bonus for the fastest.
//
// Same word for everyone (the TV can only say one), but each player's letters depend on their level:
//   1: only the word's letters, shuffled, and its meaning as a hint
//   2: two extra letters, meaning shown
//   3: three extra letters, some of them sound-alikes (ei for ij, f for v…), no meaning
//   4-5: four or five extra letters, mostly sound-alikes
// A wrong word can be fixed until time runs out.

const { letters } = require('./crossing');

const WORDS = 5;
const SECONDS = 22;
const REPEAT_MS = 7000; // the TV says the word again this often

// Letters that sound alike, or that learners mix up, in Dutch.
const ALIKE = {
  nl: {
    ij: ['e', 'i', 'y'], e: ['i', 'ij'], i: ['ij', 'e'], v: ['f', 'w'], f: ['v'], w: ['v'], z: ['s'], s: ['z'],
    d: ['t'], t: ['d'], g: ['h', 'k'], h: ['g'], k: ['c', 'g'], c: ['k', 's'], u: ['o', 'e'], o: ['u', 'a'],
    a: ['o', 'e'], b: ['p'], p: ['b'], j: ['y', 'i'], y: ['ij', 'j'], n: ['m'], m: ['n'], l: ['r'], r: ['l'],
  },
};
const ALPHABET = 'abcdefghijklmnoprstuvwz'.split('').concat('ij');

const EXTRA = { 1: 0, 2: 2, 3: 3, 4: 4, 5: 5 };

module.exports = {
  id: 'echo',
  msg: 'msg.miniEcho',
  roles: { prompt: 'learning', answers: 'learning', shared: true },
  music: null, // no music: the spoken word must be clear

  async run(g) {
    const { r, alive } = g;
    const learn = g.roomLearning();
    const base = Math.min(...g.players().map(p => p.level));
    const ok = w => w[learn] && /^[a-zà-ÿ]+$/i.test(w[learn]) && letters(w[learn]).length >= 3 && letters(w[learn]).length <= 8;
    // Words spelled the same in another language (hand, water) make a dull spelling round: skip them.
    const same = w => Object.values(g.meanings(w, learn)).some(m => String(m).toLowerCase() === w[learn].toLowerCase());
    let pool = r.words.filter(w => ok(w) && !same(w) && w.lvl <= Math.min(5, base + 1));
    if (pool.length < WORDS) pool = r.words.filter(w => ok(w) && !same(w));
    if (pool.length < WORDS) pool = r.words.filter(ok);
    const used = new Set();
    const echo = r.mini.echo = { id: null, slots: 0, tiles: {}, built: {}, done: {}, hints: {}, reveal: null, order: [] };
    r.mini.n = WORDS;

    // A player's letters for this word: the word's own, plus extras for their level.
    function deal(p, tokens) {
      const n = EXTRA[p.level] || 0;
      const alike = ALIKE[learn] || {};
      const extra = [];
      const near = g.shuffle([...new Set(tokens.flatMap(t => alike[t] || []))]).filter(x => !tokens.includes(x));
      const soundAlikes = p.level >= 3 ? Math.ceil(n * (p.level >= 4 ? 0.75 : 0.5)) : 0;
      extra.push(...near.slice(0, soundAlikes));
      const rest = g.shuffle(ALPHABET.filter(x => !tokens.includes(x) && !extra.includes(x)));
      extra.push(...rest.slice(0, n - extra.length));
      return g.shuffle(tokens.concat(extra));
    }

    for (let k = 0; k < WORDS; k++) {
      if (!alive()) return null;
      const w = g.sharedWord(pool, used);
      used.add(w.id);
      const tokens = letters(w[learn].toLowerCase());
      const word = tokens.join('');
      const end = g.clock() + g.seconds(SECONDS);
      Object.assign(echo, { id: g.id(4), slots: tokens.length, tiles: {}, built: {}, done: {}, hints: {}, reveal: null, order: [] });
      const meanings = g.meanings(w, learn);
      for (const p of g.players()) {
        echo.tiles[p.id] = deal(p, tokens);
        echo.built[p.id] = Array(tokens.length).fill(null);
        if (p.level <= 2) echo.hints[p.id] = meanings[p.speaks] || meanings.en || '';
      }
      if (process.env.DP_TEST) echo.word = tokens; // only for the automated test
      Object.assign(r, { phase: 'echo', reveal: null, msg: g.M('msg.echoGo') });
      r.mini.i = k + 1;
      g.push();
      g.tv({ say: w[learn], lang: learn, repeat: true });
      let said = g.clock();
      r.again = () => { said = g.clock(); g.tv({ say: w[learn], lang: learn }); }; // the speaker buttons

      const playing = () => g.players().filter(p => p.sock);
      await g.taps({
        until: end,
        every: 150,
        tickFrom: 3,
        onTick(stop) {
          if (playing().every(p => echo.done[p.id])) return stop();
          if (g.clock() - said > REPEAT_MS / g.SPEED) { said = g.clock(); g.tv({ say: w[learn], lang: learn }); }
        },
        // The slots are a list with a tile index or null per letter. A tapped letter fills the first
        // empty slot (left to right); tapping a slot takes its letter out again.
        onTap(p, o) {
          if (o.id !== echo.id || echo.done[p.id] || !echo.tiles[p.id]) return;
          const built = echo.built[p.id];
          if (o.undo) { const k = built.map(x => x != null).lastIndexOf(true); if (k >= 0) built[k] = null; g.push(); return; }
          if (o.clear) { built.fill(null); g.push(); return; }
          if (typeof o.slot === 'number') { if (built[o.slot] != null) { built[o.slot] = null; g.push(); } return; }
          const gap = built.indexOf(null);
          if (typeof o.i !== 'number' || gap < 0 || built.includes(o.i) || !echo.tiles[p.id][o.i]) return;
          built[gap] = o.i;
          if (!built.includes(null)) {
            const spelled = built.map(i => echo.tiles[p.id][i]).join('');
            if (spelled === word) {
              echo.order.push(p.id);
              const place = echo.order.length;
              echo.done[p.id] = { place };
              g.practised(p, w); // spelled right: it counts as practising the word
              r.mini.scores[p.id] = (r.mini.scores[p.id] || 0) + 2 + (place === 1 ? 2 : place === 2 ? 1 : 0);
              g.fx(p, place === 1 ? 'bonus' : 'correct', place === 1 ? 'fx.fastest' : null);
              g.tv({ s: 'coin' });
            } else {
              g.fx(p, 'wrong', 'fx.echoWrong');
            }
          }
          g.push();
        },
      });
      r.again = null;
      if (!alive()) return null;

      // Show the word: who spelled it, and what it means.
      const common = meanings[r.common] || meanings.en || Object.values(meanings)[0];
      echo.reveal = { word: w[learn], meanings, answer: common, spelled: echo.order.slice() };
      r.reveal = { word: w[learn], learning: learn, answer: common, meanings };
      r.msg = g.M('msg.means', { word: w[learn], meaning: common });
      for (const p of g.players()) if (!echo.done[p.id] && p.sock) g.fx(p, 'soft');
      g.tv({ s: 'reveal', say: w[learn], lang: learn, delay: 400 });
      g.push();
      await g.sleep(3600);
    }
    return { scores: r.mini.scores };
  },
};

module.exports.ALIKE = ALIKE;

// ----- For the automated test (scripts/bots.js) -----
module.exports.test = {
  // Spell the word, letter by letter, now and then with a slip that gets taken out again.
  play(st, me, tap) {
    const e = st.phase === 'echo' && st.mini.echo;
    if (!e || !e.word || e.reveal || !e.tiles[me.pid] || e.done[me.pid]) return;
    const tiles = e.tiles[me.pid], built = e.built[me.pid] || [];
    const key = e.id + ':' + built.join(',');
    if (me.echoWait === key) return;
    me.echoWait = key;
    // A wrong letter: take it out by tapping its slot (the next letter then fills that gap).
    const wrongAt = built.findIndex((i, k) => i != null && tiles[i] !== e.word[k]);
    if (wrongAt >= 0) return tap({ id: e.id, slot: wrongAt });
    const gap = built.indexOf(null);
    if (gap < 0) return;
    const free = tiles.map((x, i) => [x, i]).filter(([, i]) => !built.includes(i));
    const right = free.find(([x]) => x === e.word[gap]);
    const slip = Math.random() < 0.12 ? free.find(([x]) => x !== e.word[gap]) : null;
    const pick = slip || right;
    if (pick) tap({ id: e.id, i: pick[1] });
  },
  check(s, seen, fail) {
    const e = s.phase === 'echo' && s.mini.echo;
    if (!e || !e.word) return;
    const counts = a => a.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {});
    for (const [pid, tiles] of Object.entries(e.tiles)) {
      const p = s.players.find(x => x.id === pid);
      const have = counts(tiles), need = counts(e.word);
      if (Object.entries(need).some(([x, n]) => (have[x] || 0) < n)) fail((p ? p.name : pid) + ' is missing letters for ' + e.word.join(''));
      if (p && p.level === 1 && tiles.length !== e.word.length) fail("a level 1 player should get only the word's letters");
    }
    for (const pid of Object.keys(e.done)) if (!(s.mini.scores[pid] >= 2)) fail('a right word should score points');
  },
};
