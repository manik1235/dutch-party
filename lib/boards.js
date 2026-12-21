'use strict';
// The boards. A board is a map of spaces: each space has a type and says which space(s) come next.
// A space with two "next" spaces is a fork, where the player chooses a way on their phone.
//
//   { id, layout: 'grid' | 'free', spaces: [{ type, next: [i], x, y, name? }], forks: { i: [{ to, nl, en }] },
//     landmarks: [{ nl, en, img, x, y, near: [i] }], bridge?: { fork, way, spaces: [i], x, y } }
//
// Space types: start, blue (+3 coins), red (−3 coins), q (a question), duel (a question against another
// player, picked at random: the fastest right answer takes coins from the other).
// A board can have a drawbridge on one way out of a fork: some rounds it's open (up, for the boats),
// and nobody can take that way until it closes again (see bridgeRound() in lib/game.js).
// "grid" boards are drawn as a ring of tiles (the classic board); "free" boards place each space at x, y
// (percent of the board's width and height) and draw their own scenery.

// The classic board: a ring of 24 tiles.
const CLASSIC = ['start', 'blue', 'q', 'blue', 'red', 'q', 'blue', 'duel', 'q', 'blue', 'red', 'q',
  'blue', 'q', 'blue', 'red', 'blue', 'q', 'blue', 'duel', 'q', 'red', 'blue', 'q'];

const classic = {
  id: 'classic',
  layout: 'grid',
  spaces: CLASSIC.map((type, i) => ({ type, next: [(i + 1) % CLASSIC.length] })),
  forks: {},
  landmarks: [],
};

// De grachten (the canals): a loop along the quays of Amsterdam with two forks.
// Clockwise from the start (bottom left). The middle stays clear for the TV's message panel.
function grachten() {
  const spaces = [];
  const add = (type, x, y) => { spaces.push({ type, x, y, next: [] }); return spaces.length - 1; };
  const chain = ids => ids.forEach((id, k) => { if (k) spaces[ids[k - 1]].next.push(id); });

  // Bottom quay, left to right.
  const bottom = [['start', 8], ['blue', 18], ['q', 28], ['blue', 38], ['red', 48], ['q', 58], ['duel', 68], ['q', 78]]
    .map(([t, x]) => add(t, x, 89));
  const fork1 = add('blue', 91, 88);          // bottom right: the first fork
  // Right side, the long way: along the outer canal.
  const outer1 = [['q', 78], ['blue', 66], ['red', 54], ['q', 42], ['blue', 30]].map(([t, y]) => add(t, 93, y));
  // Right side, the short way: over the drawbridge (fewer spaces, but a red one, and some rounds the
  // bridge is open and this way is closed).
  const inner1 = [['red', 70], ['blue', 50], ['q', 30]].map(([t, y]) => add(t, 80, y));
  const topRight = add('blue', 91, 12);
  // Top quay, right to left.
  const top = [['q', 80], ['blue', 70], ['red', 60], ['q', 50], ['duel', 40], ['q', 30], ['blue', 20]].map(([t, x]) => add(t, x, 11));
  const fork2 = add('q', 8, 12);              // top left: the second fork
  // Left side, along the canal houses: questions.
  const outer2 = [['q', 27], ['blue', 41], ['q', 55], ['q', 69]].map(([t, y]) => add(t, 7, y));
  // Left side, past the flower market: coins, and a red one.
  const inner2 = [['blue', 32], ['red', 50], ['blue', 68]].map(([t, y]) => add(t, 19, y));

  chain([...bottom, fork1]);
  chain([fork1, ...outer1, topRight]);
  chain([fork1, ...inner1, topRight]);
  chain([topRight, ...top, fork2]);
  chain([fork2, ...outer2, bottom[0]]);
  chain([fork2, ...inner2, bottom[0]]);

  const forks = {
    [fork1]: [
      { to: outer1[0], nl: 'langs de gracht', en: 'along the canal' },
      { to: inner1[0], nl: 'over de brug', en: 'over the bridge' },
    ],
    [fork2]: [
      { to: outer2[0], nl: 'langs de grachtenpanden', en: 'past the canal houses' },
      { to: inner2[0], nl: 'over de bloemenmarkt', en: 'through the flower market' },
    ],
  };

  // Landmarks, with their Dutch names. Landing next to one, the TV says its name.
  const landmarks = [
    { nl: 'de brug', en: 'the bridge', img: '🌉', x: 86, y: 50 },
    { nl: 'het grachtenpand', en: 'the canal house', img: '🏘️', x: 13, y: 22 },
    { nl: 'de bloemenmarkt', en: 'the flower market', img: '💐', x: 25, y: 50 },
    { nl: 'de fiets', en: 'the bicycle', img: '🚲', x: 33, y: 80 },
    { nl: 'de boot', en: 'the boat', img: '⛵', x: 63, y: 80 },
    { nl: 'de tram', en: 'the tram', img: '🚋', x: 45, y: 4 },
    { nl: 'de kerk', en: 'the church', img: '⛪', x: 75, y: 4 },
    { nl: 'het museum', en: 'the museum', img: '🏛️', x: 13, y: 78 },
    { nl: 'het café', en: 'the café', img: '☕', x: 86, y: 20 },
    { nl: 'de eend', en: 'the duck', img: '🦆', x: 86, y: 76 },
  ];
  // Each landmark belongs to the spaces closest to it.
  for (const lm of landmarks) {
    const d = (s) => Math.hypot((s.x - lm.x) * 1.33, s.y - lm.y); // the board is 4:3
    lm.near = spaces.map((s, i) => [i, d(s)]).filter(([, dist]) => dist < 13).map(([i]) => i);
  }
  // The drawbridge: on the short way out of the first fork, by the bridge landmark.
  const bridge = { fork: fork1, way: inner1[0], spaces: inner1, x: 86, y: 50 };
  return { id: 'grachten', layout: 'free', spaces, forks, landmarks, bridge };
}

const BOARDS = { classic, grachten: grachten() };
const BOARD_IDS = Object.keys(BOARDS);

module.exports = { BOARDS, BOARD_IDS };
