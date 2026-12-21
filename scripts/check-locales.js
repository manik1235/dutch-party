#!/usr/bin/env node
'use strict';
// Checks the translation files in public/locales/:
//  - every key used in the code exists in English,
//  - every language has exactly the same keys as English,
//  - a translation uses the same {placeholders} as the English text,
//  - plural forms (objects) stay plural in every language.
// Keys used in the code are found by looking for t('…'), M('…'), I18N.t('…'), fx(…, '…') and data-i18n="…".
// Keys built at run time (like 'level.' + n) are covered by the "same keys in every language" check.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'public', 'locales');
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const locales = {};
for (const code of Object.keys(index)) locales[code] = JSON.parse(fs.readFileSync(path.join(dir, code + '.json'), 'utf8'));
const en = locales.en;
const problems = [];

const holes = v => {
  const text = typeof v === 'object' ? Object.values(v).join(' ') : String(v);
  return [...new Set(text.match(/\{\w+\}/g) || [])].sort().join(' ');
};

// Every language matches English.
for (const [code, dict] of Object.entries(locales)) {
  if (code === 'en') continue;
  for (const k of Object.keys(en)) {
    if (!(k in dict)) { problems.push(`${code}: missing "${k}"`); continue; }
    if ((typeof en[k] === 'object') !== (typeof dict[k] === 'object')) problems.push(`${code}: "${k}" should ${typeof en[k] === 'object' ? '' : 'not '}have plural forms`);
    else if (k !== 'ordinal' && holes(en[k]) !== holes(dict[k])) problems.push(`${code}: "${k}" uses ${holes(dict[k]) || 'no placeholders'}, English uses ${holes(en[k]) || 'none'}`);
    if (typeof dict[k] === 'object' && dict[k].other == null) problems.push(`${code}: "${k}" needs an "other" form`);
  }
  for (const k of Object.keys(dict)) if (!(k in en)) problems.push(`${code}: "${k}" is not in English`);
}

// Every key the code uses exists.
const inDir = (dir, re) => fs.readdirSync(path.join(root, dir)).filter(f => re.test(f)).map(f => dir + '/' + f);
const files = ['server.js', ...inDir('lib', /\.js$/), ...inDir('minigames', /\.js$/), ...inDir('public', /\.(js|html)$/), ...inDir('public/games', /\.js$/)];
const used = new Set();
const patterns = [
  /\b(?:t|M|I18N\.t|e)\(\s*'([a-z][\w.]*)'/g,
  /\bfx\([^)]*?'([a-z]+\.[\w.]+)'/g,
  /\bk:\s*'([a-z]+\.[\w.]+)'/g,
  /\bmsg:\s*'([a-z]+\.[\w.]+)'/g,
  /\bcol:\s*'([a-z]+\.[\w.]+)'/g, // Vervoeg!'s rule labels
  /data-i18n(?:-\w+)?="([^"]+)"/g,
  /\?\s*'([a-z]+\.[A-Za-z][\w.]*)'\s*:\s*'([a-z]+\.[A-Za-z][\w.]*)'/g,
];
for (const f of files) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  for (const re of patterns) {
    for (const m of src.matchAll(re)) {
      for (const key of m.slice(1)) {
        if (!key || key.endsWith('.') || !/^[a-z]+\.[\w.]+$/.test(key)) continue;
        used.add(key);
        if (!(key in en)) problems.push(`${f}: uses "${key}", which is not in en.json`);
      }
    }
  }
}

const dynamic = /^(level\.|lang\.|topic\.|board\.|conj\.(note|pron)\.|mini\.\w+\.title$|tv\.\w+Intro$|ph\.\w+Intro$)/; // keys built from a level, language code or minigame id
const unused = Object.keys(en).filter(k => !used.has(k) && !dynamic.test(k) && k !== 'ordinal');
if (unused.length) console.log('Not found in the code (fine if built at run time):\n  ' + unused.join('\n  '));

if (problems.length) {
  console.log('\nTranslation problems:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log(`Translations OK: ${Object.keys(locales).join(', ')} · ${Object.keys(en).length} keys · ${used.size} used in the code.`);
