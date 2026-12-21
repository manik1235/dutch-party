'use strict';
// Koken (cooking): a team game. The TV shows a recipe in the learning language, and says it out loud.
// The ingredients are spread over the phones as pictures, mixed with a few that aren't in the recipe.
// Whoever has an ingredient taps it to throw it in the pot, as many times as the recipe says
// ("twee eieren"). A wrong ingredient makes a mess; three messes and the dish burns, and a new
// recipe comes up. Cook as many dishes as you can before time runs out.
//
// The TV shows only the words, never the pictures (until an ingredient is in the pot), so you have to
// know, or ask, what "ui" is. Phones at levels 1 and 2 also show the ingredient's name in the
// player's own language; higher levels see only the picture.

const { builtInWords } = require('../lib/data');

const SECONDS = 100;
const MESSES = 3;        // wrong ingredients before the dish burns
const PER_DISH = 3;      // coins per dish, for everyone
const MAX_PRIZE = 12;
const HAND = 5;          // about this many ingredients per phone
const NUDGE_MS = 15000;  // with no progress for this long, the TV says what's still missing

// Recipes: ingredient ids from the word list, with how many of each.
const RECIPES = [
  { id: 'pancakes', names: { nl: 'pannenkoeken', en: 'pancakes' }, img: '🥞', items: [['egg', 2], ['milk', 1], ['butter', 1], ['apple', 1]] },
  { id: 'tomato-soup', names: { nl: 'tomatensoep', en: 'tomato soup' }, img: '🍲', items: [['tomato', 3], ['onion', 1], ['garlic', 1], ['salt', 1]] },
  { id: 'fruit-salad', names: { nl: 'fruitsalade', en: 'fruit salad' }, img: '🥣', items: [['apple', 1], ['banana', 2], ['strawberry', 3], ['orange-fruit', 1]] },
  { id: 'pizza', names: { nl: 'pizza', en: 'pizza' }, img: '🍕', items: [['tomato', 2], ['cheese', 1], ['mushroom', 3], ['bell-pepper', 1]] },
  { id: 'hutspot', names: { nl: 'hutspot', en: 'mashed potatoes with carrots' }, img: '🥘', items: [['potato', 3], ['carrot', 2], ['onion', 1], ['bacon', 1]] },
  { id: 'toastie', names: { nl: 'tosti', en: 'toastie' }, img: '🥪', items: [['bread', 1], ['cheese', 1], ['bacon', 1], ['butter', 1]] },
  { id: 'chicken-soup', names: { nl: 'kippensoep', en: 'chicken soup' }, img: '🍜', items: [['chicken', 1], ['carrot', 2], ['onion', 1], ['rice', 1]] },
  { id: 'breakfast', names: { nl: 'ontbijt', en: 'breakfast' }, img: '🍳', items: [['bread', 1], ['egg', 2], ['cheese', 1], ['coffee', 1]] },
  { id: 'smoothie', names: { nl: 'smoothie', en: 'smoothie' }, img: '🥤', items: [['banana', 1], ['strawberry', 2], ['milk', 1], ['honey', 1]] },
  { id: 'salad', names: { nl: 'salade', en: 'salad' }, img: '🥗', items: [['lettuce', 1], ['tomato', 2], ['cucumber', 1], ['corn', 1]] },
  { id: 'fruit-bowl', names: { nl: 'fruitschaal', en: 'fruit bowl' }, img: '🧺', items: [['pear', 2], ['grape', 3], ['pineapple', 1], ['cherry', 2]] },
  { id: 'tea-time', names: { nl: 'theetijd', en: 'tea time' }, img: '🫖', items: [['tea', 1], ['lemon', 1], ['honey', 1], ['chocolate', 2]] },
];

// Plurals for "twee eieren", per language. Words without one here are only ever asked for once.
const PLURALS = {
  nl: { egg: 'eieren', tomato: 'tomaten', banana: 'bananen', strawberry: 'aardbeien', potato: 'aardappels', carrot: 'wortels',
    mushroom: 'champignons', grape: 'druiven', onion: 'uien', apple: 'appels', pear: 'peren', cherry: 'kersen', chocolate: 'chocolaatjes' },
};
const NUMBERS = { 2: 'two', 3: 'three' }; // word ids for counts

// The built-in words, for ingredients a family's own word list doesn't have yet.
const defaults = builtInWords;

module.exports = {
  id: 'koken',
  msg: 'msg.miniKoken',
  roles: { prompt: 'learning', answers: 'pictures', shared: true, team: true },
  music: 'mini',
  team: true,

  async run(g) {
    const { r, alive } = g;
    const learn = g.roomLearning();
    const find = id => [r.words.find(w => w.id === id), defaults().find(w => w.id === id)].find(w => w && w.img && w[learn]);
    const recipes = RECIPES.filter(rc => rc.items.every(([id]) => find(id)));
    const pantry = [...new Set(recipes.flatMap(rc => rc.items.map(([id]) => id)))].map(find);
    if (!recipes.length) return { team: { done: 0, prize: 0, unit: 'tv.dishes' } };
    const word = id => { const w = r.words.find(x => x.id === id) || defaults().find(x => x.id === id); return w && w[learn]; };
    const label = (id, n) => {
      const w = find(id);
      if (n > 1 && PLURALS[learn] && PLURALS[learn][id] && word(NUMBERS[n])) return word(NUMBERS[n]) + ' ' + PLURALS[learn][id];
      return w[learn];
    };
    const count = (id, n) => (n > 1 && PLURALS[learn] && PLURALS[learn][id] && word(NUMBERS[n]) ? n : 1);

    const end = g.clock() + g.seconds(SECONDS);
    r.phase = 'cook';
    r.msg = g.M('msg.tilesGo');
    const cook = r.mini.cook = { dish: null, lines: [], hands: {}, deal: null, mess: 0, maxMess: MESSES, dishes: 0, pot: [], event: null, busy: false };
    const event = (type, extra) => { cook.event = Object.assign({ type, at: Date.now() }, extra || {}); };

    // Deals the recipe's ingredients and a few others over the connected phones.
    function deal() {
      const cooks = g.players().filter(p => p.sock);
      const need = cook.lines.filter(l => l.got < l.need).map(l => l.id);
      const others = g.shuffle(pantry.filter(w => !cook.lines.some(l => l.id === w.id)));
      const size = Math.max(need.length + 2, Math.min(cooks.length * HAND, need.length * 2 + 4));
      const all = g.shuffle(need).concat(others.slice(0, Math.max(0, size - need.length)).map(w => w.id));
      cook.hands = {};
      cook.deal = g.id(4);
      cooks.forEach(p => { cook.hands[p.id] = []; });
      // Recipe ingredients first, round the table, so everyone has something to do.
      all.forEach((id, k) => {
        const p = cooks[k % cooks.length];
        if (!p) return;
        const w = find(id);
        cook.hands[p.id].push({ id, img: w.img, names: g.meanings(w, learn) });
      });
      for (const id of Object.keys(cook.hands)) cook.hands[id] = g.shuffle(cook.hands[id]);
    }
    let last = { id: null };
    function newDish() {
      const choices = recipes.filter(rc => rc.id !== last.id);
      const rc = g.pick(choices.length ? choices : recipes);
      last = rc;
      cook.dish = { id: rc.id, img: rc.img, name: rc.names[learn] || rc.names.en, names: Object.fromEntries(Object.entries(rc.names).filter(([k]) => k !== learn)) };
      cook.lines = rc.items.map(([id, n]) => ({ id, text: label(id, n), need: count(id, n), got: 0, img: find(id).img }));
      cook.mess = 0;
      cook.pot = [];
      deal();
      sayRecipe(true);
    }
    // The TV reads the recipe: all of it for a new dish, or what's still missing.
    let lastNudge = 0;
    function sayRecipe(whole) {
      const missing = cook.lines.filter(l => l.got < l.need).map(l => (l.got ? find(l.id)[learn] : l.text));
      const text = whole ? cook.dish.name + '. ' + missing.join(', ') + '.' : missing.join(', ') + '.';
      g.tv({ say: text, lang: learn, delay: whole ? 600 : 0 });
      lastNudge = g.clock();
    }

    try {
      newDish();
      g.push();
      // cook.busy: between dishes, when nobody can tap (the phones' buttons are off).
      let progress = g.clock();
      let over = false; // time's up (a dish that finishes after that doesn't start a new one)
      await g.taps({
        until: end,
        every: 200,
        onTick() {
          if (cook.busy) return;
          // Someone who lost their connection still holds ingredients: deal again.
          const away = Object.keys(cook.hands).some(id => { const p = g.players().find(x => x.id === id); return !p || !p.sock; });
          const missing = g.players().some(p => p.sock && !cook.hands[p.id]);
          if (away || missing) { deal(); g.push(); }
          if (g.clock() - Math.max(progress, lastNudge) > NUDGE_MS / g.SPEED) sayRecipe(false);
        },
        onLeave() { if (!cook.busy) { deal(); g.push(); } },
        async onTap(p, o) {
          if (cook.busy || o.id !== cook.deal) return;
          const item = (cook.hands[p.id] || [])[o.i];
          if (!item) return;
          const line = cook.lines.find(l => l.id === item.id && l.got < l.need);
          if (line) {
            line.got++;
            progress = g.clock();
            cook.pot.push(item.img);
            event('in', { img: item.img, by: p.id });
            g.tv({ s: 'plop' });
            g.fx(p, 'coin');
            if (cook.lines.every(l => l.got >= l.need)) {
              // The dish is ready.
              cook.busy = true;
              cook.dishes++;
              event('done', { img: cook.dish.img, name: cook.dish.name });
              g.tv({ s: 'fanfare', say: cook.dish.name, lang: learn, delay: 500 });
              g.players().forEach(x => g.fx(x, 'correct'));
              g.push();
              await g.sleep(2600);
              if (over || !alive()) return;
              cook.busy = false;
              progress = g.clock();
              newDish();
            }
            g.push();
            return;
          }
          // Not in the recipe (or already enough of it): a mess.
          cook.mess++;
          event('wrong', { img: item.img, by: p.id, enough: cook.lines.some(l => l.id === item.id) });
          g.tv({ s: 'boo' });
          g.fx(p, 'lose');
          if (cook.mess >= MESSES) {
            cook.busy = true;
            event('burnt', { img: cook.dish.img, name: cook.dish.name });
            g.tv({ s: 'aww' });
            g.push();
            await g.sleep(2600);
            if (over || !alive()) return;
            cook.busy = false;
            progress = g.clock();
            newDish();
          }
          g.push();
        },
      });
      over = true;
      if (!alive()) return null;
      event('time');
      g.push();
      await g.sleep(1500);
      const prize = Math.min(MAX_PRIZE, cook.dishes * PER_DISH);
      return { team: { done: cook.dishes, prize, unit: 'tv.dishes' } };
    } finally {
      r.tap = null;
      r.onLeave = null;
    }
  },
};

module.exports.RECIPES = RECIPES;

// ----- For the automated test (scripts/bots.js) -----
module.exports.test = {
  // Tap an ingredient the recipe still needs (usually), then wait to see what happened.
  play(st, me, tap) {
    const k = st.phase === 'cook' && st.mini.cook;
    if (!k) return;
    const hand = k.hands[me.pid] || [];
    const at = k.event ? k.event.at : 0;
    if (!hand.length || me.cookWait === k.deal + at || (k.event && ['done', 'burnt'].includes(k.event.type) && Date.now() - at < 2500)) return;
    const need = hand.map((x, i) => [x, i]).filter(([x]) => k.lines.some(l => l.id === x.id && l.got < l.need));
    if (!need.length && Math.random() < 0.9) return; // nothing for me: let the others cook
    const pick = need.length && Math.random() < 0.85 ? need[Math.floor(Math.random() * need.length)] : [null, Math.floor(Math.random() * hand.length)];
    me.cookWait = k.deal + at;
    tap({ id: k.deal, i: pick[1] });
  },
  check(s, seen, fail) {
    const c = s.phase === 'cook' && s.mini.cook;
    if (!c) return;
    seen.kitchen = true;
    const dealt = Object.values(c.hands).flat();
    for (const l of c.lines) if (l.got < l.need && !dealt.some(x => x.id === l.id)) fail('nobody has the ' + l.id + ' the recipe needs');
    if (Object.keys(c.hands).length && Object.values(c.hands).some(h => !h.length)) fail('a phone got no ingredients');
    if (c.lines.some(l => l.got > l.need)) fail('a recipe line has more than it needs');
  },
  done(seen, fail) { if (!seen.kitchen) fail('never reached its kitchen'); },
};
