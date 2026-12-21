'use strict';
// Verstoppertje (hide and seek): one player against the rest. The TV shows a scene with a few things
// (het bed, de boom, de doos…). The hider secretly picks a spot on their phone, like "onder het bed" or
// "achter de boom". The seekers then have four tries, taking turns to pick a spot; after each miss the
// TV gives a hint in Dutch: the right thing but the wrong place word ("goed voorwerp"), the right place
// word but the wrong thing ("goed woordje"), or neither ("koud").
//
// It practises the little place words: onder, op, in, achter, naast, voor. Phones at levels 1 and 2 also
// show what each phrase means; from level 3 it's Dutch only. Seekers score more the sooner they find the
// hider; the hider scores for every miss. Everyone hides once (up to three rounds). Works from 2 players.

const TRIES = 4;
const HIDE_SECONDS = 25, SEEK_SECONDS = 25;
const ROUNDS = 3;

// Place words, and the things in a scene with the place words that make sense for each.
// The scenery is Dutch only for now (articles and phrases), so the game is skipped for other learning languages.
const PREPS = {
  onder: { en: 'under' }, op: { en: 'on' }, in: { en: 'in' }, achter: { en: 'behind' }, naast: { en: 'next to' }, voor: { en: 'in front of' },
};
// Each thing belongs to a scene (in: a room, out: a garden), so a round's four things go together.
const THINGS = [
  { id: 'bed', nl: 'het bed', en: 'the bed', img: '🛏️', preps: ['onder', 'op', 'naast'], scenes: ['in'] },
  { id: 'couch', nl: 'de bank', en: 'the couch', img: '🛋️', preps: ['achter', 'op', 'onder'], scenes: ['in'] },
  { id: 'chair', nl: 'de stoel', en: 'the chair', img: '🪑', preps: ['op', 'onder', 'naast'], scenes: ['in'] },
  { id: 'door', nl: 'de deur', en: 'the door', img: '🚪', preps: ['achter', 'voor', 'naast'], scenes: ['in'] },
  { id: 'box', nl: 'de doos', en: 'the box', img: '📦', preps: ['in', 'op', 'achter'], scenes: ['in', 'out'] },
  { id: 'bin', nl: 'de vuilnisbak', en: 'the bin', img: '🗑️', preps: ['in', 'achter', 'naast'], scenes: ['in', 'out'] },
  { id: 'tree', nl: 'de boom', en: 'the tree', img: '🌳', preps: ['achter', 'in', 'onder'], scenes: ['out'] },
  { id: 'bike', nl: 'de fiets', en: 'the bike', img: '🚲', preps: ['naast', 'achter', 'voor'], scenes: ['out'] },
  { id: 'car', nl: 'de auto', en: 'the car', img: '🚗', preps: ['in', 'achter', 'naast'], scenes: ['out'] },
  { id: 'tent', nl: 'de tent', en: 'the tent', img: '⛺', preps: ['in', 'achter', 'voor'], scenes: ['out'] },
];

module.exports = {
  id: 'hide',
  msg: 'msg.miniHide',
  roles: { prompt: 'learning', answers: 'learning' },
  music: 'mini',
  minPlayers: 2,
  learning: ['nl'], // the scene's phrases are Dutch; skipped in rooms learning another language

  async run(g) {
    const { r, alive } = g;
    const here = () => g.players().filter(p => p.sock);
    const order = g.shuffle(here().slice());
    const rounds = Math.min(ROUNDS, order.length);
    const hide = r.mini.hide = { hider: null, things: [], spots: [], stage: null, seeker: null, tries: [], found: false, reveal: null, id: null, mine: null };
    r.mini.n = rounds;
    r.phase = 'hide';

    for (let k = 0; k < rounds; k++) {
      if (!alive()) return null;
      const hider = order[k];
      if (!hider || !hider.sock) continue;
      const seekers = here().filter(p => p.id !== hider.id);
      if (!seekers.length) break;
      // A room or a garden, four things in it, and every sensible spot around them.
      const scene = g.pick(['in', 'out']);
      const things = g.shuffle(THINGS.filter(t => t.scenes.includes(scene))).slice(0, 4).map((t, i) => ({ ...t, x: 14 + i * 24 }));
      const spots = things.flatMap(t => t.preps.map(pr => ({ prep: pr, thing: t.id, nl: pr + ' ' + t.nl, en: PREPS[pr].en + ' ' + t.en })));
      spots.forEach((s, i) => { s.i = i; });
      Object.assign(hide, { scene, hider: hider.id, seekers: seekers.map(p => p.id), things, spots, stage: 'hiding', seeker: null, tries: [], found: false, reveal: null, id: g.id(4), mine: null });
      r.mini.i = k + 1;
      r.msg = g.M('msg.hideHiding', { name: hider.name });
      g.fx(hider, 'yourturn', 'fx.hideYou');
      g.push();

      // The hider picks a spot (or gets a random one).
      let spot = await g.taps({
        until: g.clock() + g.seconds(HIDE_SECONDS),
        tickFrom: 0,
        onTick: stop => { if (!hider.sock) stop(null); },
        onTap: (p, o, stop) => { if (p.id === hider.id && o.id === hide.id && spots[o.spot]) stop(o.spot); },
      });
      if (!alive()) return null;
      if (spot == null) spot = g.pick(spots).i;
      // Only the hider's phone shows where they are.
      hide.mine = { for: hider.id, spot };
      if (process.env.DP_TEST) hide.answer = spot; // only for the automated test
      g.tv({ s: 'step' });

      // The seekers take turns, up to four tries.
      const target = spots[spot];
      for (let tr = 0; tr < TRIES && !hide.found; tr++) {
        if (!alive()) return null;
        const left = here().filter(p => p.id !== hider.id);
        if (!left.length) break;
        const seeker = left[tr % left.length];
        Object.assign(hide, { stage: 'seeking', seeker: seeker.id, id: g.id(4) });
        r.msg = g.M('msg.hideSeek', { name: seeker.name, n: TRIES - tr });
        g.fx(seeker, 'yourturn', 'fx.hideSeek');
        g.push();
        const pick = await g.taps({
          until: g.clock() + g.seconds(SEEK_SECONDS),
          onTick: stop => { if (!seeker.sock) stop(null); },
          onTap: (p, o, stop) => {
            if (p.id !== seeker.id || o.id !== hide.id || !spots[o.spot]) return;
            if (hide.tries.some(t => t.spot === o.spot)) return; // already tried there
            stop(o.spot);
          },
        });
        if (!alive()) return null;
        if (pick == null) { hide.tries.push({ by: seeker.id, spot: null, hint: 'none' }); g.push(); continue; }
        const s = spots[pick];
        const hint = pick === spot ? 'found' : s.thing === target.thing ? 'thing' : s.prep === target.prep ? 'prep' : 'cold';
        hide.tries.push({ by: seeker.id, spot: pick, hint });
        if (hint === 'found') {
          hide.found = true;
          g.tv({ s: 'fanfare' });
          // The sooner, the more: 4 points on the first try, down to 1 on the fourth.
          for (const p of seekers) r.mini.scores[p.id] = (r.mini.scores[p.id] || 0) + (TRIES - tr);
        } else {
          // Every miss is a point for the hider. The TV says the hint in Dutch.
          r.mini.scores[hider.id] = (r.mini.scores[hider.id] || 0) + 1;
          g.tv({ s: hint === 'cold' ? 'boo' : 'coin', say: ({ thing: 'Warm! Goed voorwerp.', prep: 'Warm! Goed woordje.', cold: 'Koud!' })[hint], lang: 'nl', delay: 200 });
        }
        hide.stage = 'hint';
        g.push();
        await g.sleep(2200);
      }
      if (!alive()) return null;
      // Not found at all: a bonus for the hider.
      if (!hide.found) r.mini.scores[hider.id] = (r.mini.scores[hider.id] || 0) + 2;
      Object.assign(hide, { stage: 'reveal', reveal: { spot }, seeker: null });
      r.msg = g.M(hide.found ? 'msg.hideFound' : 'msg.hideSafe', { name: hider.name, where: target.nl });
      g.tv({ say: hider.name + ' zit ' + target.nl + '!', lang: 'nl', delay: 300 });
      g.push();
      await g.sleep(3800);
    }
    return { scores: r.mini.scores };
  },
};

module.exports.THINGS = THINGS;

// ----- For the automated test (scripts/bots.js) -----
module.exports.test = {
  // The hider picks any spot; a seeker picks an untried spot, guided by the hints (keep the right thing
  // or the right place word), and now and then finds it straight away.
  play(st, me, tap) {
    const hd = st.phase === 'hide' && st.mini.hide;
    if (!hd || !hd.id || me.hideSent === hd.id) return;
    if (!(hd.stage === 'hiding' && hd.hider === me.pid || hd.stage === 'seeking' && hd.seeker === me.pid)) return;
    me.hideSent = hd.id;
    const tried = new Set(hd.tries.map(t => t.spot));
    const untried = hd.spots.filter(sp => !tried.has(sp.i));
    let pool = untried;
    for (const t of hd.tries) {
      const sp = hd.spots[t.spot];
      if (!sp) continue;
      if (t.hint === 'thing') pool = pool.filter(x => x.thing === sp.thing && x.prep !== sp.prep);
      if (t.hint === 'prep') pool = pool.filter(x => x.prep === sp.prep && x.thing !== sp.thing);
      if (t.hint === 'cold') pool = pool.filter(x => x.prep !== sp.prep && x.thing !== sp.thing);
    }
    if (!pool.length) pool = untried;
    let pick = pool[Math.floor(Math.random() * pool.length)];
    if (hd.stage === 'seeking' && hd.answer != null && Math.random() < 0.3) pick = hd.spots[hd.answer];
    setTimeout(() => tap({ id: hd.id, spot: pick.i }), 300 + Math.random() * 500);
  },
  check(s, seen, fail) {
    const h = s.phase === 'hide' && s.mini.hide;
    if (!h || !h.hider) return;
    if (h.things.length !== 4) fail('the scene should have 4 things');
    if (h.seeker === h.hider) fail('the hider was asked to seek');
    if (h.tries.length > 4) fail('more than 4 tries');
    const spots = h.tries.filter(t => t.spot != null).map(t => t.spot);
    if (new Set(spots).size !== spots.length) fail('a spot was tried twice');
    if (h.stage === 'reveal' && h.found) seen.found = true;
  },
  done(seen, fail, log) { if (!seen.found) log('Verstoppertje: nobody was found this time (possible, not a failure)'); },
};
