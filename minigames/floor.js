'use strict';
// De tegelvloer (the tile floor): a team crossing. For each stretch, the TV shows a clue in the common
// language and the team spells the word in the learning language, letter by letter from left to right,
// choosing the right stone at each step. See crossing.js.

const runCrossing = require('./crossing');
const { letters } = runCrossing;

const ALPHABET = ['a', 'e', 'i', 'o', 'u', 'n', 'r', 's', 't', 'l', 'd', 'g', 'k', 'm', 'h', 'p', 'b', 'v', 'w', 'z', 'j', 'ij', 'c', 'f'];

module.exports = {
  id: 'floor',
  msg: 'msg.miniFloor',
  roles: { prompt: 'common', answers: 'learning', shared: true, team: true },
  music: 'mini',
  team: true,

  async run(g) {
    const { r } = g;
    const learn = g.roomLearning();
    const lvl = g.teamLevel();
    // Short words: three of them make a crossing.
    const ok = w => w[learn] && /^[a-zà-ÿ]+$/i.test(w[learn]) && letters(w[learn]).length >= 3 && letters(w[learn]).length <= 7;
    let pool = r.words.filter(w => ok(w) && w.lvl <= lvl);
    if (pool.length < 8) pool = r.words.filter(ok);
    return runCrossing(g, {
      kind: 'letters', islands: 3, seconds: 90, perIsland: 2, bonus: 4,
      pickItem: used => {
        const w = g.pick(pool.filter(x => !used.has(x.id))) || g.pick(pool);
        return w && { id: w.id, tokens: letters(w[learn]), clue: g.meanings(w, learn), spoken: w[learn], show: w[learn], lang: learn };
      },
      decoys: (item, step, n) => g.shuffle(ALPHABET.filter(a => a !== item.tokens[step])).slice(0, n),
    });
  },
};

module.exports.test = runCrossing.test; // the bots and checks are the crossing's
