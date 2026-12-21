'use strict';
// Shared engine for the team crossing games (the tile floor and the sentence bridge).
//
// The team builds a bridge across a river from left to right, island by island. Between two islands
// they build one item: a word, letter by letter, or a sentence, word by word. At each step a few pieces
// float down the river: the right next piece and some decoys. Every screen shows all of them.
//
// Everyone picks the piece they think is next, and the screens show who picked what. Only when every
// connected player has picked the same piece does it float down and drop into the bridge, so the team
// has to talk and agree, and is right or wrong together:
//  - right: the bridge grows, and the stones steady again by one chance if they were shaky,
//  - wrong: the piece crashes into the bridge and sinks, costing a chance; the others stay to choose from.
// Out of chances (CHANCES per stretch), the bridge breaks and the team goes back to the last island with
// a new item. Islands are checkpoints. Reaching the far side before time runs out gives a bonus;
// otherwise the team keeps what it earned.
//
//   pickItem(used): next item { id, tokens: [...], clue: { en: … }, spoken, show, lang } or null
//   decoys(item, step, n): n pieces that are not the right one at this step
//   kind: 'letters' or 'words'; islands: stretches to cross; seconds: time for the whole crossing
//   perIsland: coins per island for every player; bonus: coins for reaching the far side

const CHANCES = 3;
const PIECES = 4;     // pieces to choose from at each step
const AGREE_MS = 1200; // everyone has to keep agreeing this long, so a last-second change still counts
const LAND_MS = 1800;  // the agreed piece is reeled in to the gap in the bridge
const MAX_PRIZE = 12;  // the most coins a team game gives each player, so it doesn't outweigh the rest

module.exports = async function runCrossing(g, { pickItem, decoys, kind, islands, seconds, perIsland, bonus }) {
  const { r, alive } = g;
  let end = g.clock() + g.seconds(seconds);
  const used = new Set();
  let reached = 0;
  let crossed = false;

  r.phase = 'tiles';
  r.msg = g.M('msg.tilesGo');
  const cross = r.mini.cross = {
    kind, islands, reached: 0, chances: CHANCES, maxChances: CHANCES, falls: 0,
    item: null, step: 0, stepId: null, pieces: [], picks: {}, agreeing: false, landing: null, event: null, crossed: false, celebrate: null,
    landMs: Math.round(LAND_MS / g.SPEED), // so the screens can time the reeling in
  };
  r.mini.left = Math.ceil((end - g.clock()) / 1000);

  // The clock stops while a piece is reeled in, while the team celebrates an island, and while a
  // broken bridge is rebuilt: those are animations, not thinking time.
  let frozen = false;
  async function hold(ms) {
    const t0 = g.clock();
    frozen = true;
    try { await g.sleep(ms); } finally { end += g.clock() - t0; frozen = false; }
  }
  const tick = setInterval(() => {
    if (r.paused || frozen || r.phase !== 'tiles') return;
    const left = Math.max(0, Math.ceil((end - g.clock()) / 1000));
    if (left !== r.mini.left) { r.mini.left = left; if (left <= 5 && left > 0) g.tv({ s: 'tick' }); g.push(); }
  }, 200);
  const event = (type, extra) => { cross.event = Object.assign({ type, at: Date.now() }, extra || {}); };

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
  function newStep(item) {
    cross.stepId = g.id(4);
    cross.pieces = g.shuffle([item.tokens[cross.step], ...decoys(item, cross.step, PIECES - 1)]).map((label, i) => ({ i, label, sunk: false }));
    cross.picks = {};
    cross.agreeing = false;
    if (process.env.DP_TEST) cross.next = item.tokens[cross.step]; // only for the automated test
  }

  // Waits until every connected player has picked the same piece (and kept it for AGREE_MS).
  // Resolves with the piece's index, or 'time' when time runs out.
  function agreement() {
    let since = 0;
    const voters = () => g.players().filter(p => p.sock);
    const agreed = () => {
      const v = voters();
      if (!v.length) return null;
      const first = cross.picks[v[0].id];
      if (first == null || cross.pieces[first].sunk) return null;
      return v.every(p => cross.picks[p.id] === first) ? first : null;
    };
    const check = () => {
      const a = agreed();
      if (a == null) { since = 0; if (cross.agreeing) { cross.agreeing = false; g.push(); } return; }
      if (!since) { since = g.clock(); cross.agreeing = true; g.tv({ s: 'tick' }); g.push(); }
    };
    // The countdown runs on its own (see tick above), as it stops while pieces are reeled in.
    return g.taps({
      until: () => end,
      countdown: false,
      timeout: 'time',
      onTick(stop) {
        check(); // also notices players who left or lost their connection
        if (since && g.clock() - since >= AGREE_MS / g.SPEED && agreed() != null) stop(agreed());
      },
      onLeave: () => check(),
      onTap(p, o) {
        if (o.id !== cross.stepId) return;
        const piece = cross.pieces[o.i];
        if (!piece || piece.sunk) return;
        if (cross.picks[p.id] === o.i) delete cross.picks[p.id]; else cross.picks[p.id] = o.i; // tap again to undo
        g.fx(p, 'tick');
        check();
        g.push();
      },
    }).finally(() => { cross.agreeing = false; });
  }

  try {
    let item = startItem();
    newStep(item);
    while (item && alive() && g.clock() < end) {
      g.push();
      const choice = await agreement();
      if (!alive()) return null;
      if (choice === 'time') break;

      // The agreed piece is reeled in to the gap in the bridge.
      const piece = cross.pieces[choice];
      cross.landing = { i: choice, label: piece.label };
      g.tv({ s: 'step' });
      g.push();
      await hold(LAND_MS);
      if (!alive()) return null;
      cross.landing = null;

      if (piece.label === item.tokens[cross.step]) {
        cross.item.filled.push(piece.label);
        cross.step++;
        if (cross.chances < CHANCES) cross.chances++; // a right piece steadies the bridge again
        event('right', { label: piece.label });
        g.players().forEach(p => g.fx(p, 'correct'));
        if (cross.step < item.tokens.length) { newStep(item); continue; }

        // Island reached: a checkpoint.
        reached++;
        cross.reached = reached;
        cross.chances = CHANCES;
        cross.pieces = [];
        cross.picks = {};
        const last = reached >= islands;
        if (last) { crossed = true; cross.crossed = true; }
        event(last ? 'shore' : 'island', { answer: item.show });
        cross.celebrate = last ? 'shore' : 'island'; // the team walks to the far bank and dances
        g.tv({ s: last ? 'fanfare' : 'yay', say: item.spoken, lang: item.lang, delay: 300 });
        g.push();
        await hold(last ? 3400 : 2600);
        if (last) break;
        cross.celebrate = null;
        item = startItem();
        if (item) newStep(item);
      } else {
        // Wrong: the piece crashes into the bridge and sinks; the others stay to choose from.
        piece.sunk = true;
        cross.picks = {};
        cross.chances--;
        g.players().forEach(p => g.fx(p, 'lose'));
        if (cross.chances > 0) {
          event('wrong', { label: piece.label, left: cross.chances });
          g.tv({ s: 'boo' });
          continue;
        }
        // Out of chances: the bridge breaks, back to the last island with a new item.
        cross.falls++;
        cross.chances = CHANCES;
        cross.pieces = [];
        event('fall', { answer: item.show });
        g.tv({ s: 'aww', say: item.spoken, lang: item.lang, delay: 400 });
        g.push();
        await hold(3000);
        item = startItem();
        if (item) newStep(item);
      }
    }
  } finally {
    clearInterval(tick);
    r.tap = null;
    r.onLeave = null;
  }
  if (!alive()) return null;
  if (!crossed) { event('time'); g.tv({ s: 'whistle' }); g.push(); await g.sleep(1500); }
  const prize = Math.min(MAX_PRIZE, reached * perIsland + (crossed ? bonus : 0));
  return { team: { done: reached, crossed, prize } };
};

// Splits a word into letter pieces. Dutch "ij" is one piece, as it's often treated as one letter.
module.exports.letters = word => {
  const out = [];
  const w = word.toLowerCase();
  for (let i = 0; i < w.length; i++) {
    if (w[i] === 'i' && w[i + 1] === 'j') { out.push('ij'); i++; } else out.push(w[i]);
  }
  return out;
};

// ----- For the automated test (scripts/bots.js); the tile floor and the sentence bridge share it -----
module.exports.test = {
  // Pick a piece (usually the right one), then "talk": if the others disagree, now and then switch to
  // what most of them picked. Agreeing on a wrong piece tests damage and falls.
  play(st, me, tap) {
    const c = st.phase === 'tiles' && st.mini.cross;
    if (!c || c.landing || !c.pieces.length) return;
    const open = c.pieces.filter(x => !x.sunk);
    const mineNow = c.picks[me.pid];
    // Remember what was sent: tapping the same piece twice before the state comes back would undo it.
    const round = c.stepId + c.pieces.filter(x => x.sunk).length; // picks reset when a piece sinks
    const pickIt = i => { const k = round + ':' + i; if (c.picks[me.pid] !== i && me.sentPick !== k) { me.sentPick = k; tap({ id: c.stepId, i }); } };
    if (mineNow == null && !(me.sentPick || '').startsWith(round + ':')) {
      const right = open.find(x => x.label === c.next);
      return pickIt(right && Math.random() < 0.8 ? right.i : open[Math.floor(Math.random() * open.length)].i);
    }
    const others = Object.entries(c.picks).filter(([id]) => id !== me.pid).map(([, i]) => i);
    if (others.length && others.some(i => i !== mineNow) && Math.random() < 0.3) {
      const n = {}; others.forEach(i => { n[i] = (n[i] || 0) + 1; });
      pickIt(+Object.keys(n).sort((x, y) => n[y] - n[x])[0]);
    }
  },
  check(s, seen, fail, log) {
    const c = s.phase === 'tiles' && s.mini.cross;
    if (c) {
      if (c.chances < 1 || c.chances > c.maxChances) fail('chances out of range: ' + c.chances);
      if (c.item && c.item.filled.length > c.item.slots) fail('more steps filled than the item has');
      if (c.pieces.length && !c.pieces.some(x => x.label === c.next && !x.sunk)) fail('no piece at this step is the right one');
      if (c.pieces.length && new Set(c.pieces.map(x => x.label)).size !== c.pieces.length) fail('two pieces with the same label: ' + c.pieces.map(x => x.label).join(', '));
    }
    const tr = s.phase === 'miniend' && s.mini.cross && s.mini.teamResult;
    if (tr && seen.logged !== s.round) {
      seen.logged = s.round;
      log(`team game ${s.mini.type}: ${tr.done} islands, ${tr.crossed ? 'crossed' : 'not crossed'}, ${s.mini.cross.falls} falls, +${tr.prize} coins each`);
    }
  },
};
