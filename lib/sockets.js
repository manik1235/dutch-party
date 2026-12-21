'use strict';
// What the TV (host:…) and the phones (p:…) can send, and what happens then. Every message is checked
// here: phones only ask; the game decides (lib/game.js).

const Progress = require('./progress');
const { id } = require('./util');
const { ANIMALS, SPEAKS, LEARNABLE, DIRS, ROUND_CHOICES } = require('./rules');
const { loadWords, saveProfiles, nameKey, profile, savedLevel, saveLevel, today, newSession, setPrefs } = require('./players');
const { clock, rooms, createRoom, push, M, fx, tv, resolve, cancelAll, isConnected, roomLearning, MINIGAME_IDS } = require('./rooms');
const { BOARDS, BOARD_IDS } = require('./boards');
const { sendQuestion, practiceNext, practiceAnswer } = require('./questions');
const { runGame, runMinigame, toLobby } = require('./game');
const MINIGAMES = require('../minigames');

module.exports = function connect(io, BUILD) {
  // Runs a message's handler so that a mistake in it (or a strange message) is logged, and doesn't stop
  // the game for everyone.
  const guarded = (ev, fn) => (...args) => {
    const oops = e => {
      console.error(`Handling ${ev} failed:`, e);
      const cb = args[args.length - 1];
      if (ev.startsWith('p:') && typeof cb === 'function') cb({ err: M('err.cantJoin') });
    };
    try { const out = fn(...args); if (out && typeof out.catch === 'function') out.catch(oops); } catch (e) { oops(e); }
  };
  io.on('connection', s => {
    const on = (ev, fn) => s.on(ev, guarded(ev, fn));
    s.emit('build', BUILD);
    const hostRoom = () => (s.data.host ? rooms.get(s.data.code) : null);
    const me = () => {
      const r = rooms.get(s.data.code);
      const p = r && r.players.find(x => x.id === s.data.pid);
      return p ? [r, p] : [null, null];
    };
    const reply = cb => (typeof cb === 'function' ? cb : () => {});

    on('host:create', (_, cb) => {
      const r = createRoom();
      s.join(r.code); s.join(r.code + ':tv');
      s.data = { code: r.code, host: true };
      reply(cb)({ code: r.code, hostKey: r.hostKey });
      push(r);
    });

    on('host:rejoin', (o, cb) => {
      const r = rooms.get(String((o && o.code) || '').toUpperCase());
      if (!r || r.hostKey !== (o && o.hostKey)) return reply(cb)({ ok: false });
      s.join(r.code); s.join(r.code + ':tv');
      s.data = { code: r.code, host: true };
      reply(cb)({ ok: true, code: r.code });
      push(r);
    });

    on('host:settings', o => {
      const r = hostRoom();
      if (!r || !o) return;
      // The TV's screen language is the room's common language; it can change at any time.
      if (SPEAKS.includes(o.common) && o.common !== r.common) { r.common = o.common; push(r); }
      if (r.phase !== 'lobby') return;
      if (ROUND_CHOICES.includes(+o.rounds)) r.settings.rounds = +o.rounds;
      if (BOARD_IDS.includes(o.board) || o.board === 'random') { r.settings.board = o.board; if (r.phase === 'lobby') r.board = BOARDS[o.board] || BOARDS.classic; }
      const dir = { nl: 'meaning', en: 'say' }[o.dir] || o.dir; // older TV pages sent 'nl' / 'en'
      if (DIRS.includes(dir)) r.settings.dir = dir;
      if (Array.isArray(o.minigames)) {
        const chosen = MINIGAME_IDS.filter(x => o.minigames.includes(x));
        r.settings.minigames = chosen; // none is fine too: then it's just the board
      }
      if (['shuffle', 'inorder'].includes(o.order)) r.settings.order = o.order;
      push(r);
    });

    // Minigame mode: play one minigame right away with whoever is in the lobby (see runMinigame()).
    on('host:play', id => {
      const r = hostRoom();
      const mg = MINIGAMES.find(m => m.id === id);
      if (!r || !mg || r.phase !== 'lobby') return;
      const here = r.players.filter(p => p.sock).length;
      if (here < (mg.minPlayers || 1)) return;
      if (mg.learning && !mg.learning.includes(roomLearning(r))) return;
      runMinigame(r, mg).catch(e => { console.error(e); toLobby(r); });
    });

    on('host:start', () => {
      const r = hostRoom();
      if (!r || r.phase !== 'lobby' || !r.players.length) return;
      runGame(r).catch(e => { console.error(e); toLobby(r); });
    });

    // "Say it again": the TV's speaker button, or a phone's. The running minigame decides what to say
    // (r.again), and it's rate-limited so a mashed button doesn't stutter.
    const again = r => {
      if (!r || r.paused || typeof r.again !== 'function' || Date.now() - (r.againAt || 0) < 1500) return;
      r.againAt = Date.now();
      r.again();
    };
    on('host:again', () => again(hostRoom()));
    on('p:again', () => { const [r] = me(); again(r); });

    on('host:skip', () => {
      const r = hostRoom();
      if (r && r.phase === 'intro' && r.mini && r.mini.ready) { r.players.forEach(p => { r.mini.ready[p.id] = true; }); return push(r); }
      if (r && typeof r.onSkip === 'function') return r.onSkip(); // a minigame waiting on everyone (see Vervoeg!)
      if (!r || !r.turn) return;
      resolve(r, 'roll:' + r.turn, true);
      resolve(r, 'star:' + r.turn, false);
      resolve(r, 'fork:' + r.turn, null); // a fork: a way at random
      resolve(r, 'pass:' + r.turn, 'no'); // the season pass: "no thanks"
    });

    // The TV finished saying something the game is waiting for (see speak() in lib/rooms.js).
    on('host:said', key => { const r = hostRoom(); if (r && typeof key === 'string' && key.startsWith('said:')) resolve(r, key, true); });
    on('host:lobby', () => { const r = hostRoom(); if (r) toLobby(r); });

    // Pausing, from the TV or any phone. Each sends the state it wants (on: pause, off: carry on), not a
    // toggle, so two people pressing Pause at once both just pause. A change also can't be undone for
    // a moment (PAUSE_SETTLE), so a second tap a moment later doesn't flip it straight back.
    const PAUSE_SETTLE = 1200;
    function setPause(r, on) {
      if (!r || ['lobby', 'end'].includes(r.phase)) return;
      if (Date.now() - (r.pauseChangedAt || 0) < PAUSE_SETTLE) return;
      if (on && !r.paused) {
        r.paused = true; r.pausedAt = Date.now();
      } else if (!on && r.paused) {
        r.pausedTotal += Date.now() - r.pausedAt;
        r.paused = false; r.pausedAt = 0;
        // Phones get their question again with the time that was left.
        r.players.forEach(p => { if (p.q) sendQuestion(r, p); });
      } else return;
      r.pauseChangedAt = Date.now();
      push(r);
    }
    on('host:pause', on => setPause(hostRoom(), !!on));
    on('p:pause', on => { const [r, p] = me(); if (p) setPause(r, !!on); });

    // The TV can remove anyone in the lobby, and players who have lost their connection during a game.
    on('host:kick', pid => {
      const r = hostRoom();
      if (!r) return;
      const p = r.players.find(x => x.id === pid);
      if (!p || (r.phase !== 'lobby' && p.sock)) return;
      if (p.sock) io.to(p.sock).emit('kicked');
      r.players = r.players.filter(x => x !== p);
      if (r.onLeave) r.onLeave(p); // a team game hands their tiles to someone else
      // Stop anything the game was waiting for from this player.
      Object.keys(r.waits).filter(k => k.endsWith(':' + p.id)).forEach(k => resolve(r, k, null));
      p.q = null;
      if (r.phase !== 'lobby' && !r.players.length) return toLobby(r);
      push(r);
    });

    on('p:join', (o, cb) => {
      cb = reply(cb); o = o || {};
      const r = rooms.get(String(o.code || '').trim().toUpperCase());
      if (!r) return cb({ err: M('err.noRoom') });
      const name = String(o.name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
      let p = o.pid && r.players.find(x => x.id === o.pid);
      if (!p && name) {
        const same = r.players.find(x => nameKey(x.name) === nameKey(name));
        if (same) {
          if (isConnected(same.sock)) return cb({ err: M('err.nameTaken', { name }) });
          p = same;
        }
      }
      if (!p) {
        if (!name) return cb({ err: M('err.noName') });
        if (r.players.length >= 8) return cb({ err: M('err.full') });
        const taken = r.players.map(x => x.animal);
        const animal = ANIMALS.includes(o.animal) && !taken.includes(o.animal) ? o.animal : ANIMALS.find(a => !taken.includes(a));
        profile(name); // creates the saved player on first join
        // Players can also join a game that has started: they get the starting coins and play from the next turn.
        const late = r.phase !== 'lobby';
        const learning = LEARNABLE.includes(o.learning) ? o.learning : LEARNABLE[0];
        p = { id: id(6), name, animal, level: savedLevel(name, learning), coins: late ? 5 : 0, stars: 0, pos: 0, recent: [], session: newSession(), sock: null, q: null, late, speaks: 'en', learning };
        r.players.push(p);
        saveProfiles();
      }
      if (p.sock && p.sock !== s.id) { const old = io.sockets.sockets.get(p.sock); if (old) old.leave(r.code); }
      setPrefs(p, o);
      p.sock = s.id;
      s.join(r.code);
      s.data = { code: r.code, pid: p.id };
      cb({ ok: true, pid: p.id, code: r.code });
      if (p.late) { p.late = false; r.msg = M('msg.joined', { name: p.name }); tv(r, { s: 'yay' }); setTimeout(() => fx(p, 'yourturn', 'fx.welcome'), 600); }
      push(r);
      if (p.q) sendQuestion(r, p);
    });

    on('p:update', o => {
      const [r, p] = me();
      if (!r || !o) return;
      setPrefs(p, o); // languages and accessibility settings can change at any time
      if (r.phase !== 'lobby') return push(r);
      if (ANIMALS.includes(o.animal) && !r.players.some(x => x !== p && x.animal === o.animal)) p.animal = o.animal;
      if (+o.level >= 1 && +o.level <= 5) { p.level = +o.level; saveLevel(p); }
      push(r);
    });

    on('p:ready', () => {
      const [r, p] = me();
      if (r && r.phase === 'intro' && r.mini && r.mini.ready && !r.mini.ready[p.id]) { r.mini.ready[p.id] = true; push(r); }
    });
    on('p:tile', o => { const [r, p] = me(); return r && !r.paused && r.tap ? r.tap(p, o) : null; });
    on('p:pass', v => { const [r, p] = me(); if (r && r.phase === 'pass' && r.pass && r.pass.pid === p.id && !r.pass.result) resolve(r, 'pass:' + p.id, v === 'buy' ? 'buy' : 'no'); });
    on('p:fork', to => { const [r, p] = me(); if (r && !r.paused && r.phase === 'fork' && r.fork && r.fork.pid === p.id) resolve(r, 'fork:' + p.id, +to); });
    on('p:roll', () => { const [r, p] = me(); if (r && !r.paused && r.phase === 'turn' && r.turn === p.id) resolve(r, 'roll:' + p.id, true); });
    on('p:star', buy => { const [r, p] = me(); if (r && !r.paused && r.phase === 'star' && r.turn === p.id) resolve(r, 'star:' + p.id, !!buy); });

    on('p:answer', o => {
      const [r, p] = me();
      if (!r || r.paused || !p.q || !o || o.id !== p.q.id) return;
      const q = p.q;
      p.q = null; p.answered = true;
      resolve(r, 'a:' + p.id, { correct: q.options[o.choice] === q.answer, ms: clock(r) - q.sent });
      if (q.ctx === 'listen' || q.ctx === 'duel') push(r); // the TV shows who has answered
    });

    // A player's learning progress, for the "My words" screen on their phone.
    on('p:progress', (o, cb) => {
      cb = reply(cb);
      const [r, p] = me();
      if (!p) return cb({ err: true });
      const words = r.words && r.words.length ? r.words : loadWords();
      const prof = profile(p.name);
      cb({ ...Progress.summary(words, Progress.bank(prof, p.learning), p.learning, p.speaks), lang: p.learning, streak: Progress.currentStreak(prof, today()), best: (prof.streak && prof.streak.best) || 0 });
    });

    // "Practise my tricky words" (see practiceNext() in lib/questions.js). Not while a game question is open.
    on('p:practice', (o, cb) => {
      cb = reply(cb);
      const [r, p] = me();
      if (!p) return cb({ err: true });
      if (p.q) return cb({ busy: true });
      cb(practiceNext(r, p, !!(o && o.start)));
    });
    on('p:practiceAnswer', (o, cb) => {
      cb = reply(cb);
      const [r, p] = me();
      if (!p) return cb({ err: true });
      cb(practiceAnswer(r, p, o));
    });

    on('p:leave', () => {
      const [r, p] = me();
      if (!r || r.phase !== 'lobby') return;
      r.players = r.players.filter(x => x !== p);
      s.leave(r.code);
      s.data = {};
      push(r);
    });

    on('disconnect', () => {
      const [r, p] = me();
      if (r && p.sock === s.id) { p.sock = null; push(r); }
    });

    s.data = s.data || {};
  });

  // Forget rooms nobody has touched for 3 hours.
  setInterval(() => {
    for (const [code, r] of rooms) {
      const empty = !(io.sockets.adapter.rooms.get(code) || new Set()).size;
      if (empty && Date.now() - r.last > 3 * 3600 * 1000) { r.gen++; cancelAll(r); rooms.delete(code); }
    }
  }, 10 * 60 * 1000).unref();
};
