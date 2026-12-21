'use strict';
// All minigames, in the order they take turns (one after every round).
//
// A minigame is an object with:
//   id      the name used in the game state (r.mini.type)
//   msg     locale key for the message announcing it
//   roles   which language goes where (see ROADMAP.md, "Language design")
//   music   TV music track while it runs ('mini' or null for silence)
//   team    true when the whole room plays together and shares the reward
//   run(g)  plays it. g is the game context from server.js (room, timing, questions, sounds…).
//           Returns { scores: { playerId: points } } for a contest, or { team: { done, prize, unit } } for a
//           team game (unit: locale key for what "done" counts, like tv.dishes), or null if it was stopped.
//   sides, minPlayers: games that split players into teams (made before the intro, in r.mini.sides,
//           see lib/teams.js); they're skipped when fewer than minPlayers are connected.
//
// To add one: write a file like these, add it to this list, add its texts to the locale files (title,
// TV intro, phone intro), and give it a screen in tv.js and phone.js if it needs a new phase.

module.exports = [
  require('./listen'),
  require('./speed'),
  require('./echo'),
  require('./rain'),
  require('./race'),
  require('./lingo'),
  require('./draw'),
  require('./floor'),
  require('./bridge'),
  require('./koken'),
];
