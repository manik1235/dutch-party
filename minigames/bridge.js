'use strict';
// De zinnenbrug (the sentence bridge): a team game. The TV shows a sentence in the common language, and
// the team builds it in the learning language from word tiles spread over everyone's phones.

const runTiles = require('./tiles');

// "Ik heb een hond." → ['Ik', 'heb', 'een', 'hond'] (punctuation is shown, not tapped).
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
    const ok = s => s[learn] && words(s[learn]).length >= 3 && words(s[learn]).length <= 9;
    let pool = r.sentences.filter(s => ok(s) && s.lvl <= lvl);
    if (pool.length < 4) pool = r.sentences.filter(ok);
    const items = g.shuffle(pool).slice(0, 10).map(s => ({
      tokens: words(s[learn]), clue: g.meanings(s, learn), spoken: s[learn], show: s[learn], lang: learn,
    }));
    // Decoys are words from other sentences that aren't in this one.
    const spare = [...new Set(r.sentences.filter(s => s[learn]).flatMap(s => words(s[learn])))];
    return runTiles(g, {
      items, kind: 'words', perPhone: 4, seconds: 75, prize: 3,
      decoy: (item, hand) => {
        const lower = new Set(item.tokens.map(t => t.toLowerCase()));
        return g.pick(spare.filter(w => !lower.has(w.toLowerCase()) && !hand.includes(w)));
      },
    });
  },
};
