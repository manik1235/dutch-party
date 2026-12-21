'use strict';
// Teams for minigames that split the players into sides (like Fietsrace).
//
// Teams are balanced by skill, never by age: players are sorted by level and dealt out like a snake
// draft (A B B A A B…), so two stronger and two weaker players end up mixed.
//
// Team names depend on the language being learned, so each language can have its own. To add a
// language, add a list of at least two names under its code. Without a list, the English names are used.

const NAMES = {
  nl: ['Team Tulp', 'Team Klomp', 'Team Molen', 'Team Stroopwafel', 'Team Fiets', 'Team Kaas', 'Team Gracht', 'Team Haring'],
  en: ['Team Tulip', 'Team Clog', 'Team Windmill', 'Team Waffle', 'Team Bike', 'Team Cheese'],
};
// Each team's colour and a small emblem.
const LOOKS = [
  { colour: '#ff8c42', emblem: '🌷' },
  { colour: '#3b82f6', emblem: '💙' },
  { colour: '#22b573', emblem: '🍀' },
  { colour: '#a855f7', emblem: '⭐' },
];

// Splits players into `count` teams balanced by level. Returns [{ id, name, colour, emblem, members: [playerId] }].
function makeTeams(players, learn, count = 2, rand = Math.random) {
  const names = (NAMES[learn] && NAMES[learn].length >= count ? NAMES[learn] : NAMES.en).slice();
  // Two different names, picked at random.
  for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  const teams = Array.from({ length: count }, (_, i) => ({ id: 't' + i, name: names[i], ...LOOKS[i % LOOKS.length], members: [] }));
  // Strongest first (ties at random), dealt A B B A A B…
  const order = players.slice().map(p => [rand(), p]).sort((a, b) => b[1].level - a[1].level || a[0] - b[0]).map(x => x[1]);
  order.forEach((p, k) => {
    const lap = Math.floor(k / count), pos = k % count;
    teams[lap % 2 ? count - 1 - pos : pos].members.push(p.id);
  });
  return teams;
}

module.exports = { NAMES, LOOKS, makeTeams };
