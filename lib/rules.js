'use strict';
// The game's rules and settings, in one place.

const fs = require('fs');
const path = require('path');

const ANIMALS = ['kat', 'hond', 'uil', 'vos', 'kikker', 'beer', 'konijn', 'eend'];
// What each level changes: how many choices, seconds to answer, which word levels, whether listening games show the word.
const LEVELS = {
  1: { opts: 2, time: 20, pools: [1], text: true },
  2: { opts: 3, time: 18, pools: [1, 2], text: true },
  3: { opts: 4, time: 15, pools: [2, 3], text: false },
  4: { opts: 4, time: 12, pools: [3, 4], text: false },
  5: { opts: 6, time: 10, pools: [4, 5], text: false },
};
const UP_AFTER = 3;   // correct answers in a row to go up a level
const DOWN_AFTER = 2; // wrong answers in a row to go down a level
const STAR_COST = 10;
const DUEL_COINS = 3;        // what the winner of a duel takes from the other (at most what they have)
const BRIDGE_CHANCE = 0.35;  // how often the drawbridge opens at the start of a round
const INTRO_MAX = 45000; // minigame instructions stay up until everyone is ready, or this long
const ROUND_CHOICES = [3, 5, 8, 10, 15]; // how many rounds the TV can choose in the lobby
// Three language roles (see ROADMAP.md, "Language design"):
//  - learning: what a player is practising (p.learning),
//  - own: what a player reads comfortably (p.speaks), used for their phone and their answer options,
//  - common: what the room shares on the TV (r.common, the TV's screen language).
// SPEAKS: languages with interface text. LEARNABLE: languages the game teaches. The word list can hold
// more languages, but a language is only switched on for learning once the TV can speak it.
const SPEAKS = Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'locales', 'index.json'), 'utf8')));
const LEARNABLE = ['nl'];
const DIRS = ['meaning', 'say', 'mixed']; // learning → own language, own → learning, or both
// Settings each player can change at any time from their phone.
const MORE_TIME = [0, 50, 100]; // extra answer time in percent, an accessibility setting separate from level

module.exports = { ANIMALS, LEVELS, UP_AFTER, DOWN_AFTER, STAR_COST, DUEL_COINS, BRIDGE_CHANCE, INTRO_MAX, ROUND_CHOICES, SPEAKS, LEARNABLE, DIRS, MORE_TIME };
