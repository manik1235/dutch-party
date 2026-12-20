'use strict';
// Shared engine for the team crossing games (the tile floor and the sentence bridge).
//
// The team crosses a gap from left to right, island by island. Between two islands they spell one item
// (a word, letter by letter, or a sentence, word by word). At each step there are a few stones side by
// side: the right next tile and some decoys. The stones are spread over everyone's phones, and each
// phone shows its stones in the same place as on the TV, so the team has to talk: "the top one, who
// has it?". The right stone moves everyone forward.
//
// Mistakes: the team has CHANCES per stretch. A wrong stone makes the stones they're standing on shaky
// and costs a chance; a right one after a mistake steadies them again by one. Running out of chances
// sends the team back to the last island with a new item. Islands are checkpoints.
// Reaching the far shore before time runs out gives a bonus; otherwise the team keeps what it earned.
//
//   pickItem(used): next item { tokens: [...], clue: { en: … }, spoken, show, lang, id } or null
//   decoys(item, step, n): n tiles that are not the right one at this step
//   kind: 'letters' or 'words'; islands: stretches to cross; seconds: time for the whole crossing
//   perIsland: coins per island for every player; bonus: coins for reaching the far shore

const CHANCES = 3;
const MAX_PRIZE = 12; // the most coins a team game gives each player, so it doesn't outweigh the rest

module.exports = async function runCrossing(g, { pickItem, decoys, kind, islands, seconds, perIsland, bonus }) {
  const { r, alive } = g;
  const more = Math.max(0, ...g.players().map(p => p.more || 0));
  const end = g.clock() + (seconds * 1000 * (1 + more / 100)) / g.SPEED;
  const used = new Set();
  let reached = 0;     // islands reached (checkpoints)
  let crossed = false; // made it to the far shore

  r.phase = 'tiles';
  r.msg = g.M('msg.tilesGo');
  const cross = r.mini.cross = {
    kind, islands, reached: 0, chances: CHANCES, maxChances: CHANCES, falls: 0,
    item: null, step: 0, stones: [], event: null, crossed: false,
  };
  r.mini.left = Math.ceil((end - g.clock()) / 1000);

  const tick = setInterval(() => {
    if (r.paused || r.phase !== 'tiles') return;
    const left = Math.max(0, Math.ceil((end - g.clock()) / 1000));
    if (left !== r.mini.left) { r.mini.left = left; if (left <= 5 && left > 0) g.tv({ s: 'tick' }); g.push(); }
  }, 200);
  const event = (type, extra) => { cross.event = Object.assign({ type, at: Date.now() }, extra || {}); };

  // A new item for the stretch the team is on (after reaching an island, or after falling).
  function startItem() {
    const item = pickItem(used);
    if (!item) return null;
    used.add(item.id);
    cross.item = {
      slots: item.tokens.length, filled: [],
      clue: item.clue[r.common] || item.clue.en || Object.values(item.clue)[0], clues: item.clue,
    };
    cross.step = 0;
    return item;
  }

  // Lays out the stones for the current step and gives each phone its own.
  function dealStep(item) {
    const team = g.players();
    const n = Math.min(4, Math.max(3, team.length + 1)); // stones per step
    const tiles = g.shuffle([item.tokens[cross.step], ...decoys(item, cross.step, n - 1)]);
    const owners = g.shuffle(team.slice()); // who holds which stone changes every step
    const stepId = g.id(4);
    cross.stones = tiles.map((label, row) => ({ row, label, owner: owners[row % owners.length].id }));
    if (process.env.DP_TEST) cross.next = item.tokens[cross.step]; // only for the automated test
    for (const p of team) {
      p.tiles = {
        id: stepId, kind, rows: tiles.length, step: cross.step, slots: item.tokens.length,
        mine: cross.stones.filter(s => s.owner === p.id).map(s => ({ row: s.row, label: s.label })),
        clue: item.clue[p.speaks] || item.clue[r.common] || item.clue.en || Object.values(item.clue)[0],
        filled: cross.item.filled.slice(), chances: cross.chances,
      };
      g.sendTiles(p);
    }
  }

  try {
    let item = startItem();
    while (item && alive() && g.clock() < end) {
      dealStep(item);
      g.push();
      const result = await new Promise(resolve => {
        let over = false;
        const stop = v => { if (!over) { over = true; clearInterval(watch); r.tap = null; r.onLeave = null; resolve(v); } };
        const watch = setInterval(() => { if (!alive() || g.clock() >= end) stop('time'); }, 100);
        // If the TV removes a player, deal the step again without them.
        r.onLeave = () => stop('redeal');
        r.tap = (p, o) => {
          if (over || !p.tiles || !o || o.id !== p.tiles.id) return;
          const stone = cross.stones[o.row];
          if (!stone || stone.owner !== p.id) return;
          stop(stone.label === item.tokens[cross.step] ? { right: true, p, row: o.row } : { right: false, p, row: o.row });
        };
      });
      if (!alive()) return null;
      if (result === 'time') break;
      if (result === 'redeal') continue;

      if (result.right) {
        cross.item.filled.push(item.tokens[cross.step]);
        cross.step++;
        if (cross.chances < CHANCES) cross.chances++; // a right answer steadies the stones again
        event('right', { by: result.p.name, row: result.row });
        g.fx(result.p, 'step');
        g.tv({ s: 'step' });
        if (cross.step < item.tokens.length) continue;

        // Island reached: a checkpoint.
        reached++;
        cross.reached = reached;
        cross.chances = CHANCES;
        cross.stones = [];
        g.players().forEach(p => { p.tiles = null; g.sendTiles(p); g.fx(p, 'correct'); });
        const last = reached >= islands;
        if (last) { crossed = true; cross.crossed = true; }
        event(last ? 'shore' : 'island', { answer: item.show });
        g.tv({ s: last ? 'fanfare' : 'yay', say: item.spoken, lang: item.lang, delay: 300 });
        g.push();
        await g.sleep(2600);
        if (last) break;
        item = startItem();
      } else {
        cross.chances--;
        g.fx(result.p, 'wrong');
        if (cross.chances > 0) {
          event('wrong', { by: result.p.name, row: result.row, left: cross.chances });
          g.players().forEach(p => g.fx(p, 'lose'));
          g.tv({ s: 'boo' });
          continue;
        }
        // Out of chances: back to the last island with a new item.
        cross.falls++;
        cross.chances = CHANCES;
        cross.stones = [];
        event('fall', { by: result.p.name, answer: item.show });
        g.players().forEach(p => { p.tiles = null; g.sendTiles(p); });
        g.tv({ s: 'aww', say: item.spoken, lang: item.lang, delay: 400 });
        g.push();
        await g.sleep(3000);
        item = startItem();
      }
    }
  } finally {
    clearInterval(tick);
    r.tap = null;
    r.onLeave = null;
    r.players.forEach(p => { p.tiles = null; g.sendTiles(p); });
  }
  if (!alive()) return null;
  if (!crossed) { event('time'); g.tv({ s: 'whistle' }); g.push(); await g.sleep(1500); }
  const prize = Math.min(MAX_PRIZE, reached * perIsland + (crossed ? bonus : 0));
  return { team: { done: reached, crossed, prize } };
};

// Splits a word into letter tiles. Dutch "ij" is one tile, as it's often treated as one letter.
module.exports.letters = word => {
  const out = [];
  const w = word.toLowerCase();
  for (let i = 0; i < w.length; i++) {
    if (w[i] === 'i' && w[i + 1] === 'j') { out.push('ij'); i++; } else out.push(w[i]);
  }
  return out;
};
