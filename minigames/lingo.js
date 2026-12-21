'use strict';
// Lingo, like the Dutch TV quiz: two teams take turns guessing a 5-letter word in the learning language.
// The first letter is given, and so is a clue (the word's meaning in each player's own language).
// After each guess, letters turn green (right letter, right place), yellow (in the word, but elsewhere)
// or grey (not in the word). "IJ" is one letter, as in real Lingo.
//
// One player types for their team each turn (taking turns within the team); their teammates see the
// board and help. The TV shows the letters live. Solve it in fewer rows for more points.

const { letters } = require('./crossing');

const WORDS = 3;
const ROWS = 6;
const LEN = 5;
const TURN_SECONDS = 40;
const MAX_TURNS = 9;          // a word ends after this many turns, guessed or not (so timeouts can't stall it)

// Wordle-style marks: green first, then yellow for letters left over.
function mark(guess, word) {
  const marks = guess.map((g, i) => (g === word[i] ? 'g' : null));
  const left = {};
  word.forEach((w, i) => { if (marks[i] !== 'g') left[w] = (left[w] || 0) + 1; });
  return guess.map((g, i) => {
    if (marks[i]) return marks[i];
    if (left[g]) { left[g]--; return 'y'; }
    return 'x';
  });
}

module.exports = {
  id: 'lingo',
  msg: 'msg.miniLingo',
  roles: { prompt: 'own', answers: 'learning', sides: true },
  music: null, // quiet: it's a thinking game
  sides: true,
  minPlayers: 2,

  async run(g) {
    const { r, alive } = g;
    const learn = g.roomLearning();
    const teams = (r.mini.sides || []).map(t => ({ ...t, score: 0, typer: 0 }));
    if (teams.length < 2) return { scores: r.mini.scores };
    const level = Math.max(...g.players().map(p => p.level));
    const ok = w => w[learn] && /^[a-z]+$/.test(w[learn]) && letters(w[learn]).length === LEN;
    let pool = r.words.filter(w => ok(w) && w.lvl <= level + 1);
    if (pool.length < WORDS) pool = r.words.filter(ok);
    if (!pool.length) return { scores: r.mini.scores };
    const turnMs = g.seconds(TURN_SECONDS);
    const used = new Set();
    const lingo = r.mini.lingo = { teams, rows: [], draft: [], turn: null, typer: null, turnId: null, word: null, reveal: null, known: {} };
    r.mini.n = WORDS;
    r.phase = 'lingo';

    for (let k = 0; k < WORDS; k++) {
      if (!alive()) return null;
      const w = g.pick(pool.filter(x => !used.has(x.id))) || g.pick(pool);
      used.add(w.id);
      const word = letters(w[learn]);
      Object.assign(lingo, { rows: [], draft: [word[0]], reveal: null, known: { [word[0]]: 'g' } });
      lingo.word = { first: word[0], len: LEN, clues: g.meanings(w, learn) };
      if (process.env.DP_TEST) lingo.word.secret = word; // only for the automated test
      r.mini.i = k + 1;
      let solvedBy = null;
      let ti = k % teams.length; // teams take turns starting

      for (let turnNo = 0; turnNo < MAX_TURNS && lingo.rows.length < ROWS && !solvedBy; turnNo++) {
        if (!alive()) return null;
        const team = teams[ti];
        // The typist: the next connected member of this team.
        const members = team.members.map(id => g.players().find(p => p.id === id)).filter(p => p && p.sock);
        if (!members.length) { ti = (ti + 1) % teams.length; continue; }
        const typer = members[team.typer++ % members.length];
        Object.assign(lingo, { turn: team.id, typer: typer.id, turnId: g.id(4), draft: [word[0]] });
        r.msg = g.M('msg.lingoTurn', { team: team.name, name: typer.name });
        g.fx(typer, 'yourturn', 'fx.lingoType');
        g.push();

        // Wait for the typist to send a full row, or for time to run out.
        const guess = await g.taps({
          until: g.clock() + turnMs,
          every: 200,
          onTap(p, o, stop) {
            if (o.id !== lingo.turnId || p.id !== lingo.typer) return;
            const d = lingo.draft;
            if (o.key === 'back') { if (d.length > 1) d.pop(); }
            else if (o.key === 'enter') { if (d.length === LEN) return stop(d.slice()); }
            else if (typeof o.key === 'string' && /^([a-z]|ij)$/.test(o.key) && d.length < LEN) d.push(o.key);
            g.push();
          },
        });
        if (!alive()) return null;
        if (guess) {
          const marks = mark(guess, word);
          lingo.rows.push({ team: team.id, by: typer.id, tokens: guess, marks });
          // What the keyboard knows: the best mark seen for each letter.
          const rank = { x: 0, y: 1, g: 2 };
          guess.forEach((t, i) => { if (!(t in lingo.known) || rank[marks[i]] > rank[lingo.known[t]]) lingo.known[t] = marks[i]; });
          if (marks.every(m => m === 'g')) {
            solvedBy = team;
            const points = ROWS + 1 - lingo.rows.length;
            team.score += points;
            r.msg = g.M('msg.lingoSolved', { team: team.name, n: points });
            g.tv({ s: 'fanfare' });
            members.forEach(p => g.fx(p, 'correct'));
          } else {
            g.tv({ s: marks.some(m => m === 'g') ? 'coin' : 'step' });
          }
        } else {
          r.msg = g.M('msg.lingoTimeUp', { team: team.name });
          g.tv({ s: 'boo' });
        }
        lingo.turnId = null;
        lingo.draft = [];
        g.push();
        await g.sleep(guess ? 1800 : 1200);
        ti = (ti + 1) % teams.length;
      }

      // Show the word, and what it means.
      lingo.reveal = { word: w[learn], tokens: word, solvedBy: solvedBy ? solvedBy.id : null };
      Object.assign(lingo, { turn: null, typer: null });
      if (!solvedBy) r.msg = g.M('msg.lingoNobody', { word: w[learn] });
      g.tv({ say: w[learn], lang: learn, delay: 300 });
      g.push();
      await g.sleep(3400);
    }
    for (const t of teams) for (const pid of t.members) r.mini.scores[pid] = t.score;
    return { scores: r.mini.scores };
  },
};

module.exports.mark = mark;

// ----- For the automated test (scripts/bots.js) -----
module.exports.test = {
  // When it's my turn to type, send a guess key by key (right about half the time).
  play(st, me, tap) {
    const lg = st.phase === 'lingo' && st.mini.lingo;
    if (!lg || lg.typer !== me.pid || !lg.turnId || !lg.word || !lg.word.secret || me.lingoSent === lg.turnId) return;
    me.lingoSent = lg.turnId;
    const word = lg.word.secret.slice();
    if (Math.random() < 0.5) for (const k of [1, 3]) word[k] = 'abcdefghijklmnoprstuvwz'[Math.floor(Math.random() * 23)];
    word.slice(1).concat('enter').forEach((k, n) => setTimeout(() => tap({ id: lg.turnId, key: k }), 120 * (n + 1)));
  },
  check(s, seen, fail) {
    const lg = s.phase === 'lingo' && s.mini.lingo;
    if (!lg) return;
    for (const row of lg.rows) if (row.tokens.length !== 5 || row.marks.length !== 5) fail('a row without 5 letters');
    if (lg.reveal && lg.reveal.solvedBy) seen.solved = true;
  },
  done(seen, fail) { if (!seen.solved) fail('nobody ever solved a word'); },
};
