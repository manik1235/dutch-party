'use strict';
// De tegelvloer (the tile floor): a team game. The TV shows a clue in the common language, and the team
// spells the word in the learning language with letter tiles spread over everyone's phones.

const runTiles = require('./tiles');
const { letters } = runTiles;

const DECOYS = ['a', 'e', 'i', 'o', 'u', 'n', 'r', 's', 't', 'l', 'd', 'g', 'k', 'm', 'h', 'p', 'b', 'v', 'w', 'z', 'j', 'ij', 'c', 'f'];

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
    const ok = w => w[learn] && /^[a-zà-ÿ]+$/i.test(w[learn]) && letters(w[learn]).length >= 3 && letters(w[learn]).length <= 9;
    let pool = r.words.filter(w => ok(w) && w.lvl <= lvl);
    if (pool.length < 6) pool = r.words.filter(ok);
    const items = g.shuffle(pool).slice(0, 12).map(w => ({
      tokens: letters(w[learn]), clue: g.meanings(w, learn), spoken: w[learn], show: w[learn], lang: learn,
    }));
    return runTiles(g, {
      items, kind: 'letters', perPhone: 6, seconds: 60, prize: 2,
      decoy: (item, hand) => g.pick(DECOYS.filter(d => !item.tokens.includes(d) && !hand.includes(d))),
    });
  },
};
