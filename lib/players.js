'use strict';
// The saved files in DATA_DIR (default: data/): the word list, the sentences and the saved players.
// See lib/data.js for the file formats; old-format files are converted (with a backup) when read.
// Requiring this sets up the data folder, so any conversion message shows at start-up.

const fs = require('fs');
const path = require('path');
const { loadWords: readWords, loadSentences: readSentences, loadProfiles, writeJson } = require('./data');
const { SPEAKS, LEARNABLE, MORE_TIME } = require('./rules');

const ROOT = path.join(__dirname, '..');
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const WORDS_FILE = path.join(DATA, 'words.json');
const PROFILES_FILE = path.join(DATA, 'players.json');
const DEFAULT_WORDS = path.join(ROOT, 'words.default.json');
const SENTENCES_FILE = path.join(DATA, 'sentences.json');
const DEFAULT_SENTENCES = path.join(ROOT, 'sentences.default.json');

fs.mkdirSync(DATA, { recursive: true });
if (!fs.existsSync(WORDS_FILE)) fs.copyFileSync(DEFAULT_WORDS, WORDS_FILE);

const loadWords = () => readWords(WORDS_FILE, DEFAULT_WORDS);
const loadSentences = () => readSentences(SENTENCES_FILE, DEFAULT_SENTENCES);
loadWords(); // convert the lists now, so any conversion message shows at start-up
loadSentences();

const profiles = loadProfiles(PROFILES_FILE);
// Changes are saved together, half a second after the last one (and when the game is stopped).
let saveTimer = null;
function writeProfiles() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try { writeJson(PROFILES_FILE, profiles); } catch (e) {
    console.warn('Saving players failed, trying again soon:', e.message); // on Windows a virus scanner can hold the file for a moment
    saveTimer = setTimeout(writeProfiles, 3000);
  }
}
function saveProfiles() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeProfiles, 500);
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { if (saveTimer) writeProfiles(); process.exit(0); });
const nameKey = n => String(n).trim().toLowerCase();
function profile(name) {
  const k = nameKey(name);
  return profiles[k] || (profiles[k] = { name: String(name).trim(), levels: {}, answered: 0, correct: 0, progress: {} });
}
// A player's level is kept per learning language.
const savedLevel = (name, lang) => profile(name).levels[lang] || 1;
function saveLevel(p) { profile(p.name).levels[p.learning] = p.level; saveProfiles(); }
// Today in the server's local time, for streaks.
const today = () => new Date().toLocaleDateString('sv-SE');
// What a player has done this game, for the summary at the end.
const newSession = () => ({ asked: 0, right: 0, learned: [], missed: [] });
// Settings each player can change at any time from their phone.
function setPrefs(p, o) {
  if (SPEAKS.includes(o.speaks)) p.speaks = o.speaks;
  if (LEARNABLE.includes(o.learning) && o.learning !== p.learning) {
    p.learning = o.learning;
    p.level = savedLevel(p.name, p.learning); // each learning language has its own level
  }
  if (MORE_TIME.includes(o.more)) p.more = o.more;
}

module.exports = { loadWords, loadSentences, profiles, saveProfiles, nameKey, profile, savedLevel, saveLevel, today, newSession, setPrefs };
