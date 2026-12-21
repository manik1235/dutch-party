'use strict';
// Teken het (draw it): one player gets a word in the learning language (with its meaning and a picture
// to go by) and draws it on their phone; the drawing appears live on the TV. Everyone else picks the
// word from four options on their phone, one guess each.
//
// Teams, balanced by level. A right guess scores for the guesser's team (the first right guess a bit
// more), and the drawer's team scores for every right guess too, so a clear drawing pays. The drawer
// alternates between the teams. Works from two players (one against one).
//
// The drawing travels as "ink" events straight to the TV (not in the shared game state, which every
// phone receives): each is part of a stroke, an undo or a clear.

const path = require('path');
const fs = require('fs');
const { normalizeWords } = require('../lib/data');

// The built-in words, for pictures and topics a family's own word list doesn't have yet.
let builtIn = null;
const defaults = () => builtIn || (builtIn = new Map(normalizeWords(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'words.default.json'), 'utf8'))).words.map(w => [w.id, w])));

const SECONDS = 50;
const OPTIONS = 4;
const RIGHT = 2, FIRST = 1, DRAWER = 1;

module.exports = {
  id: 'draw',
  msg: 'msg.miniDraw',
  roles: { prompt: 'learning', answers: 'learning', sides: true },
  music: 'mini',
  sides: true,
  minPlayers: 2,

  async run(g) {
    const { r, alive } = g;
    const learn = g.roomLearning();
    const teams = (r.mini.sides || []).map(t => ({ ...t, score: 0, next: 0 }));
    if (teams.length < 2) return { scores: r.mini.scores };
    // Drawable words: the ones with a picture, at a level everyone can manage.
    const level = Math.max(...g.players().map(p => p.level));
    // A word's picture and topics: its own, or the built-in list's for the same word.
    const words = r.words.map(w => { const d = defaults().get(w.id); return d && (!w.img || !w.tags) ? { ...w, img: w.img || d.img, tags: w.tags || d.tags } : w; });
    const ok = w => w.img && w[learn] && w[learn].length <= 14;
    let pool = words.filter(w => ok(w) && w.lvl <= Math.min(5, level + 1));
    if (pool.length < 8) pool = words.filter(ok);
    if (pool.length < OPTIONS) return { scores: r.mini.scores };
    const teamOf = pid => teams.find(t => t.members.includes(pid));
    const more = Math.max(0, ...g.players().map(p => p.more || 0));
    // One drawing per player, up to four, the teams taking turns.
    const turns = Math.min(4, Math.max(2, g.players().filter(p => p.sock).length));
    const used = new Set();
    const draw = r.mini.draw = { teams, drawer: null, id: null, options: [], guesses: {}, reveal: null, word: null };
    r.mini.n = turns;
    r.phase = 'draw';

    for (let k = 0; k < turns; k++) {
      if (!alive()) return null;
      const team = teams[k % teams.length];
      const members = team.members.map(id => g.players().find(p => p.id === id)).filter(p => p && p.sock);
      if (!members.length) continue;
      const drawer = members[team.next++ % members.length];
      // The word, and three others from the same topic where possible (so the options are close).
      const w = g.pick(pool.filter(x => !used.has(x.id))) || g.pick(pool);
      used.add(w.id);
      const topic = (w.tags || [])[0];
      const near = g.shuffle(pool.filter(x => x.id !== w.id && topic && (x.tags || []).includes(topic)));
      const rest = g.shuffle(pool.filter(x => x.id !== w.id && !near.includes(x)));
      const options = g.shuffle([w, ...near.concat(rest).slice(0, OPTIONS - 1)]);
      const meanings = g.meanings(w, learn);
      Object.assign(draw, {
        drawer: drawer.id, id: g.id(4), guesses: {}, reveal: null,
        options: options.map(x => x[learn]),
        // Only the drawer's phone shows this (the TV and the guessers don't).
        word: { for: drawer.id, text: w[learn], img: w.img, meanings },
      });
      if (process.env.DP_TEST) draw.answer = options.indexOf(w);
      r.mini.i = k + 1;
      r.msg = g.M('msg.drawTurn', { name: drawer.name, team: team.name });
      g.tv({ ink: { clear: true } });
      g.fx(drawer, 'yourturn', 'fx.drawYou');
      const end = g.clock() + (SECONDS * 1000 * (1 + more / 100)) / g.SPEED;
      r.mini.left = Math.ceil((end - g.clock()) / 1000);
      g.push();

      let first = null;
      await new Promise(resolve => {
        let over = false;
        const stop = () => { if (!over) { over = true; clearInterval(watch); r.tap = null; resolve(); } };
        const guessers = () => g.players().filter(p => p.sock && p.id !== drawer.id);
        const watch = setInterval(() => {
          if (!alive() || g.clock() >= end) return stop();
          if (r.paused) return;
          const left = Math.max(0, Math.ceil((end - g.clock()) / 1000));
          if (left !== r.mini.left) { r.mini.left = left; if (left <= 5 && left > 0) g.tv({ s: 'tick' }); g.push(); }
          // Everyone has guessed: no need to wait.
          const gs = guessers();
          if (gs.length && gs.every(p => draw.guesses[p.id])) stop();
        }, 150);
        r.tap = (p, o) => {
          if (over || !o || o.id !== draw.id || r.paused) return;
          if (p.id === drawer.id) {
            // The drawer's ink goes straight to the TV.
            if (o.ink && typeof o.ink === 'object' && JSON.stringify(o.ink).length < 8000) g.tv({ ink: o.ink });
            return;
          }
          if (draw.guesses[p.id] || typeof o.guess !== 'number' || !draw.options[o.guess]) return;
          const right = draw.options[o.guess] === w[learn];
          draw.guesses[p.id] = { right, at: Date.now() };
          const t = teamOf(p.id);
          if (right) {
            if (t) t.score += RIGHT + (first ? 0 : FIRST);
            team.score += DRAWER;
            if (!first) first = p.id;
            g.fx(p, 'correct');
            g.tv({ s: 'coin' });
          } else {
            g.fx(p, 'wrong');
          }
          g.push();
        };
      });
      if (!alive()) return null;

      // Show the word and its picture, and who got it.
      const common = meanings[r.common] || meanings.en || '';
      draw.reveal = { text: w[learn], img: w.img, meaning: common, meanings, right: Object.keys(draw.guesses).filter(id => draw.guesses[id].right) };
      draw.word = null;
      r.msg = g.M('msg.drawWas', { word: w[learn], meaning: common });
      g.tv({ s: 'reveal', say: w[learn], lang: learn, delay: 300 });
      g.push();
      await g.sleep(3600);
    }
    g.tv({ ink: { clear: true } });
    for (const t of teams) for (const pid of t.members) r.mini.scores[pid] = t.score;
    return { scores: r.mini.scores };
  },
};
