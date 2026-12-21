'use strict';
// De zinnenbrug (the sentence bridge): a team crossing. For each stretch, the TV shows a sentence in the
// common language and the team builds it in the learning language, word by word from left to right,
// choosing the right stone at each step. See crossing.js.

const runCrossing = require('./crossing');

// "Ik heb een hond." → ['Ik', 'heb', 'een', 'hond'] (punctuation is shown, not chosen).
const words = s => s.replace(/[.,!?;:"“”„]/g, ' ').split(/\s+/).filter(Boolean);

module.exports = {
  id: 'bridge',
  msg: 'msg.miniBridge',
  roles: { prompt: 'common', answers: 'learning', shared: true, team: true },
  music: 'mini',
  team: true,

  async run(g) {
    const { r } = g;
    const learn = g.roomLearning();
    const lvl = g.teamLevel();
    // Short sentences: three of them make a crossing.
    const ok = s => s[learn] && words(s[learn]).length >= 3 && words(s[learn]).length <= 6;
    let pool = r.sentences.filter(s => ok(s) && s.lvl <= lvl);
    if (pool.length < 5) pool = r.sentences.filter(ok);
    // Decoys are words from other sentences.
    const spare = [...new Set(r.sentences.filter(s => s[learn]).flatMap(s => words(s[learn])))];
    return runCrossing(g, {
      kind: 'words', islands: 3, seconds: 110, perIsland: 3, bonus: 4,
      pickItem: used => {
        const s = g.pick(pool.filter(x => !used.has(x.id))) || g.pick(pool);
        return s && { id: s.id, tokens: words(s[learn]), clue: g.meanings(s, learn), spoken: s[learn], show: s[learn], lang: learn };
      },
      decoys: (item, step, n) => {
        const right = item.tokens[step].toLowerCase();
        return g.shuffle(spare.filter(w => w.toLowerCase() !== right)).slice(0, n);
      },
    });
  },
};

module.exports.test = runCrossing.test; // the bots and checks are the crossing's
