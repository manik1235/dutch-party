'use strict';
// Brings the game's word list (data/words.json) and sentences (data/sentences.json) up to date with the default list that ships with the
// game, without losing anything you've changed:
// - words in the default list that your list doesn't have (by id) are added;
// - words the default list marks as core get "core": true, unless your list already says "core" either way;
// - words get the default list's picture ("img") and tags, unless yours already have them.
// - sentences in the default list that yours doesn't have (by id) are added.
// Your old file is kept next to it as a backup. Words you deleted come back, so check the list printed
// at the end; set "core": false on a word to stop it being a core word.
//
//   npm run update-words            (or DATA_DIR=/somewhere node scripts/update-words.js)

const fs = require('fs');
const path = require('path');
const { normalizeWords, backup, writeJson } = require('../lib/data');

const root = path.join(__dirname, '..');
const file = path.join(process.env.DATA_DIR || path.join(root, 'data'), 'words.json');
const defaults = normalizeWords(JSON.parse(fs.readFileSync(path.join(root, 'words.default.json'), 'utf8'))).words;

function updateWords() {
if (!fs.existsSync(file)) { console.log('No ' + file + ' yet: the game will create it from the default list.'); return; }
const { words, problems } = normalizeWords(JSON.parse(fs.readFileSync(file, 'utf8')));
problems.forEach(p => console.warn('words.json: ' + p));
const mine = new Map(words.map(w => [w.id, w]));

const added = [], marked = [], pictured = [];
for (const d of defaults) {
  const w = mine.get(d.id);
  if (!w) { words.push(d); added.push(d); continue; }
  if (d.core && !('core' in w)) { w.core = true; marked.push(w); }
  // Pictures and tags you haven't set yourself.
  let got = false;
  for (const k of ['img', 'tags']) if (d[k] && !(k in w)) { w[k] = d[k]; got = true; }
  if (got) pictured.push(w);
}
if (!added.length && !marked.length && !pictured.length) { console.log('words.json is already up to date.'); return; }
words.sort((a, b) => a.lvl - b.lvl); // the sort keeps your order within each level
const saved = backup(file);
writeJson(file, words, true);
const name = w => (w.nl || Object.values(w).find(v => typeof v === 'string' && v !== w.id)) + ' (' + w.id + ')';
if (added.length) console.log('Added ' + added.length + ' words: ' + added.map(name).join(', '));
if (marked.length) console.log('Marked ' + marked.length + ' as core words: ' + marked.map(name).join(', '));
if (pictured.length) console.log('Added pictures or tags to ' + pictured.length + ' words.');
console.log('Your old list is saved as ' + path.basename(saved));
}

// Sentences: the built-in ones yours doesn't have (by id) are added. Nothing else changes.
function updateSentences() {
  const sfile = path.join(path.dirname(file), 'sentences.json');
  if (!fs.existsSync(sfile)) { console.log('No sentences.json yet: the game will create it from the default list.'); return; }
  const builtIn = normalizeWords(JSON.parse(fs.readFileSync(path.join(root, 'sentences.default.json'), 'utf8'))).words;
  const { words: mine } = normalizeWords(JSON.parse(fs.readFileSync(sfile, 'utf8')));
  const have = new Set(mine.map(x => x.id));
  const extra = builtIn.filter(x => !have.has(x.id));
  if (!extra.length) { console.log('sentences.json is already up to date.'); return; }
  const all = mine.concat(extra).sort((a, b) => a.lvl - b.lvl);
  const saved = backup(sfile);
  writeJson(sfile, all, true);
  console.log('Added ' + extra.length + ' sentences. Your old list is saved as ' + path.basename(saved));
}

updateWords();
updateSentences();
