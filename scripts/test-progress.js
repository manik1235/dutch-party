'use strict';
// Checks the spaced repetition in lib/progress.js with a simulated learner and a fake clock.
//   node scripts/test-progress.js
const P = require('../lib/progress');
const { normalizeWords } = require('../lib/data');
const words = normalizeWords(require('../words.default.json')).words;

let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('  PROBLEM: ' + what); } };

// A seeded random, so a failure can be reproduced.
let seed = 7;
const rand = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 2 ** 32; };

// 1. Boxes: right moves up, wrong goes back to box 1 and is due again in minutes.
{
  const stats = {}, w = words[0];
  let now = 0;
  for (let i = 0; i < 4; i++) { P.record(stats, w, true, 2000, now); now = stats[w.id].due; }
  check(stats[w.id].box === 4 && P.isKnown(stats[w.id], w), 'four right answers, each when due, should reach box 4');
  const early = {};
  for (let i = 0; i < 4; i++) P.record(early, w, true, 2000, i * 60e3);
  check(early[w.id].box === 1, 'right answers before the word is due again should not move it up');
  P.record(stats, w, false, 0, now);
  check(stats[w.id].box === 1 && stats[w.id].due - now <= 3 * 60e3, 'a wrong answer should go back to box 1, due within minutes');
  const core = { id: 'x', core: true };
  const s2 = {};
  for (let i = 0, t = 0; i < 3; i++) { P.record(s2, core, true, 0, t); t = s2.x.due; }
  check(!P.isKnown(s2.x, core), 'a core word needs more than 3 right answers to count as known');
}

// 2. A simulated game: a learner answers 60 questions at level 2, one every 15 seconds.
{
  const stats = {}, recent = [], asked = [], knows = new Set(words.filter(w => w.lvl === 1).slice(0, 10).map(w => w.id));
  const pool = P.levelPool(words, stats, [1, 2]);
  let now = Date.parse('2026-01-01T19:00:00Z');
  const missedAt = {};
  for (let i = 0; i < 60; i++) {
    const w = P.choose(pool, stats, { recent, now, rand });
    asked.push(w.id); recent.push(w.id);
    const right = knows.has(w.id) ? rand() < 0.95 : rand() < 0.4;
    if (right) knows.add(w.id); // once you get it, you tend to remember
    if (!right) missedAt[w.id] = missedAt[w.id] || i;
    P.record(stats, w, right, 3000, now);
    now += 15e3;
    const shaky = Object.values(stats).filter(s => s.miss).length;
    check(shaky <= P.BUSY + 1, `question ${i + 1}: ${shaky} missed words waiting, new words should pause at ${P.BUSY}`);
  }
  // Every missed word comes back later in the same game.
  const missed = Object.keys(missedAt).filter(id => missedAt[id] < 45);
  const back = missed.filter(id => asked.slice(missedAt[id] + 1).includes(id));
  check(missed.length > 0 && back.length === missed.length, `missed words should come back in the same game (${back.length} of ${missed.length})`);
  // No word twice within 5 questions.
  for (let i = 1; i < asked.length; i++) check(!asked.slice(Math.max(0, i - 5), i).includes(asked[i]), `question ${i + 1} repeats a word from just before`);
  // Core words get priority among new words.
  const firstNew = [...new Set(asked)].slice(0, 12);
  const coreShare = firstNew.filter(id => words.find(w => w.id === id).core).length / firstNew.length;
  check(coreShare >= 0.4, `core words should come first among new words (${Math.round(coreShare * 100)}%)`);
  const different = new Set(asked).size;
  check(different >= 18 && different <= 40, `a game should mix practice and new words: ${different} different words in 60 questions`);
  console.log(`  simulated game: ${new Set(asked).size} different words in 60 questions, ${missed.length} missed and all asked again`);

  // 3. Next day: words known yesterday aren't due yet, missed ones are.
  now += 20 * 3600e3;
  const due = Object.entries(stats).filter(([, s]) => s.due <= now);
  check(due.every(([, s]) => s.box <= 2), 'only words in the first boxes should be due the next day');
}

// 4. Core words from easier levels stay in the pool for higher levels until known.
{
  const stats = {};
  const pool = P.levelPool(words, stats, [3, 4]);
  check(pool.some(w => w.id === 'be'), 'an unknown core word (zijn) should be asked at higher levels');
  check(!pool.some(w => w.id === 'dog'), 'an ordinary level-1 word should not be asked at level 3-4');
  stats.be = { r: 5, w: 0, box: 5, last: 0, due: 0 };
  check(!P.levelPool(words, stats, [3, 4]).some(w => w.id === 'be'), 'a known core word should leave the higher-level pool');
}

// 5. Summary and streak.
{
  const stats = { dog: { r: 3, w: 0, box: 3, last: 1, due: 0 }, cat: { r: 1, w: 3, box: 1, last: 2, due: 0 } };
  const s = P.summary(words, stats, 'nl', 'en');
  check(s.known === 1 && s.learning === 1 && s.tricky[0].word === 'kat' && s.tricky[0].meaning === 'cat', 'summary counts and tricky words');
  const prof = {};
  P.markDay(prof, '2026-12-19'); P.markDay(prof, '2026-12-20'); P.markDay(prof, '2026-12-20');
  check(prof.streak.days === 2 && P.currentStreak(prof, '2026-12-21') === 2 && P.currentStreak(prof, '2026-12-23') === 0, 'streak of days in a row');
  P.markDay(prof, '2026-12-25');
  check(prof.streak.days === 1 && prof.streak.best === 2, 'a missed day restarts the streak');
}

// 6. Shared words (minigames) favour what the group is learning; practice rounds pick tricky words.
{
  const now = 1e12;
  const pool = words.slice(0, 6);
  const [a, b, ...rest] = pool;
  // Two players: both know `a` well (not due); `b` was missed by one of them and is due again.
  const known = { r: 6, w: 0, box: 5, last: now - 1e6, due: now + 1e9 };
  const p1 = { [a.id]: { ...known }, [b.id]: { r: 1, w: 2, box: 1, last: now - 1e6, due: now - 1, miss: true } };
  const p2 = { [a.id]: { ...known } };
  for (const w of rest) { p1[w.id] = { ...known }; p2[w.id] = { ...known }; }
  const n = { [a.id]: 0, [b.id]: 0 };
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) { const w = P.chooseShared(pool, [p1, p2], { now, rand }); if (w.id in n) n[w.id]++; }
  check(n[b.id] > n[a.id] * 5, `a missed, due word should come up much more than a known one (${n[b.id]} vs ${n[a.id]})`);
  const list = P.practiceList(pool, p1, 8, now);
  check(list.length === 1 && list[0].id === b.id, 'the practice round is the missed word, not the known ones');
}

if (failed) { console.log(`Progress checks: ${failed} problem(s).`); process.exit(1); }
console.log('Progress checks passed.');
