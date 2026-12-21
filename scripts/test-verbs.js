'use strict';
// Checks the verb list for Vervoeg! (minigames/verbs.nl.js): the explanations the game gives must
// match the forms it marks as right, or it would teach something wrong.
//   node scripts/test-verbs.js

const { VERBS } = require('../minigames/verbs.nl');
const { options, stemWhy } = require('../minigames/conj');

let failed = 0;
const check = (ok, msg) => { if (!ok) { failed++; console.log('  ✗ ' + msg); } };
const M = (k, p) => ({ k, p });
const shuffle = a => a;

const seen = new Set();
for (const v of VERBS) {
  check(!seen.has(v.inf), v.inf + ' is in the list twice');
  seen.add(v.inf);
  check(v.forms.length === 6 && v.forms.every(f => /^[a-z]+$/.test(f)), v.inf + ': six forms, letters only');
  check(v.forms.slice(3).every(f => f === v.inf), v.inf + ': wij, jullie and zij use the whole verb');
  if (v.irregular) { check(!v.note || stemWhy(v, M).length === 1, v.inf + ': its note is missing'); continue; }
  const why = v.why || [];
  // ik = the stem; jij/hij = stem + t, or just the stem when it already ends in t.
  check(v.forms[0] === v.stem, v.inf + ': ik should be the stem');
  const short = why.includes('short');
  const t = v.endsT ? v.stem : short ? v.inf.slice(0, -1) + 't' : v.stem + 't'; // gaan: gaa + t = gaat
  check(v.forms[1] === t && v.forms[2] === t, `${v.inf}: jij/hij should be ${t}`);
  check(!v.endsT || v.stem.endsWith('t'), v.inf + ': marked endsT, but the stem does not end in t');
  check(!!v.endsT === v.stem.endsWith('t'), v.inf + ': the stem ends in t, so it should be marked endsT');
  check(!!v.dt === v.stem.endsWith('d'), v.inf + ': a stem ending in d should be marked dt (and only then)');
  // The stem, built the way the explanation says (a short verb's is simply given: ga, doe, sta).
  if (short) continue;
  let s = v.inf.slice(0, -2);
  if (why.includes('single')) { check(s.at(-1) === s.at(-2), v.inf + ': "single" but no double letter at the end of ' + s); s = s.slice(0, -1); }
  if (why.includes('vf')) { check(s.endsWith('v'), v.inf + ': "vf" but ' + s + ' does not end in v'); s = s.slice(0, -1) + 'f'; }
  if (why.includes('zs')) { check(s.endsWith('z'), v.inf + ': "zs" but ' + s + ' does not end in z'); s = s.slice(0, -1) + 's'; }
  if (why.includes('double')) s = s.replace(/([aeou])([^aeiou]+)$/, '$1$1$2');
  check(s === v.stem, `${v.inf}: the explanation builds the stem "${s}", but the stem is "${v.stem}"`);
  check(stemWhy(v, M).length > 0, v.inf + ': no explanation for the stem');
}
// Every question: the right form is among the options, once, and no option repeats.
for (const v of VERBS) for (let i = 0; i < 6; i++) for (const n of [3, 4]) {
  const o = options(v, i, n, shuffle);
  check(o.filter(x => x === v.forms[i]).length === 1, `${v.inf} (${i}): the right form should be an option once`);
  check(new Set(o).size === o.length && o.length >= 3 && o.length <= n, `${v.inf} (${i}): 3 to ${n} different options, got ${o.join(', ')}`);
}

if (failed) { console.log(`Verb checks: ${failed} problem(s).`); process.exit(1); }
console.log(`Verb checks passed (${VERBS.length} verbs).`);
