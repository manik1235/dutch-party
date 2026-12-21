'use strict';
// Luister goed! The TV says a word in the room's learning language, and everyone picks its meaning in
// their own language. Choices and time depend on each player's level. The fastest right answer gets a
// bonus point.

module.exports = {
  id: 'listen',
  msg: 'msg.miniListen',
  roles: { prompt: 'learning', answers: 'own', shared: true },
  music: null, // no music: the spoken word must be clear

  async run(g) {
    const { r, alive } = g;
    const base = Math.min(...g.players().map(p => p.level));
    const learn = g.roomLearning();
    r.mini.n = 4;
    const used = new Set();
    for (let i = 0; i < 4; i++) {
      if (!alive()) return null;
      const pool = r.words.filter(w => w.lvl <= Math.min(5, base + 1) && w[learn]);
      const w = g.sharedWord(pool, used);
      used.add(w.id);
      Object.assign(r, { phase: 'listen', reveal: null, msg: g.M('msg.word', { i: i + 1, n: 4 }) });
      r.mini.i = i + 1;
      g.players().forEach(p => { p.answered = false; });
      g.push();
      g.tv({ say: w[learn], lang: learn, repeat: true });
      r.again = () => g.tv({ say: w[learn], lang: learn }); // the speaker buttons
      await g.sleep(900);
      const results = await Promise.all(g.players().map(async p => [p, await g.ask(p, g.makeQuestion(p, { word: w, learn, dir: 'meaning', ctx: 'listen' }))]));
      r.again = null;
      if (!alive()) return null;
      let best = null;
      for (const [p, res] of results) {
        if (!res.correct) continue;
        r.mini.scores[p.id] = (r.mini.scores[p.id] || 0) + 1;
        if (!best || res.ms < best[1].ms) best = [p, res];
      }
      if (best) { r.mini.scores[best[0].id]++; g.fx(best[0], 'bonus', 'fx.fastest'); }
      // The meaning in every language the word has, so each screen can show its own.
      const meanings = g.meanings(w, learn);
      const common = meanings[r.common] || meanings.en || Object.values(meanings)[0];
      r.reveal = { word: w[learn], learning: learn, answer: common, meanings, fastest: best ? best[0].name : null };
      r.msg = g.M('msg.means', { word: w[learn], meaning: common });
      g.tv({ s: 'reveal', say: w[learn], lang: learn, delay: 500 });
      g.push();
      await g.sleep(3400);
    }
    return { scores: r.mini.scores };
  },
};

// ----- For the automated test (scripts/bots.js) -----
module.exports.test = {
  check(s, seen, fail) {
    if (s.phase === 'listen' && s.reveal && !(s.reveal.word && s.reveal.meanings && s.reveal.meanings.en)) fail('the reveal is missing the word or its meanings');
  },
};
