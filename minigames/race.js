'use strict';
// Fietsrace (bike race): the players are split into two teams, balanced by level, and each team rides a
// bike along a canal on the TV. Each phone keeps showing a question at that player's own level: every
// right answer pedals the team's bike forward, a wrong one makes you wobble (you can't answer for a
// moment). First team across the finish wins; if time runs out, the team furthest ahead.
//
// Needs at least 2 players (one against one works fine). A smaller team isn't slower: each right answer counts for more, so 1 against 2
// is still fair. Answers count for learning progress, like questions on the board.

const LENGTH = 100;        // the track, in percent
const PER_PLAYER = 18;     // about this many right answers per player to finish
const SECONDS = 75;
const WOBBLE_MS = 1500;    // after a wrong answer, this long before the next question

module.exports = {
  id: 'race',
  msg: 'msg.miniRace',
  roles: { prompt: 'own', answers: 'learning', sides: true },
  music: 'mini',
  sides: true,
  minPlayers: 2, // one against one works too

  async run(g) {
    const { r, alive } = g;
    const teams = (r.mini.sides || []).map(t => ({ ...t, pos: 0 }));
    if (teams.length < 2) return { scores: r.mini.scores };
    const teamOf = pid => teams.find(t => t.members.includes(pid));
    const step = t => LENGTH / PER_PLAYER / Math.max(1, t.members.length); // smaller teams pedal harder
    const end = g.clock() + g.seconds(SECONDS);
    const race = r.mini.race = { teams, q: {}, wait: {}, last: {}, wobble: {}, winner: null };
    const secret = {}; // each player's question, with its answer (not sent to the phones)
    r.phase = 'race';
    r.msg = g.M('msg.raceGo');
    r.mini.left = Math.ceil((end - g.clock()) / 1000);

    function ask(p) {
      const q = g.makeQuestion(p, { ctx: 'race' });
      q.id = g.id(4);
      q.sent = g.clock();
      secret[p.id] = q;
      race.q[p.id] = { id: q.id, prompt: q.prompt, options: q.options, from: q.from, to: q.to, learning: q.learning };
      if (process.env.DP_TEST) race.q[p.id].answer = q.options.indexOf(q.answer); // only for the automated test
      delete race.wait[p.id];
    }
    for (const p of g.players()) if (teamOf(p.id)) ask(p);
    g.push();

    await g.taps({
      until: end,
      onTick() {
        // Wobbling players get their next question once the wobble is over.
        let changed = false;
        for (const [pid, until] of Object.entries(race.wait)) {
          if (g.clock() >= until) { const p = g.players().find(x => x.id === pid); if (p) { ask(p); changed = true; } }
        }
        if (changed) g.push();
      },
      onTap(p, o, stop) {
        const q = secret[p.id], t = teamOf(p.id);
        if (!q || !t || o.id !== q.id || race.wait[p.id] || typeof o.i !== 'number') return;
        const correct = q.options[o.i] === q.answer;
        g.learnt(p, q, correct, g.clock() - q.sent);
        delete secret[p.id];
        if (correct) {
          t.pos = Math.min(LENGTH, t.pos + step(t));
          race.last[p.id] = { ok: true, at: Date.now() };
          g.fx(p, 'step');
          if (t.pos >= LENGTH) {
            race.winner = t.id;
            g.tv({ s: 'fanfare' });
            g.push();
            return stop();
          }
          ask(p);
        } else {
          race.last[p.id] = { ok: false, at: Date.now(), answer: q.answer };
          race.wobble[t.id] = Date.now();
          race.wait[p.id] = g.clock() + WOBBLE_MS / g.SPEED;
          delete race.q[p.id];
          g.fx(p, 'wrong');
        }
        g.push();
      },
    });
    if (!alive()) return null;
    // Out of time: the team furthest ahead wins (a tie if they're level).
    if (!race.winner) {
      const best = Math.max(...teams.map(t => t.pos));
      const leaders = teams.filter(t => t.pos === best);
      race.winner = leaders.length === 1 ? leaders[0].id : 'tie';
      g.tv({ s: leaders.length === 1 ? 'fanfare' : 'whistle' });
    }
    race.q = {};
    r.msg = race.winner === 'tie' ? g.M('msg.raceTie') : g.M('msg.raceWins', { team: teams.find(t => t.id === race.winner).name });
    g.push();
    await g.sleep(2800);
    // Everyone scores their team's distance, so the winning team shares first place.
    for (const t of teams) for (const pid of t.members) r.mini.scores[pid] = Math.round(t.pos);
    return { scores: r.mini.scores };
  },
};

// ----- For the automated test (scripts/bots.js) -----
module.exports.test = {
  // Answer my question after a moment, usually right.
  play(st, me, tap) {
    const rc = st.phase === 'race' && st.mini.race;
    const q = rc && !rc.winner && rc.q[me.pid];
    if (!q || me.raceSent === q.id) return;
    me.raceSent = q.id;
    const i = Math.random() < 0.8 ? q.answer : (q.answer + 1) % q.options.length;
    setTimeout(() => tap({ id: q.id, i }), 300 + Math.random() * 500);
  },
  check(s, seen, fail) {
    if (s.phase === 'intro' && s.mini.type === 'race' && s.mini.sides) {
      const ids = s.mini.sides.flatMap(tm => tm.members);
      const sizes = s.mini.sides.map(tm => tm.members.length);
      if (new Set(ids).size !== ids.length) fail('a player is on two teams');
      if (Math.max(...sizes) - Math.min(...sizes) > 1) fail('teams are uneven: ' + sizes.join(' vs '));
      if (s.mini.sides.some(tm => !tm.name)) fail('a team has no name');
    }
    const rc = s.phase === 'race' && s.mini.race;
    if (!rc) return;
    if (rc.winner) seen.winner = rc.winner;
    if (rc.teams.some(tm => tm.pos < 0 || tm.pos > 100)) fail('a bike left the track');
  },
  done(seen, fail, log) { if (!seen.winner) fail('ended without a winner'); else log('Fietsrace winner: ' + seen.winner); },
};
