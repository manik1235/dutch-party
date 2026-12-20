'use strict';
// Shared engine for the team games: the team builds something in order (the letters of a word, the
// words of a sentence) by tapping tiles that are spread over everyone's phones. Each needed tile is on
// exactly one phone, mixed with decoys, so players have to talk to each other. A wrong tile costs time.
// Every finished item gives every player coins.
//
//   items:     [{ tokens: ['h','o','n','d'], clue: { en: 'dog', … }, spoken: 'hond', show: 'hond' }]
//   decoy(item, hand): a tile to add to a phone's hand that isn't needed, or null
//   perPhone:  how many tiles each phone should get
//   seconds:   time for the whole minigame (players' "more time" settings make it longer)
//   prize:     coins per finished item, for every player
//   kind:      'letters' or 'words' (how the TV and phones show them)

const PENALTY = 2000;  // a wrong tile costs 2 seconds
const MAX_PRIZE = 12;  // the most coins a team game gives each player, so it doesn't outweigh the rest

module.exports = async function runTiles(g, { items, decoy, perPhone, seconds, prize, kind }) {
  const { r, alive } = g;
  const cur0 = () => r.mini.cur;
  const more = Math.max(0, ...g.players().map(p => p.more || 0));
  let end = g.clock() + (seconds * 1000 * (1 + more / 100)) / g.SPEED;
  let done = 0;
  r.phase = 'tiles';
  r.mini.done = 0;
  r.mini.prize = prize;
  r.mini.kind = kind;
  r.msg = g.M('msg.tilesGo');

  const tick = setInterval(() => {
    if (r.paused || r.phase !== 'tiles') return;
    const left = Math.max(0, Math.ceil((end - g.clock()) / 1000));
    if (left !== r.mini.left) {
      r.mini.left = left;
      if (left <= 5 && left > 0) g.tv({ s: 'tick' });
      g.push();
    }
  }, 200);

  try {
    for (const item of items) {
      if (!alive() || g.clock() >= end) break;
      const team = g.players();
      if (!team.length) break;

      // Deal the tiles: every needed tile on exactly one phone, then decoys to fill each hand.
      const need = [...new Set(item.tokens)];
      const hands = team.map(() => []);
      g.shuffle(need).forEach((t, i) => hands[i % team.length].push(t));
      const size = Math.max(perPhone, Math.ceil(need.length / team.length) + 2);
      for (const h of hands) {
        let guard = 0;
        while (h.length < size && guard++ < 50) { const d = decoy(item, h); if (d != null && !h.includes(d)) h.push(d); }
      }
      const dealId = g.id(4);
      team.forEach((p, i) => {
        p.tiles = { id: dealId, kind, tiles: g.shuffle(hands[i]), clue: item.clue[p.speaks] || item.clue[r.common] || item.clue.en || Object.values(item.clue)[0] };
        g.sendTiles(p);
      });
      r.mini.cur = {
        kind, slots: item.tokens.length, filled: [], wrongAt: 0, wrongBy: null, complete: false, answer: null,
        clue: item.clue[r.common] || item.clue.en || Object.values(item.clue)[0], clues: item.clue,
      };
      r.mini.i = done + 1;
      // Only for the automated test (scripts/bots.js): show bots the next tile, so they can finish items.
      if (process.env.DP_TEST) Object.defineProperty(cur0(), 'next', { enumerable: true, get: () => item.tokens[r.mini.cur.filled.length] });
      g.push();

      // If the TV removes a player, their tiles go to someone else so the team can still finish.
      r.onLeave = gone => {
        const to = g.players().find(p => p.tiles && p.tiles.id === dealId);
        if (!gone.tiles || !to) return;
        to.tiles.tiles.push(...gone.tiles.tiles.filter(t => !to.tiles.tiles.includes(t)));
        gone.tiles = null;
        g.sendTiles(to);
      };
      const finished = await new Promise(resolve => {
        let over = false;
        const stop = v => { if (!over) { over = true; clearInterval(watch); r.tap = null; r.onLeave = null; resolve(v); } };
        const watch = setInterval(() => { if (!alive() || g.clock() >= end) stop(false); }, 100);
        r.tap = (p, o) => {
          if (over || !p.tiles || !o || o.id !== p.tiles.id) return;
          const tile = p.tiles.tiles[o.i];
          if (tile == null) return;
          const cur = r.mini.cur;
          if (tile === item.tokens[cur.filled.length]) {
            cur.filled.push(tile);
            g.fx(p, 'step');
            g.tv({ s: 'step' });
            if (cur.filled.length === item.tokens.length) stop(true);
          } else {
            end -= PENALTY / g.SPEED;
            cur.wrongAt = Date.now();
            cur.wrongBy = p.name;
            g.fx(p, 'wrong');
            g.tv({ s: 'boo' });
          }
          g.push();
        };
      });
      if (!alive()) return null;

      const cur = r.mini.cur;
      cur.answer = item.show;
      if (finished) {
        done++;
        r.mini.done = done;
        cur.complete = true;
        g.players().forEach(p => g.fx(p, 'correct'));
        g.tv({ s: 'yay', say: item.spoken, lang: item.lang, delay: 300 });
      } else {
        g.tv({ s: 'aww', say: item.spoken, lang: item.lang, delay: 300 });
      }
      g.players().forEach(p => { p.tiles = null; g.sendTiles(p); });
      g.push();
      await g.sleep(finished ? 2600 : 3200);
      if (!finished) break; // time ran out
    }
  } finally {
    clearInterval(tick);
    r.tap = null;
    r.onLeave = null;
    r.players.forEach(p => { p.tiles = null; });
  }
  if (!alive()) return null;
  g.tv({ s: 'whistle' });
  return { team: { done, prize: Math.min(MAX_PRIZE, done * prize) } };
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
