'use strict';
// `npm run lint`: catches mistakes such as a misspelt or missing name before anyone plays.
const globals = require('globals');

const rules = { 'no-undef': 'error', 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }], 'no-dupe-keys': 'error', 'no-unreachable': 'error', 'no-const-assign': 'error', 'no-redeclare': 'error' };
// What the pages share, each defined in its own file: common.js, i18n.js, music.js and Socket.IO's client.
const shared = { ANIMALS: 'readonly', ANIMAL_IDS: 'readonly', esc: 'readonly', face: 'readonly', SFX: 'readonly', Voice: 'readonly', UI: 'readonly', Games: 'readonly', I18N: 'readonly', Music: 'readonly', io: 'readonly' };

module.exports = [
  { ignores: ['node_modules/', 'data/', '_to_delete/'] },
  { files: ['*.js', 'lib/**/*.js', 'minigames/**/*.js', 'scripts/**/*.js'], languageOptions: { sourceType: 'commonjs', globals: globals.node }, rules },
  { files: ['scripts/test-screens.js'], languageOptions: { globals: { ...globals.browser, ...shared } } }, // it runs code in the pages
  { files: ['public/*.js', 'public/games/*.js'], languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...shared } }, rules },
  { files: ['public/common.js', 'public/i18n.js', 'public/music.js'], rules: { 'no-unused-vars': 'off', 'no-redeclare': 'off' } }, // they define the shared names
];
