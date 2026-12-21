'use strict';
// Questions for one player at their level, grading (levels go up and down), and learning progress.

const Progress = require('./progress');
const { languageCounts } = require('./data');
const { pick, shuffle, id } = require('./util');
const { LEVELS, UP_AFTER, DOWN_AFTER, DIRS } = require('./rules');
const { loadWords, profile, saveProfiles, saveLevel, today, newSession } = require('./players');
const { send, clock, wait, fx } = require('./rooms');

// The language a player's answers are in: their own, else the room's common language, else any other
// language enough of these words have (never the language being learned).
function ownLanguage(r, p, learn, pool, need) {
  const counts = languageCounts(pool.filter(w => w[learn]));
  const order = [p.speaks, r.common, 'en', ...Object.keys(counts)];
  return order.find(c => c && c !== learn && (counts[c] || 0) >= need) || null;
}

// Builds a question for one player at their level. dir: 'meaning' (prompt in the learning language,
// answers in the player's own) or 'say' (the other way round). word/learn can be fixed for shared prompts.
function makeQuestion(r, p, { word, dir, ctx, learn } = {}) {
  const L = LEVELS[p.level];
  learn = learn || p.learning;
  const setting = DIRS.includes(r.settings.dir) ? r.settings.dir : 'mixed';
  dir = dir || (setting === 'mixed' ? pick(['meaning', 'say']) : setting);
  // Which word: spaced repetition from this player's progress (see lib/progress.js).
  const stats = Progress.bank(profile(p.name), learn);
  let pool = Progress.levelPool(r.words.filter(w => w[learn]), stats, L.pools);
  if (pool.length < L.opts) pool = r.words.filter(w => w[learn]);
  const own = ownLanguage(r, p, learn, pool, L.opts) || ownLanguage(r, p, learn, r.words, L.opts);
  pool = pool.filter(w => w[own]);
  let w = word && word[own] ? word : null;
  if (!w) w = Progress.choose(pool, stats, { recent: p.recent });
  p.recent.push(w.id);
  if (p.recent.length > 20) p.recent.shift();
  const from = dir === 'meaning' ? learn : own;
  const to = dir === 'meaning' ? own : learn;
  const answer = w[to];
  const near = r.words.filter(x => Math.abs(x.lvl - w.lvl) <= 1 && x[to]);
  const wrong = [...new Set(shuffle(pool).concat(shuffle(near)).map(x => x[to]))]
    .filter(v => v.toLowerCase() !== answer.toLowerCase()).slice(0, L.opts - 1);
  return {
    // from/to: the language of the prompt and of the answers; learning: the language being practised.
    // word: the word in the learning language (what gets spoken).
    wid: w.id, word: w[learn], prompt: w[from], answer, from, to, learning: learn, ctx,
    options: shuffle([answer, ...wrong]), time: Math.round(L.time * (1 + (p.more || 0) / 100)), text: L.text,
  };
}

function sendQuestion(r, p) {
  const q = p.q;
  if (!q || !p.sock) return;
  send(p.sock, 'q', {
    id: q.id, prompt: q.prompt, options: q.options, from: q.from, to: q.to, learning: q.learning, ctx: q.ctx,
    word: q.from === q.learning ? q.word : '', // only when it doesn't give the answer away
    text: q.ctx !== 'listen' || q.text, total: q.time * 1000, ms: Math.max(300, q.time * 1000 - (clock(r) - q.sent)),
  });
}

function grade(r, p, correct) {
  const prof = profile(p.name);
  prof.answered++;
  if (correct) {
    prof.correct++;
    p.up = (p.up || 0) + 1; p.down = 0;
    if (p.up >= UP_AFTER && p.level < 5) { p.level++; p.up = 0; fx(p, 'levelup', 'fx.levelUp', { n: p.level }); }
  } else {
    p.down = (p.down || 0) + 1; p.up = 0;
    if (p.down >= DOWN_AFTER && p.level > 1) { p.level--; p.down = 0; fx(p, 'soft', 'fx.levelDown', { n: p.level }); }
  }
  saveLevel(p);
}

// Remembers how a player did on a word, for spaced repetition and the progress screen.
function learnt(r, p, q, correct, ms) {
  const w = r.words.find(x => x.id === q.wid);
  if (!w) return;
  const prof = profile(p.name);
  Progress.markDay(prof, today());
  const { learned } = Progress.record(Progress.bank(prof, q.learning), w, correct, ms);
  const ses = p.session || (p.session = newSession());
  ses.asked++;
  if (correct) ses.right++;
  else if (!ses.missed.includes(w.id)) ses.missed.push(w.id);
  if (learned) { ses.learned.push(w.id); fx(p, 'yay', 'fx.learned', { word: w[q.learning] }); }
  saveProfiles();
}

// Ask one player a question and wait for the answer.
async function ask(r, p, q) {
  q.id = id(4); q.sent = clock(r);
  p.q = q; p.answered = false;
  sendQuestion(r, p);
  const gen = r.gen;
  const v = await wait(r, 'a:' + p.id, q.time * 1000 + 800);
  p.q = null;
  // The game ended while the question was open: it doesn't count, and there's no result to show.
  if (r.gen !== gen) return { correct: false, ms: Infinity };
  const correct = !!(v && v.correct);
  // A question cut short by the end of a minigame, or asked while the phone was away, doesn't count against the level.
  if (v || (!q.capped && p.sock)) { grade(r, p, correct); learnt(r, p, q, correct, v ? v.ms : Infinity); }
  if (p.sock) send(p.sock, 'res', { id: q.id, correct, answer: q.answer, word: q.word, from: q.from, learning: q.learning, timeout: !v });
  return { correct, ms: v ? v.ms : Infinity };
}

// ----- "Practise my tricky words": a short solo round on one phone, any time it isn't answering a
// game question. It counts for learning progress (like any answer) but not for coins or levels.
// The round lives on the player (p.practice); the phone asks for each question and sends each answer.
const PRACTICE = 8;
function practiceNext(r, p, start) {
  const words = r.words && r.words.length ? r.words : loadWords();
  const rr = r.words === words ? r : { ...r, words }; // in the lobby, before a game has loaded the words
  if (start || !p.practice) {
    const list = Progress.practiceList(words.filter(w => w[p.learning]), Progress.bank(profile(p.name), p.learning), PRACTICE);
    if (!list.length) { p.practice = null; return { none: true }; }
    p.practice = { ids: list.map(w => w.id), i: 0, right: 0, learned: [], q: null };
  }
  const pr = p.practice;
  if (pr.i >= pr.ids.length) {
    const done = { done: true, right: pr.right, total: pr.ids.length, learned: pr.learned };
    p.practice = null;
    return done;
  }
  const word = words.find(w => w.id === pr.ids[pr.i]);
  const q = makeQuestion(rr, p, { word, learn: p.learning, ctx: 'practice' });
  q.id = id(4); q.at = Date.now();
  pr.q = q;
  return { q: { id: q.id, prompt: q.prompt, options: q.options, from: q.from, to: q.to, learning: q.learning, word: q.from === q.learning ? q.word : '', n: pr.i + 1, total: pr.ids.length } };
}
function practiceAnswer(r, p, o) {
  const pr = p.practice;
  const q = pr && pr.q;
  if (!q || !o || o.id !== q.id || !q.options[o.i]) return { err: true };
  pr.q = null; pr.i++;
  const correct = q.options[o.i] === q.answer;
  if (correct) pr.right++;
  const words = r.words && r.words.length ? r.words : loadWords();
  const learnedBefore = (p.session && p.session.learned.length) || 0;
  learnt({ ...r, words }, p, q, correct, Date.now() - q.at);
  if (p.session && p.session.learned.length > learnedBefore) pr.learned.push(q.word);
  return { correct, answer: q.answer, word: q.word, from: q.from, learning: q.learning };
}

module.exports = { makeQuestion, sendQuestion, ask, learnt, practiceNext, practiceAnswer };
