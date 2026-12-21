'use strict';
// Learning progress: how each player does on each word, and which word to ask next.
//
// Saved in the player's profile, per learning language:
//   "progress": { "nl": { "dog": { "r": 4, "w": 1, "box": 3, "last": 1797770497470, "due": 1798029697470, "ms": 2300 } } }
//
// It works like a flashcard box (spaced repetition):
// - Every word is in a box from 1 to 6. A right answer when the word is due moves it up one box, a wrong
//   one sends it back to box 1.
// - Each box has a waiting time before the word is due again: minutes for new or missed words, then
//   days, then weeks. So words you keep missing come back soon, and words you know come back rarely.
// - A word in box 3 or higher counts as known. Core words need box 4, and keep coming back until then
//   whatever the player's level.
// - New words are mixed in slowly: when a player already has many words they're still learning, the
//   game practises those first. Only words you got wrong (and haven't got right since) count for that.

const MIN = 60e3, DAY = 864e5;
const WAIT = [0, 10 * MIN, DAY, 3 * DAY, 8 * DAY, 21 * DAY, 60 * DAY]; // by box
const AGAIN = 2 * MIN;   // a missed word comes back this soon (later in the same game)
const MAX_BOX = 6;
const KNOWN = 3;         // box from which a word counts as known
const CORE_KNOWN = 4;    // core words need a bit more
const BUSY = 6;          // with this many words missed and not yet got right since, no new ones for now
const RECENT = 5;        // don't ask the same word again within this many questions

const isKnown = (s, w) => !!s && s.box >= (w && w.core ? CORE_KNOWN : KNOWN);

// The progress of one player in one language (created when missing).
function bank(profile, lang) {
  if (!profile.progress || typeof profile.progress !== 'object') profile.progress = {};
  return profile.progress[lang] || (profile.progress[lang] = {});
}

// Records one answer. Returns { learned } when the word has just become known.
function record(stats, word, correct, ms, now = Date.now()) {
  const s = stats[word.id] || (stats[word.id] = { r: 0, w: 0, box: 0, last: 0, due: 0 });
  const was = isKnown(s, word);
  if (correct) {
    s.r++;
    // Only a word that was due moves up a box (a little early still counts): getting it right again a
    // few minutes later doesn't show you'll remember it next week.
    if (s.box === 0 || now >= s.due - WAIT[s.box] * 0.25) {
      s.box = Math.min(MAX_BOX, s.box + 1);
      s.due = now + WAIT[s.box];
    }
  } else {
    s.w++;
    s.box = 1;
    s.due = now + AGAIN;
  }
  s.last = now;
  s.miss = !correct; // the last answer was wrong
  if (correct && Number.isFinite(ms)) s.ms = s.ms ? Math.round(s.ms * 0.7 + ms * 0.3) : Math.round(ms);
  return { learned: !was && isKnown(s, word) };
}

const shuffled = (a, rand) => a.map(x => [rand(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);

// Chooses the next word to ask from a pool (words the player's level allows, plus core words they
// don't know yet). recent: ids asked lately in this game, newest last.
function choose(pool, stats, { recent = [], now = Date.now(), rand = Math.random } = {}) {
  if (!pool.length) return null;
  const skip = new Set(recent.slice(-RECENT));
  let cands = pool.filter(w => !skip.has(w.id));
  if (!cands.length) cands = pool.filter(w => w.id !== recent[recent.length - 1]);
  if (!cands.length) cands = pool;

  const due = cands.filter(w => stats[w.id] && stats[w.id].due <= now);
  const fresh = cands.filter(w => !stats[w.id]);
  const shaky = Object.values(stats).filter(s => s.miss).length;

  // 1. Words that are due, the shakiest first (core words before others).
  if (due.length && (!fresh.length || shaky >= BUSY || rand() < 0.65)) {
    const order = shuffled(due, rand).sort((a, b) =>
      stats[a.id].box - stats[b.id].box || (b.core ? 1 : 0) - (a.core ? 1 : 0) || stats[a.id].due - stats[b.id].due);
    return order[Math.floor(rand() * Math.min(3, order.length))];
  }
  // 2. A new word, core words first.
  if (fresh.length && shaky < BUSY) {
    const core = fresh.filter(w => w.core);
    const from = core.length && rand() < 0.7 ? core : fresh;
    return from[Math.floor(rand() * from.length)];
  }
  // 3. Nothing due and no room for new words: the words seen longest ago (or least known).
  const seen = cands.filter(w => stats[w.id]);
  if (!seen.length) return cands[Math.floor(rand() * cands.length)];
  const order = shuffled(seen, rand).sort((a, b) => stats[a.id].due - stats[b.id].due);
  return order[Math.floor(rand() * Math.min(5, order.length))];
}

// Chooses a word for everyone at once (a shared word in a minigame), favouring what the group is
// learning: words that are due for someone, shakiest first, and new words; words everyone already
// knows come up rarely. statsList: the progress of each player present.
function chooseShared(pool, statsList, { now = Date.now(), rand = Math.random } = {}) {
  if (!pool.length) return null;
  const need = (s, w) => {
    if (!s) return 1;                                   // new to this player
    const known = isKnown(s, w);
    if (s.due <= now) return known ? 1.2 : s.miss ? 5 : 3; // due again: missed last time counts most
    return known ? 0.15 : 0.6;                           // seen lately: not yet
  };
  const weights = pool.map(w => 0.05 + statsList.reduce((sum, stats) => sum + need(stats[w.id], w), 0));
  let x = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { x -= weights[i]; if (x <= 0) return pool[i]; }
  return pool[pool.length - 1];
}

// The words a level's questions come from: the level's own word levels, plus core words from easier
// levels that the player doesn't know yet.
function levelPool(words, stats, levels) {
  const top = Math.max(...levels);
  return words.filter(w => levels.includes(w.lvl) || (w.core && w.lvl < top && !isKnown(stats[w.id], w)));
}

// The words for a "practise my tricky words" round: words not known yet that were missed (most missed
// first), then the ones due again, then the rest still being learned. At most n.
function practiceList(words, stats, n = 8, now = Date.now()) {
  const byId = new Map(words.map(w => [w.id, w]));
  const open = Object.entries(stats).filter(([id, s]) => byId.has(id) && !isKnown(s, byId.get(id)));
  const rank = ([, s]) => (s.miss ? 0 : s.w > 0 ? 1 : s.due <= now ? 2 : 3);
  return open.sort((a, b) => rank(a) - rank(b) || b[1].w - a[1].w || a[1].box - b[1].box || a[1].due - b[1].due)
    .slice(0, n).map(([id]) => byId.get(id));
}

// A summary for the progress screen.
function summary(words, stats, lang, own, now = Date.now()) {
  const list = words.filter(w => w[lang]);
  const byId = new Map(list.map(w => [w.id, w]));
  let known = 0, learning = 0, coreKnown = 0, core = 0;
  for (const w of list) {
    const s = stats[w.id];
    if (w.core) { core++; if (isKnown(s, w)) coreKnown++; }
    if (isKnown(s, w)) known++;
    else if (s) learning++;
  }
  const show = (w, s) => ({ id: w.id, word: w[lang], meaning: (own && w[own]) || w.en || '', r: s.r, w: s.w, core: !!w.core });
  // Tricky: words not known yet, missed the most (and most recently).
  const tricky = Object.entries(stats)
    .filter(([id, s]) => byId.has(id) && s.w > 0 && !isKnown(s, byId.get(id)))
    .sort((a, b) => b[1].w - a[1].w || b[1].last - a[1].last)
    .slice(0, 12).map(([id, s]) => show(byId.get(id), s));
  const recent = Object.entries(stats)
    .filter(([id, s]) => byId.has(id) && isKnown(s, byId.get(id)))
    .sort((a, b) => b[1].last - a[1].last)
    .slice(0, 12).map(([id, s]) => show(byId.get(id), s));
  return { total: list.length, known, learning, fresh: list.length - known - learning, core, coreKnown, tricky, recent, due: Object.values(stats).filter(s => s.due <= now).length, practice: practiceList(list, stats, 8, now).length };
}

// Days played in a row. day: 'YYYY-MM-DD' in local time.
function markDay(profile, day) {
  const st = profile.streak || (profile.streak = { last: '', days: 0, best: 0 });
  if (st.last === day) return st;
  const prev = new Date(day + 'T12:00:00'); prev.setDate(prev.getDate() - 1);
  const yesterday = prev.toISOString().slice(0, 10);
  st.days = st.last === yesterday ? st.days + 1 : 1;
  st.last = day;
  st.best = Math.max(st.best || 0, st.days);
  return st;
}
// The streak as it stands today: 0 when the last day played was before yesterday.
function currentStreak(profile, day) {
  const st = profile.streak;
  if (!st || !st.last) return 0;
  const prev = new Date(day + 'T12:00:00'); prev.setDate(prev.getDate() - 1);
  return st.last === day || st.last === prev.toISOString().slice(0, 10) ? st.days : 0;
}

module.exports = { bank, record, choose, chooseShared, practiceList, levelPool, summary, markDay, currentStreak, isKnown, WAIT, KNOWN, CORE_KNOWN, BUSY };
