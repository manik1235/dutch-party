'use strict';
// The styles of every game screen are on the page at the same time, so two games using the same class or
// animation name change each other's looks. This finds names that are defined in more than one place.
//   node scripts/check-styles.js

const fs = require('fs');
const path = require('path');

const pub = path.join(__dirname, '..', 'public');
const problems = [];
for (const page of ['tv', 'phone']) {
  const css = { [page + '.html']: (fs.readFileSync(path.join(pub, page + '.html'), 'utf8').match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '' };
  for (const f of fs.readdirSync(path.join(pub, 'games')).filter(x => x.endsWith('.js'))) {
    // Run the file with a stand-in for Games that keeps its styles.
    let text = '';
    const Games = { add: g => { text += (g[page] && g[page].css) || ''; } };
    new Function('Games', 'I18N', 'UI', fs.readFileSync(path.join(pub, 'games', f), 'utf8'))(Games, { t: x => x }, {});
    css['games/' + f] = text;
  }
  const where = {};
  const note = (name, f) => (where[name] = where[name] || new Set()).add(f);
  for (const [f, text] of Object.entries(css)) {
    const plain = text.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of plain.matchAll(/@keyframes\s+([\w-]+)/g)) note('@keyframes ' + m[1], f);
    for (const m of plain.matchAll(/(?:^|[{},])\s*(\.[\w-]+)\s*(?=[{,])/g)) note(m[1], f);
  }
  for (const [name, files] of Object.entries(where)) if (files.size > 1) problems.push(`${page}: ${name} is in ${[...files].join(' and ')}`);
}
if (problems.length) { console.log('Names used twice in the styles:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('Styles OK: no two screens use the same names.');
