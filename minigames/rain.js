'use strict';
// Woordregen (word rain): words in the learning language fall down the TV. Each player has a topic
// ("Food!", "Animals!"), shown on their phone, and taps when a word from their topic is falling.
// A right tap catches the word (+1); a tap with nothing of your topic on screen costs a point.
//
// Topics come from the word list's "tags". Each player gets a different topic where possible, chosen
// for their level: one player's words are everyone else's decoys. Fair for mixed levels, and loud.

const { withBuiltIn } = require('../lib/data');

const SECONDS = 50;
const FALL_MS = 7000;     // how long a word takes to fall from top to bottom
const EVERY_MS = 1150;    // a new word this often
const CATCH_FROM = 0.06;  // a word can be caught once it's this far down (so it's readable)…
const CATCH_TO = 0.97;    // …until it's this far
const MIN_WORDS = 6;      // a topic needs at least this many words to be someone's target

// Topics that make good targets, easiest first. Players at higher levels get the later ones.
const TOPICS = ['colours', 'animals', 'numbers', 'family', 'food', 'body', 'clothes', 'home', 'transport', 'nature', 'places', 'time', 'questions', 'actions', 'describing'];

module.exports = {
  id: 'rain',
  msg: 'msg.miniRain',
  roles: { prompt: 'learning', answers: 'own', shared: true },
  music: 'mini',

  async run(g) {
    const { r, alive } = g;
    const learn = g.roomLearning();
    // A word's topics: its own tags, or the built-in list's for the same word.
    const words = withBuiltIn(r.words).filter(w => w[learn] && w[learn].length <= 16);
    const tagsOf = w => w.tags || [];
    const of = topic => words.filter(w => tagsOf(w).includes(topic));
    const usable = TOPICS.filter(tp => of(tp).length >= MIN_WORDS);
    if (!usable.length) return { scores: r.mini.scores };

    // Each player's topic: one that suits their level, different from the others' where possible.
    const players = g.players();
    const taken = new Set();
    const topic = {};
    for (const p of g.shuffle(players.slice()).sort((a, b) => a.level - b.level)) {
      // Level 1 picks from the first few topics, level 5 from the later ones.
      const lo = Math.max(0, Math.round((p.level - 1) * (usable.length - 3) / 4));
      const fit = usable.slice(lo, lo + 4);
      const free = fit.filter(tp => !taken.has(tp));
      topic[p.id] = g.pick(free.length ? free : fit);
      taken.add(topic[p.id]);
    }

    const more = Math.max(0, ...players.map(p => p.more || 0));
    const fall = (FALL_MS * (1 + more / 200)) / g.SPEED; // more time: words fall a bit slower
    const end = g.clock() + (SECONDS * 1000) / g.SPEED;
    const rain = r.mini.rain = { id: g.id(4), topics: topic, drops: [], fallMs: Math.round(fall), last: {} };
    r.phase = 'rain';
    r.msg = g.M('msg.rainGo');

    // The TV draws the drops from their age, so every update says what the game clock reads now.
    const push = () => { rain.now = g.clock(); g.push(); };

    // The next word: about half the time one of somebody's topic (taking turns), otherwise any word.
    let turn = 0, n = 0, lastX = 50;
    const targets = [...new Set(Object.values(topic))];
    function nextWord() {
      const recent = new Set(rain.drops.map(d => d.wid));
      let pool;
      if (Math.random() < 0.5) pool = of(targets[turn++ % targets.length]);
      else pool = words;
      pool = pool.filter(w => !recent.has(w.id));
      return g.pick(pool.length ? pool : words);
    }
    function drop() {
      const w = nextWord();
      let x;
      do { x = 8 + Math.random() * 84; } while (Math.abs(x - lastX) < 18);
      lastX = x;
      rain.drops.push({ id: ++n, wid: w.id, text: w[learn], tags: tagsOf(w), x: Math.round(x), born: g.clock(), caught: [] });
      // Only words still on screen (and a moment after) are kept.
      rain.drops = rain.drops.filter(d => g.clock() - d.born < fall + 1500);
      push();
    }
    // Where a drop is: 0 at the top, 1 at the bottom.
    const pos = d => (g.clock() - d.born) / fall;

    let nextDrop = g.clock();
    await g.taps({
      until: end,
      every: 50,
      tickFrom: 3,
      onTick() {
        rain.now = g.clock(); // for the countdown's update
        if (g.clock() >= nextDrop && g.clock() < end - fall * 0.35) { drop(); nextDrop = g.clock() + EVERY_MS / g.SPEED; }
      },
      onTap(p, o) {
        if (o.id !== rain.id || !topic[p.id]) return;
        // The word of this player's topic that's lowest on screen and not yet caught by them.
        const mine = rain.drops
          .filter(d => d.tags.includes(topic[p.id]) && !d.caught.includes(p.id) && pos(d) >= CATCH_FROM && pos(d) <= CATCH_TO)
          .sort((a, b) => pos(b) - pos(a))[0];
        if (mine) {
          mine.caught.push(p.id);
          r.mini.scores[p.id] = (r.mini.scores[p.id] || 0) + 1;
          // The phone shows what the word means, in the player's own language.
          const w = words.find(x => x.id === mine.wid);
          const means = w ? g.meanings(w, learn) : {};
          rain.last[p.id] = { ok: true, text: mine.text, meaning: means[p.speaks] || means.en || '', at: Date.now() };
          g.fx(p, 'coin');
        } else {
          r.mini.scores[p.id] = Math.max(0, (r.mini.scores[p.id] || 0) - 1);
          rain.last[p.id] = { ok: false, at: Date.now() };
          g.fx(p, 'wrong');
        }
        push();
      },
    });
    if (!alive()) return null;
    g.tv({ s: 'whistle' });
    rain.over = true;
    push();
    await g.sleep(1500);
    return { scores: r.mini.scores };
  },
};

module.exports.TOPICS = TOPICS;

// ----- For the automated test (scripts/bots.js) -----
module.exports.test = {
  // Tap when a word of my topic is on screen (and now and then by mistake).
  play(st, me, tap) {
    const rn = st.phase === 'rain' && st.mini.rain;
    if (!rn || rn.over || !rn.topics[me.pid]) return;
    const now = rn.now + (Date.now() - me.stateAt);
    const mine = rn.drops.find(d => d.tags.includes(rn.topics[me.pid]) && !d.caught.includes(me.pid) && (now - d.born) / rn.fallMs > 0.25 && (now - d.born) / rn.fallMs < 0.85);
    const key = mine ? 'd' + mine.id : null;
    if (mine && me.rainSent !== key) { me.rainSent = key; tap({ id: rn.id }); return; }
    if (Math.random() < 0.004) tap({ id: rn.id }); // a slip
  },
  check(s, seen, fail) {
    const rn = s.phase === 'rain' && s.mini.rain;
    if (!rn) return;
    if (s.players.filter(p => p.on).some(p => !rn.topics[p.id])) fail('a player has no topic');
    if (Object.values(s.mini.scores).some(v => v < 0)) fail('a score went below zero');
    if (rn.drops.some(d => d.caught.length)) seen.caught = true;
  },
  done(seen, fail) { if (!seen.caught) fail('nobody caught a single word'); },
};
