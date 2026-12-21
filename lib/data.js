'use strict';
// The game's saved data: the word list (data/words.json) and players (data/players.json).
// Both used to have a simpler format; files in the old format are converted when they're read,
// and the original is kept next to it as a backup.

const fs = require('fs');
const path = require('path');

// ---------- words ----------
//
// Each word is a concept: one meaning with its form in every language it has, plus a level (1-5)
// and a permanent id, so progress can be tracked per word even when the list is edited.
//
//   { "id": "dog", "lvl": 1, "nl": "hond", "en": "dog" }
//
// Language forms are keyed by language code. Other optional fields: "core": true for foundational
// words, "tags": ["animals"], "note": "…" for anything worth knowing (like "de hond"), and "img": "🐶",
// a picture (an emoji for now) for games that use pictures.

const NON_LANG = new Set(['id', 'lvl', 'core', 'tags', 'note', 'img']);
const isLang = k => /^[a-z]{2,3}$/.test(k) && !NON_LANG.has(k);

function slug(text) {
  return String(text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/^(to|the|a|an) /, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'word';
}

// Returns { words, changed, problems }. "changed" means the list wasn't in the current format.
function normalizeWords(list) {
  const problems = [];
  if (!Array.isArray(list)) return { words: [], changed: false, problems: ['the file is not a list of words'] };
  const ids = new Set();
  const words = [];
  let changed = false;
  list.forEach((w, i) => {
    if (!w || typeof w !== 'object') { problems.push(`entry ${i + 1} is not a word`); return; }
    const forms = {};
    for (const [k, v] of Object.entries(w)) if (isLang(k) && typeof v === 'string' && v.trim()) forms[k] = v.trim();
    if (Object.keys(forms).length < 2) { problems.push(`entry ${i + 1} needs the word in at least two languages`); return; }
    const lvl = Math.round(Number(w.lvl));
    if (!(lvl >= 1 && lvl <= 5)) { problems.push(`"${Object.values(forms)[0]}" needs a level from 1 to 5`); return; }
    let id = typeof w.id === 'string' && w.id.trim() ? w.id.trim() : null;
    if (!id) { changed = true; id = slug(forms.en || Object.values(forms)[0]); }
    if (ids.has(id)) {
      if (typeof w.id === 'string') problems.push(`id "${id}" is used twice; the second one was renamed`);
      let n = 2;
      while (ids.has(id + '-' + n)) n++;
      id = id + '-' + n;
      changed = true;
    }
    ids.add(id);
    const word = { id, lvl, ...forms };
    if (typeof w.core === 'boolean') word.core = w.core; // false: someone decided it isn't a core word
    if (Array.isArray(w.tags)) word.tags = w.tags.filter(t => typeof t === 'string');
    if (typeof w.note === 'string') word.note = w.note;
    if (typeof w.img === 'string' && w.img.trim()) word.img = w.img.trim(); // a picture: an emoji for now
    words.push(word);
  });
  return { words, changed, problems };
}

// How many words have a form in each language.
function languageCounts(words) {
  const counts = {};
  for (const w of words) for (const k of Object.keys(w)) if (isLang(k)) counts[k] = (counts[k] || 0) + 1;
  return counts;
}

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

function backup(file) {
  const ext = path.extname(file);
  const to = file.slice(0, -ext.length) + '.before-' + stamp() + ext;
  fs.copyFileSync(file, to);
  return to;
}
function writeJson(file, data, lines) {
  // Words are written one per line so the file stays easy to read and edit by hand.
  const text = lines ? '[\n' + data.map(x => JSON.stringify(x)).join(',\n') + '\n]\n' : JSON.stringify(data, null, 1) + '\n';
  writeSafely(file, text);
}
// Writes a whole new file next to the old one and then swaps them, so a crash or a power cut half-way
// leaves the old file as it was, never half a file.
function writeSafely(file, text) {
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

// Reads a list (words or sentences), converting an old-format file (with a backup). Falls back to the
// default list if the file is missing, broken or too short. The file is created from the default on
// first use.
function loadList(file, defaultFile, min, log = console) {
  const name = path.basename(file);
  if (!fs.existsSync(file)) fs.copyFileSync(defaultFile, file);
  const fallback = () => normalizeWords(JSON.parse(fs.readFileSync(defaultFile, 'utf8'))).words;
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    log.warn('Could not read ' + name + ' (' + e.message + '), using the default list');
    return fallback();
  }
  const { words, changed, problems } = normalizeWords(raw);
  problems.slice(0, 10).forEach(p => log.warn(name + ': ' + p));
  if (words.length < min) { log.warn(name + ' has fewer than ' + min + ' valid entries, using the default list'); return fallback(); }
  if (changed) {
    const saved = backup(file);
    writeJson(file, words, true);
    log.log('Converted ' + name + ' to the new format (every entry now has a permanent id). The old file is saved as ' + path.basename(saved));
  }
  return words;
}
const loadWords = (file, defaultFile, log) => loadList(file, defaultFile, 20, log);
// Sentences use the same format as words: { "id", "lvl", "nl": "Ik heb een hond.", "en": "I have a dog." }
const loadSentences = (file, defaultFile, log) => loadList(file, defaultFile, 4, log);

// ---------- players ----------
//
// Players are saved by name. Levels are kept per learning language: { "levels": { "nl": 3 } }.
// The old format had a single "level", which was always Dutch.

function migrateProfiles(profiles) {
  let changed = false;
  for (const p of Object.values(profiles || {})) {
    if (!p || typeof p !== 'object') continue;
    if (!p.levels || typeof p.levels !== 'object') { p.levels = {}; changed = true; }
    if ('level' in p) {
      if (!p.levels.nl && p.level >= 1 && p.level <= 5) p.levels.nl = p.level;
      delete p.level;
      changed = true;
    }
  }
  return changed;
}

// The copy of players.json made at every start, once the file has been read without problems.
const backupOf = file => file.slice(0, -path.extname(file).length) + '.backup' + path.extname(file);

// The saved players in a file, or null if there's no such file. Throws if the file is damaged.
function readProfiles(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  const profiles = JSON.parse(text);
  if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles)) throw new SyntaxError('not a list of players');
  return profiles;
}

// Reads the saved players. A damaged file is never overwritten: it's kept as players.damaged-<date>.json,
// and the last good copy is used instead.
function loadProfiles(file, log = console) {
  const name = path.basename(file), spare = backupOf(file);
  let profiles;
  try { profiles = readProfiles(file); } catch (e) {
    // Can't be opened at all (locked, no permission): stop, rather than start empty and save over it.
    if (!(e instanceof SyntaxError)) throw e;
    const kept = file.slice(0, -path.extname(file).length) + '.damaged-' + stamp() + path.extname(file);
    fs.copyFileSync(file, kept);
    log.warn(`${name} is damaged (${e.message}). It's kept as ${path.basename(kept)}.`);
    try { profiles = readProfiles(spare); } catch (e2) { profiles = null; }
    log.warn(profiles ? `Using the copy from the last time the game started (${path.basename(spare)}).` : 'There is no good copy to use, so the game starts without saved players.');
    if (profiles) writeJson(file, profiles);
  }
  // No prototype, so a player called "constructor" is just a name.
  profiles = Object.assign(Object.create(null), profiles);
  if (!Object.keys(profiles).length) return profiles;
  if (migrateProfiles(profiles)) {
    const saved = backup(file);
    writeJson(file, profiles);
    log.log('Converted players.json to levels per learning language. The old file is saved as ' + path.basename(saved));
  }
  writeJson(spare, profiles);
  return profiles;
}

// The built-in word list (words.default.json), read once. A family's own list can be older and miss
// the pictures (img) and topics (tags) some minigames need, so those come from here by word id.
let builtIn = null;
function builtInWords() {
  if (!builtIn) builtIn = normalizeWords(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'words.default.json'), 'utf8'))).words;
  return builtIn;
}
function withBuiltIn(words) {
  const byId = new Map(builtInWords().map(w => [w.id, w]));
  return words.map(w => {
    const d = byId.get(w.id);
    const tags = w.tags && w.tags.length ? w.tags : d && d.tags;
    return d && (!w.img || tags !== w.tags) ? { ...w, img: w.img || d.img, tags } : w;
  });
}

module.exports = { builtInWords, withBuiltIn, backup, writeJson, writeSafely, normalizeWords, languageCounts, loadWords, loadSentences, loadProfiles, migrateProfiles, slug, isLang };
