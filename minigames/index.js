'use strict';
// All minigames, in the order they take turns (one after every round).
//
// A minigame is an object with:
//   id      the name used in the game state (r.mini.type)
//   msg     locale key for the message announcing it
//   roles   which language goes where (see ROADMAP.md, "Language design"): a note for people reading
//           the code; the game doesn't read it
//   music   TV music track while it runs ('mini' or null for silence)
//   team    true when the whole room plays together and shares the reward
//   run(g)  plays it. g is the game context from lib/game.js (room, timing, questions, sounds…).
//           Returns { scores: { playerId: points } } for a contest, or { team: { done, prize, unit } } for a
//           team game (unit: locale key for what "done" counts, like tv.dishes), or null if it was stopped.
//   sides, minPlayers: games that split players into teams (made before the intro, in r.mini.sides,
//           see lib/teams.js); they're skipped when fewer than minPlayers are connected.
//   learning: optional list of learning languages the game exists for (skipped in other rooms).
//
//   test    for scripts/bots.js: { play, check, done } (how a bot plays it, and what's checked)
//
// To add one, see "Adding a minigame" in CLAUDE.md.

module.exports = [
  require('./listen'),
  require('./speed'),
  require('./echo'),
  require('./rain'),
  require('./race'),
  require('./lingo'),
  require('./draw'),
  require('./hide'),
  require('./conj'),
  require('./floor'),
  require('./bridge'),
  require('./koken'),
];
