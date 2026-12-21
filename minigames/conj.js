'use strict';
// Vervoeg! (conjugate): one Dutch verb at a time, in the present tense. The TV shows the verb and an empty
// table (ik, jij, hij, wij, jullie, zij); each player gets a pronoun on their phone ("jij ___ (lopen)")
// and picks the right form. Right after answering, the phone says whether it was right and why: the
// rule for that pronoun, and how the stem is spelled. When everyone has answered, the TV fills in the
// whole table with the rule beside each row and reads it out, and waits until everyone has tapped Ready
// (they read at their own pace), or the TV skips on, or a minute has passed.
//
// The forms come from a hand-checked list (verbs.nl.js); the rules only explain them, so an odd verb
// can't be conjugated wrongly by a rule. The verbs get harder with the group's level: regular verbs,
// then spelling changes in the stem (loop, zit, leef, lees), then dt, short and irregular verbs.
// Points: 2 for a right form, and 1 more for the first right one.

const { VERBS, PRONOUNS } = require('./verbs.nl');

const ROUNDS = 4;
const SECONDS = 20;
const RIGHT = 2, FIRST = 1;
const READ_SECONDS = 60; // the longest the table waits for everyone's Ready

// The stem, step by step, as messages for the screens: "lopen without -en is lop; the long o is
// written double, so it still sounds long: loop".
function stemWhy(v, M) {
  if (v.irregular) return v.note ? [M('conj.note.' + v.inf)] : [];
  const why = v.why || [];
  if (why.includes('short')) return [M('conj.stem.short', { inf: v.inf, stem: v.stem })];
  if (!why.length) return [M('conj.stem', { inf: v.inf, stem: v.stem })];
  let s = v.inf.slice(0, -2);
  const out = [M('conj.stem.base', { inf: v.inf, naive: s })];
  if (why.includes('single')) { s = s.slice(0, -1); out.push(M('conj.stem.single', { stem: s })); }
  if (why.includes('vf')) { s = s.slice(0, -1) + 'f'; out.push(M('conj.stem.vf', { stem: s })); }
  if (why.includes('zs')) { s = s.slice(0, -1) + 's'; out.push(M('conj.stem.zs', { stem: s })); }
  if (why.includes('double')) {
    const vowel = (v.stem.match(/(aa|ee|oo|uu)/) || ['', '?'])[0][0];
    out.push(M('conj.stem.double', { vowel, stem: v.stem }));
  }
  return out;
}

// The rule for one row of the table: a short label for the TV, and the full sentence for the phone.
function rowRule(v, i, M) {
  const pron = PRONOUNS[i], form = v.forms[i];
  if (v.irregular) return { col: 'conj.col.irregular', why: M('conj.why.irregular', { inf: v.inf }) };
  if (i === 0) return { col: 'conj.col.stem', why: M('conj.why.ik', { stem: v.stem }) };
  if (i <= 2) {
    if ((v.why || []).includes('short')) return { col: 'conj.col.t', why: M('conj.why.short', { pron, inf: v.inf, form }) };
    if (v.endsT) return { col: 'conj.col.endsT', why: M('conj.why.endsT', { pron, stem: v.stem }) };
    if (v.dt) return { col: 'conj.col.dt', why: M('conj.why.dt', { pron, stem: v.stem, form }) };
    return { col: 'conj.col.t', why: M('conj.why.t', { pron, stem: v.stem, form }) };
  }
  return { col: 'conj.col.plural', why: M('conj.why.plural', { pron, inf: v.inf }) };
}

// Wrong options that test the rule: for ik the stem + t, for jij/hij the bare stem (or a t too many),
// for the plural a singular form; plus the stem without its spelling change (lopt, zitt), and the -n
// that spoken Dutch drops (werke). At most n options; at least 3 for every verb in the list.
function options(v, i, n, shuffle) {
  const answer = v.forms[i];
  const naive = v.inf.slice(0, -2);
  const stem = v.stem || v.forms[0];
  // An irregular verb: its own other forms (made-up ones could be real words: zij, zit).
  const traps = v.irregular ? v.forms.concat(v.traps || [])
    : i === 0 ? [stem + 't', v.inf, v.inf.slice(0, -1), naive]
    : i <= 2 ? [stem, stem + 't', naive + 't', v.inf, v.dt ? stem.slice(0, -1) + 't' : '']
    : [v.forms[1], stem, v.inf.slice(0, -1)];
  const pool = [...new Set(traps.concat(shuffle(v.forms.slice())))].filter(x => x && x !== answer && !/(.)\1\1/.test(x));
  return shuffle([answer, ...pool.slice(0, n - 1)]);
}

module.exports = {
  id: 'conj',
  msg: 'msg.miniConj',
  roles: { prompt: 'learning', answers: 'learning' },
  music: 'mini',
  learning: ['nl'], // the verbs are Dutch; skipped in rooms learning another language

  async run(g) {
    const { r, alive, M } = g;
    const here = () => g.players().filter(p => p.sock);
    const avg = here().reduce((a, p) => a + p.level, 0) / Math.max(1, here().length);
    const top = avg <= 1.5 ? 1 : avg <= 2.5 ? 2 : 3;
    const used = new Set();
    const order = g.shuffle(here().map(p => p.id));
    const conj = r.mini.conj = { id: null, verb: null, rows: [], q: {}, answers: {}, reveal: false, first: null, ready: {} };
    r.mini.n = ROUNDS;
    r.phase = 'conj';

    for (let k = 0; k < ROUNDS; k++) {
      if (!alive()) return null;
      // A verb at the group's level: half the time from the top level, else from any level up to it.
      const fit = VERBS.filter(v => v.lvl <= top && !used.has(v.inf));
      const hard = fit.filter(v => v.lvl === top);
      const v = g.pick(hard.length && Math.random() < 0.5 ? hard : fit.length ? fit : VERBS);
      used.add(v.inf);
      // Pronouns spread over the table, and a different one for each player every round.
      const players = order.map(id => g.players().find(p => p.id === id)).filter(p => p && p.sock);
      const step = Math.max(1, Math.floor(PRONOUNS.length / Math.max(1, players.length)));
      const rows = PRONOUNS.map((pron, i) => ({ pron, form: null, who: [], ...rowRule(v, i, M) }));
      const q = {};
      players.forEach((p, n) => {
        const i = (n * step + k) % PRONOUNS.length;
        rows[i].who.push(p.id);
        const opts = options(v, i, p.level <= 2 ? 3 : 4, g.shuffle);
        q[p.id] = { row: i, options: opts };
        if (process.env.DP_TEST) q[p.id].answer = opts.indexOf(v.forms[i]); // only for the automated test
      });
      Object.assign(conj, { id: g.id(4), verb: { inf: v.inf, en: v.en, lvl: v.lvl }, stemWhy: stemWhy(v, M), rows, q, answers: {}, reveal: false, first: null, ready: {} });
      r.mini.i = k + 1;
      r.msg = M('msg.conjVerb', { verb: v.inf });
      g.push();
      g.tv({ say: v.inf, lang: 'nl', delay: 300 });

      await g.taps({
        until: g.clock() + g.seconds(SECONDS),
        onTick(stop) {
          if (here().every(p => !q[p.id] || conj.answers[p.id])) stop();
        },
        onTap(p, o) {
          const mine = q[p.id];
          if (!mine || o.id !== conj.id || conj.answers[p.id] || !mine.options[o.i]) return;
          const i = mine.row, right = mine.options[o.i] === v.forms[i];
          const why = [rows[i].why].concat(i <= 2 || v.irregular ? conj.stemWhy : []);
          conj.answers[p.id] = { pick: mine.options[o.i], right, form: v.forms[i], why };
          if (right) {
            r.mini.scores[p.id] = (r.mini.scores[p.id] || 0) + RIGHT + (conj.first ? 0 : FIRST);
            if (!conj.first) conj.first = p.id;
          }
          g.fx(p, right ? 'correct' : 'wrong');
          g.push();
        },
      });
      if (!alive()) return null;

      // The whole table, with the rules, read out by the TV.
      rows.forEach((row, i) => { row.form = v.forms[i]; });
      conj.reveal = true;
      r.msg = M('msg.conjTable', { verb: v.inf });
      g.push();
      g.tv({ say: PRONOUNS.map((pron, i) => pron + ' ' + v.forms[i]).join(', '), lang: 'nl' });
      // Everyone reads the table at their own pace and taps Ready on their phone.
      await g.taps({
        until: g.clock() + g.seconds(READ_SECONDS),
        countdown: false,
        onTick(stop) {
          r.onSkip = () => stop(); // the TV's Next button
          if (here().every(p => conj.ready[p.id])) stop();
        },
        onTap(p, o) {
          if (o.id !== conj.id || !o.ready || conj.ready[p.id]) return;
          conj.ready[p.id] = true;
          g.push();
        },
      });
      r.onSkip = null;
    }
    return { scores: r.mini.scores };
  },
};

// ----- For the automated test (scripts/bots.js) -----
module.exports.test = {
  // Answer after a moment, right most of the time; tap Ready once the table is shown.
  play(st, me, tap) {
    const c = st.phase === 'conj' && st.mini.conj;
    if (c && c.reveal && !c.ready[me.pid] && me.conjReady !== c.id) {
      me.conjReady = c.id;
      setTimeout(() => tap({ id: c.id, ready: true }), 400 + Math.random() * 800);
      return;
    }
    const mine = c && !c.reveal && c.q[me.pid];
    if (!mine || c.answers[me.pid] || me.conjSent === c.id) return;
    me.conjSent = c.id;
    const i = Math.random() < 0.75 && mine.answer >= 0 ? mine.answer : Math.floor(Math.random() * mine.options.length);
    setTimeout(() => tap({ id: c.id, i }), 300 + Math.random() * 700);
  },
  check(s, seen, fail) {
    const c = s.phase === 'conj' && s.mini.conj;
    if (!c || !c.verb) return;
    if (c.rows.length !== 6) fail('the table should have 6 rows');
    for (const [pid, q] of Object.entries(c.q)) {
      if (new Set(q.options).size !== q.options.length) fail('two options are the same: ' + q.options.join(', '));
      if (q.answer < 0) fail('the right form is not among the options for ' + pid);
    }
    for (const a of Object.values(c.answers)) {
      if (!a.why || !a.why.length) fail('an answer came without an explanation');
      if (a.right) seen.right = true;
    }
    if (c.reveal && c.rows.some(row => !row.form)) fail('the table was revealed with an empty row');
  },
  done(seen, fail) { if (!seen.right) fail('nobody ever got a form right'); },
};

// Exposed for a check of every verb (scripts/test-progress.js runs it).
module.exports.options = options;
module.exports.stemWhy = stemWhy;
