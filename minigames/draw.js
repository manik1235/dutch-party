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

const { withBuiltIn } = require('../lib/data');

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
    const words = withBuiltIn(r.words);
    const ok = w => w.img && w[learn] && w[learn].length <= 14;
    let pool = words.filter(w => ok(w) && w.lvl <= Math.min(5, level + 1));
    if (pool.length < 8) pool = words.filter(ok);
    if (pool.length < OPTIONS) return { scores: r.mini.scores };
    const teamOf = pid => teams.find(t => t.members.includes(pid));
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
      const w = g.sharedWord(pool, used);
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
      g.push();

      let first = null;
      const guessers = () => g.players().filter(p => p.sock && p.id !== drawer.id);
      await g.taps({
        until: g.clock() + g.seconds(SECONDS),
        every: 150,
        onTick(stop) {
          // Everyone has guessed: no need to wait.
          const gs = guessers();
          if (gs.length && gs.every(p => draw.guesses[p.id])) stop();
        },
        onTap(p, o) {
          if (o.id !== draw.id) return;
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
            g.practised(p, w); // recognised the word: it counts as practice
            g.tv({ s: 'coin' });
          } else {
            g.fx(p, 'wrong');
          }
          g.push();
        },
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

// ----- For the automated test (scripts/bots.js) -----
module.exports.test = {
  // The drawer scribbles a few strokes; the others guess (usually right).
  play(st, me, tap) {
    const dr = st.phase === 'draw' && st.mini.draw;
    if (!dr || !dr.id || dr.reveal) return;
    if (dr.drawer === me.pid && me.drawSent !== dr.id) {
      me.drawSent = dr.id;
      for (let n = 0; n < 3; n++) setTimeout(() => tap({ id: dr.id, ink: { s: n, c: '#1b1f3b', w: 10, pts: [[100 + n * 200, 200], [300 + n * 200, 600]] } }), 100 * (n + 1));
    } else if (dr.drawer !== me.pid && !dr.guesses[me.pid] && me.guessSent !== dr.id) {
      me.guessSent = dr.id;
      const i = Math.random() < 0.7 ? dr.answer : (dr.answer + 1) % dr.options.length;
      setTimeout(() => tap({ id: dr.id, guess: i }), 400 + Math.random() * 600);
    }
  },
  check(s, seen, fail) {
    const d = s.phase === 'draw' && s.mini.draw;
    if (!d || !d.id) return;
    if (d.options.length !== 4 || new Set(d.options).size !== 4) fail('the options should be 4 different words: ' + d.options.join(', '));
    if (d.guesses[d.drawer]) fail('the drawer guessed their own drawing');
    if (d.reveal && d.reveal.right.length) seen.right = true;
  },
  done(seen, fail) { if (!seen.right) fail('nobody ever guessed a drawing'); },
};
