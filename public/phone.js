{
const sock = io();
const $ = id => document.getElementById(id);
// Reload when the game's code has changed since this page was loaded (see BUILD in server.js).
let build = null;
sock.on('build', b => { if (build && b !== build) location.reload(); build = b; });
const t = I18N.t;
const lang = code => t('lang.' + code);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
};
const canVib = 'vibrate' in navigator;
// Who this phone is in the game. Kept per browser tab (sessionStorage), so two tabs in one browser stay
// two different players through reloads. If it's lost, rejoining with the same name gets the player back.
const tab = {
  get(k, d) { try { const v = sessionStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } },
};
let me = tab.get('dp-me', null);              // { code, pid, name }
// This phone's settings. more = extra answer time in percent; words = show words in listening games;
// big / hc / still = large text, high contrast, less movement.
const opts = Object.assign({ snd: true, vib: true, say: false, more: 0, words: false, big: false, hc: false, still: false }, store.get('dp-opts', {}));
function applyLook() {
  document.body.classList.toggle('big', !!opts.big);
  document.body.classList.toggle('hc', !!opts.hc);
  document.body.classList.toggle('still', !!opts.still || matchMedia('(prefers-reduced-motion: reduce)').matches);
}
applyLook();
let st = null;
let curQ = null;      // the question on screen
let nextQ = null;     // a question that arrived while feedback was showing
let feedbackUntil = 0;
let rolled = false;

SFX.enabled = opts.snd;
const params = new URLSearchParams(location.search);

// ----- language of this phone -----
// Each phone shows the game in its own player's language.
let textReady = false;
// Two separate choices: the language this player speaks (used for this phone's menus and, later, for
// meanings) and the language they're learning. Both are sent to the server.
let learning = store.get('dp-learn', 'nl');
let learnable = ['nl'];
function fillLearning() {
  if (!learnable.includes(learning)) learning = learnable[0];
  const html = learnable.map(c => `<option value="${c}"${c === learning ? ' selected' : ''}>${esc(t('lang.' + c))}</option>`).join('');
  ['jlearn', 'o-learn'].forEach(id => { $(id).innerHTML = html; });
}
// Everything the server needs to know about this player's choices.
const prefs = () => ({ speaks: I18N.lang, learning, more: opts.more });
I18N.init(store.get('dp-lang', 'en')).then(code => {
  textReady = true;
  ['jlang', 'o-lang'].forEach(id => { $(id).innerHTML = I18N.options(code); });
  fillLearning();
  applyStatic();
  if (st) render();
});
fetch('/config.json').then(r => r.json()).then(c => { if (Array.isArray(c.learning) && c.learning.length) { learnable = c.learning; if (textReady) fillLearning(); } }).catch(() => {});
function setLearning(code) {
  learning = code;
  store.set('dp-learn', code);
  applyStatic();
  ['jlearn', 'o-learn'].forEach(id => { $(id).value = code; });
  if (me) sock.emit('p:update', prefs());
}
$('jlearn').onchange = () => setLearning($('jlearn').value);
$('o-learn').onchange = () => setLearning($('o-learn').value);
function setLang(code) {
  store.set('dp-lang', code);
  I18N.use(code).then(() => {
    ['jlang', 'o-lang'].forEach(id => { $(id).value = code; });
    fillLearning();
    applyStatic();
    if (me) sock.emit('p:update', prefs());
    if (curQ) { const a = document.querySelector('#main .ask'); if (a) a.textContent = askText(curQ); }
    if (st) render();
  });
}
$('jlang').onchange = () => setLang($('jlang').value);
$('o-lang').onchange = () => setLang($('o-lang').value);
// Text in the page itself that has a placeholder like {lang}.
function applyStatic() {
  $('o-say-l').textContent = t('ph.say', { lang: lang(learning) });
  $('o-say-h').textContent = t('ph.sayHint', { lang: lang(learning) });
}

// ----- joining -----
function showJoin(err) {
  $('play').hidden = true; $('join').hidden = false;
  if (!$('code').value) $('code').value = (params.get('room') || (me && me.code) || '').toUpperCase();
  if (!$('name').value) $('name').value = store.get('dp-name', '');
  $('jerr').textContent = err ? I18N.msg(err) : '';
  if (!$('code').value) $('code').focus(); else if (!$('name').value) $('name').focus();
}
$('jf').onsubmit = e => {
  e.preventDefault();
  SFX.unlock();
  const code = $('code').value.trim().toUpperCase();
  const name = $('name').value.trim();
  if (!code || !name) return;
  $('jbtn').disabled = true;
  store.set('dp-name', name);
  const old = me && me.code === code ? me.pid : null;
  sock.emit('p:join', Object.assign({ code, name, pid: old, animal: store.get('dp-animal', '') }, prefs()), r => {
    $('jbtn').disabled = false;
    if (!r || r.err) { $('jerr').textContent = I18N.msg((r && r.err) || { k: 'err.cantJoin' }); return; }
    me = { code: r.code, pid: r.pid, name };
    tab.set('dp-me', me);
    if (params.get('room')) history.replaceState(null, '', '/');
    $('join').hidden = true; $('play').hidden = false;
  });
};
function rejoin() {
  if (!me) return showJoin();
  if (params.get('room') && params.get('room').toUpperCase() !== me.code) return showJoin();
  sock.emit('p:join', Object.assign({ code: me.code, pid: me.pid, name: me.name }, prefs()), r => {
    if (!r || r.err) { me = null; tab.set('dp-me', null); showJoin(r && r.err); return; }
    $('join').hidden = true; $('play').hidden = false;
  });
}
sock.on('connect', rejoin);
sock.on('kicked', () => { me = null; tab.set('dp-me', null); st = null; showJoin({ k: 'err.kicked' }); });

// ----- sound, vibration and speech on this phone -----
const VIB = { coin: [35], bonus: [25, 40, 25], correct: [40, 50, 40], wrong: [220], lose: [120, 70, 120], yourturn: [90, 60, 90, 60, 160], star: [60, 40, 60, 40, 220], levelup: [30, 30, 30, 30, 30, 30, 200], dice: [20, 30, 20, 30, 20] };
function feel(s) {
  SFX.play(s);
  if (opts.vib && canVib && VIB[s]) { try { navigator.vibrate(VIB[s]); } catch (e) { /* */ } }
}
// Screen readers hear what changes, without the whole screen being read out again.
function announce(text) { if (text) { $('sr').textContent = ''; setTimeout(() => { $('sr').textContent = text; }, 50); } }
function toast(text) {
  if (!text) return;
  announce(text);
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = text;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 1900);
}
sock.on('fx', o => { feel(o.s); toast(o.m ? I18N.msg(o.m) : ''); });

// Browsers only allow sound after a tap, so offer one when it's still locked.
function checkSound() { $('snd').hidden = !(opts.snd && SFX.locked() && !$('play').hidden); }
$('snd').onclick = () => { SFX.unlock(); setTimeout(checkSound, 200); };
document.addEventListener('pointerdown', () => { SFX.unlock(); setTimeout(checkSound, 200); }, true);
setInterval(checkSound, 2000);

// Keep the screen awake during the game where the browser allows it.
let lock = null;
async function wake() { try { if ('wakeLock' in navigator && !lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => { lock = null; }; } } catch (e) { /* needs https */ } }
document.addEventListener('visibilitychange', wake);
document.addEventListener('pointerdown', wake, { once: true });

// ----- settings sheet -----
$('vibrow').hidden = !canVib;
function syncOpts() {
  ['snd', 'vib', 'say', 'words', 'big', 'hc', 'still'].forEach(k => { $('o-' + k).checked = !!opts[k]; });
  $('o-more').value = String(opts.more);
}
$('gear').onclick = () => { syncOpts(); $('leave').hidden = !st || st.phase !== 'lobby'; $('sheet').hidden = false; };
$('close').onclick = () => { $('sheet').hidden = true; };
$('sheet').onclick = e => { if (e.target === $('sheet')) $('sheet').hidden = true; };
['snd', 'vib', 'say', 'words', 'big', 'hc', 'still'].forEach(k => {
  $('o-' + k).onchange = () => {
    opts[k] = $('o-' + k).checked; store.set('dp-opts', opts); SFX.enabled = opts.snd;
    applyLook();
    if (k === 'snd' && opts.snd) { SFX.unlock(); SFX.play('coin'); }
    if (k === 'vib' && opts.vib && canVib) navigator.vibrate(60);
    if (k === 'say' && opts.say) Voice.say('Hallo!');
  };
});
$('o-more').onchange = () => {
  opts.more = +$('o-more').value; store.set('dp-opts', opts);
  if (me) sock.emit('p:update', prefs());
};
$('leave').onclick = () => { sock.emit('p:leave'); me = null; tab.set('dp-me', null); st = null; $('sheet').hidden = true; showJoin(); };

// ----- my words: learning progress -----
const wordList = (list, missed) => `<ul class="wl">${list.map(w => `<li><b lang="${esc(learnLang())}">${esc(w.word)}</b><span>${esc(w.meaning)}${missed && w.w ? ` <em>${esc(t('ph.missed', { n: w.w }))}</em>` : ''}</span></li>`).join('')}</ul>`;
const learnLang = () => { const p = mine(); return (p && p.learning) || 'nl'; };
function showWords() {
  $('wbody').innerHTML = '';
  $('wsheet').hidden = false;
  sock.emit('p:progress', null, d => {
    if (!d || d.err) return;
    const pct = d.core ? Math.round(d.coreKnown / d.core * 100) : 0;
    $('wbody').innerHTML = `
      <p class="streak">🔥 ${esc(t('ph.streak', { n: d.streak }))}${d.best > d.streak ? ` <small>${esc(t('ph.bestStreak', { n: d.best }))}</small>` : ''}</p>
      <div class="counts"><div class="k"><b>${d.known}</b><small>${esc(t('ph.knownCount'))}</small></div><div class="l"><b>${d.learning}</b><small>${esc(t('ph.learningCount'))}</small></div><div><b>${d.fresh}</b><small>${esc(t('ph.newCount'))}</small></div></div>
      ${d.core ? `<h4>${esc(t('ph.coreKnown', { n: d.coreKnown, total: d.core }))}</h4><div class="meter" role="img" aria-label="${pct}%"><i style="width:${pct}%"></i></div><p class="hint">${esc(t('ph.coreHint'))}</p>` : ''}
      <h4>${esc(t('ph.tricky'))}</h4>${d.tricky.length ? wordList(d.tricky, true) : `<p class="hint">${esc(t('ph.noTricky'))}</p>`}
      <h4>${esc(t('ph.recentLearned'))}</h4>${d.recent.length ? wordList(d.recent) : `<p class="hint">${esc(t('ph.noLearned'))}</p>`}`;
  });
}
$('mywords').onclick = showWords;
$('wclose').onclick = () => { $('wsheet').hidden = true; };
$('wsheet').onclick = e => { if (e.target === $('wsheet')) $('wsheet').hidden = true; };

// ----- game state -----
sock.on('state', s => {
  const was = st;
  st = s;
  if (!was || was.turn !== s.turn || was.phase !== s.phase) rolled = false;
  render();
});

function mine() { return st && me && st.players.find(p => p.id === me.pid); }
function player(id) { return st.players.find(p => p.id === id); }

let lastSaid = '';
function render() {
  const p = mine();
  if (!p || !textReady) return;
  $('pz').hidden = !st.paused;
  document.body.classList.toggle('paused', !!st.paused);
  $('who').innerHTML = `${face(p.animal, 40)}<div><b>${esc(p.name)}</b><small>${esc(t('level.' + p.level))}</small></div>`;
  $('nums').innerHTML = st.phase === 'lobby' ? '' : `<span class="s">★ ${p.stars}</span><span class="c">● ${p.coins}</span>`;
  if (curQ) return; // the question screen draws itself
  if (st.phase === 'tiles') { drawCrossing(); return; }
  if (st.phase === 'cook') { drawKitchen(); return; }
  if (st.phase === 'rain' && st.mini.rain) { drawRain(); return; }
  if (st.phase === 'race' && st.mini.race) { drawRace(); return; }
  if (st.phase === 'lingo' && st.mini.lingo && st.mini.lingo.word) { drawLingo(); return; }
  if (st.phase === 'draw' && st.mini.draw && st.mini.draw.id) { drawDraw(); return; }
  if (st.phase === 'echo' && st.mini.echo && !st.mini.echo.reveal) { drawEcho(); return; }
  const html = screen(p);
  if (html !== $('main').dataset.h) { $('main').innerHTML = html; $('main').dataset.h = html; }
  const key = [st.phase, st.turn, !!st.reveal, st.paused].join('|');
  if (key !== lastSaid) {
    lastSaid = key;
    const h = st.paused ? $('pz').querySelector('h2') : $('main').querySelector('h2');
    if (h) announce(h.textContent);
  }
}

function screen(p) {
  const s = st;
  const who = player(s.turn);
  const mineTurn = who && who.id === p.id;
  const e = (k, prm) => esc(t(k, prm));
  switch (s.phase) {
    case 'lobby': {
      const taken = s.players.filter(x => x.id !== p.id).map(x => x.animal);
      return `<h2>${e('ph.in')}</h2><p>${e('ph.pick')}</p>
        <div class="animals">${ANIMAL_IDS.map(a => `<button data-animal="${a}" aria-pressed="${a === p.animal}"${taken.includes(a) ? ' disabled' : ''}>${face(a, 54)}${esc(ANIMALS[a].name)}</button>`).join('')}</div>
        <div class="lvl"><button data-lvl="-1" aria-label="${e('ph.easier')}"${p.level <= 1 ? ' disabled' : ''}>−</button><div><b>${e('ph.levelLine', { n: p.level, name: t('level.' + p.level) })}</b><small>${e('level.info.' + p.level)}</small></div><button data-lvl="1" aria-label="${e('ph.harder')}"${p.level >= 5 ? ' disabled' : ''}>+</button></div>
        <p>${e('ph.levelRule')}</p>`;
    }
    case 'turn':
      if (mineTurn) return `<h2>${e('ph.yourTurn')}</h2><button class="btn roll" id="roll"${rolled ? ' disabled' : ''}>${e('ph.roll')}</button>`;
      return `${who ? face(who.animal, 110) : ''}<h2>${e('turn.of', { name: who ? who.name : '' })}</h2><p>${e('ph.watchTv')}</p>`;
    case 'moving':
      return `<div class="dice">${s.dice}</div><h2>${mineTurn ? e('ph.youRolled', { n: s.dice }) : e('msg.rolled', { name: who ? who.name : '', n: s.dice })}</h2>`;
    case 'pass': {
      // The Gouden Klomp Pass (a joke, see the server): buttons for the player it's offered to.
      const c = s.pass || {};
      if (c.result) return `<h2>${e(c.result === 'buy' ? 'pass.declined' : 'pass.wise')}</h2><p>${e('pass.free')}</p>`;
      if (c.pid !== p.id) return `<h2>${e('pass.considering', { name: who ? who.name : '' })}</h2>`;
      return `<h2>🥇 ${e('pass.title')}</h2><p><s>€ 99,99</s> <b>€ 49,99</b></p>
        <button class="btn" data-pass="buy">${e('pass.buy')}</button><button class="btn sec" data-pass="no">${e('pass.no')}</button>`;
    }
    case 'fork': {
      // Choosing a way: big buttons with the way's Dutch name and what it means.
      const f = s.fork;
      if (!f || f.pid !== p.id) return `<h2>${e('msg.fork', { name: who ? who.name : '' })}</h2>`;
      return `<h2>${e('ph.chooseWay')}</h2>${f.options.map((o, k) => `<button class="btn way" data-way="${o.to}"><span lang="nl">${k + 1}. ${esc(o.nl)}</span><small>${esc(o[p.speaks] || o.en)}</small></button>`).join('')}`;
    }
    case 'star':
      if (mineTurn) return `<div class="dice">★</div><h2>${e('ph.buyStarQ', { n: s.starCost })}</h2><button class="btn" id="buy">${e('ph.buyStar')}</button><button class="btn sec" id="nobuy">${e('ph.notNow')}</button>`;
      return `<div class="dice">★</div><h2>${e('star.reached', { name: who ? who.name : '' })}</h2>`;
    case 'question':
      if (s.q && s.q.pid === p.id) return `<h2>${s.reveal ? e(s.reveal.correct ? 'ph.nice' : 'ph.nextTime') : e('ph.getReady')}</h2>`;
      return `${who ? face(who.animal, 90) : ''}<h2>${e('ph.answering', { name: who ? who.name : '' })}</h2><p>${e('ph.knowIt')}</p>`;
    case 'intro':
      // Each minigame has a title (mini.<id>.title) and a phone intro (ph.<id>Intro) in the locale files.
    {
      const ready = s.mini.ready || {};
      const btn = !s.mini.ready ? '' : ready[p.id]
        ? `<p>${e('ph.waitingOthers')}</p><p>${e('tv.readyCount', { n: s.players.filter(x => x.on && ready[x.id]).length, total: s.players.filter(x => x.on).length })}</p>`
        : '<button class="btn" id="ready">' + e('ph.ready') + '</button>';
      // Games with sides: which team you're on.
      const side = (s.mini.sides || []).find(tm => tm.members.includes(p.id));
      const team = side ? `<p class="myteam" style="--team:${side.colour}">${e('ph.yourTeam', { team: side.emblem + ' ' + side.name })}</p>` : '';
      return `<h3 class="ask">${e('mini.label')}</h3><h2>${e('mini.' + s.mini.type + '.title')}</h2>${team}<p class="intro">${e('ph.' + s.mini.type + 'Intro')}</p>${btn}`;
    }
    case 'tiles':
      return `<h2>${e('ph.waitTiles')}</h2>`;
    case 'listen':
      // The meaning in this player's own language when the word has it.
      return s.reveal ? `<h2>${e('ph.wordQuote', { word: s.reveal.word })}</h2><p>${e('ph.means', { meaning: (s.reveal.meanings && s.reveal.meanings[p.speaks]) || s.reveal.answer })}</p>` : `<h2>${e('ph.listenTv')}</h2>`;
    case 'echo':
      // After each word: what it was and what it means (during the word, drawEcho() draws the screen).
      return s.reveal ? `<h2>${e('ph.wordQuote', { word: s.reveal.word })}</h2><p>${e('ph.means', { meaning: (s.reveal.meanings && s.reveal.meanings[p.speaks]) || s.reveal.answer })}</p>` : '';
    case 'speed':
      return `<h2>${e('ph.left', { n: s.mini.left })}</h2><p>${e('ph.score', { n: s.mini.scores[p.id] || 0 })}</p>`;
    case 'miniend': {
      if (s.mini.teamResult) {
        const tr = s.mini.teamResult;
        return `<p>${e('mini.' + s.mini.type + '.title')}</p><div class="place">${tr.done}</div><h2>${tr.crossed ? e('tv.teamCrossed') : e(tr.unit || 'tv.teamIslands', { n: tr.done })}</h2><p>${tr.prize ? e('ph.teamPrize', { n: tr.prize }) : e('ph.teamNone')}</p>`;
      }
      const r = s.mini.result.find(x => x.id === p.id);
      return r ? `<p>${e('mini.label')}</p><div class="place">${esc(I18N.ordinal(r.place))}</div><h2>${e('ph.points', { n: r.score })}</h2><p>${r.prize ? e('ph.prize', { n: r.prize }) : e('ph.noPrize')}</p>` : '';
    }
    case 'end': {
      const r = s.ranking.find(x => x.id === p.id);
      if (!r) return '';
      // What you practised this game, and what to practise next.
      const sum = r.asked ? `<div class="sum"><p>${e('ph.practised', { n: r.asked, right: r.right })}</p>
        ${r.streak ? `<p class="streak">🔥 ${e('ph.streak', { n: r.streak })}</p>` : ''}
        ${r.learned.length ? `<h4>${e('ph.learnedNew')}</h4>${wordList(r.learned)}` : ''}
        ${r.missed.length ? `<h4>${e('ph.practiseThese')}</h4>${wordList(r.missed)}` : ''}</div>` : '';
      return `<p>${e('ph.gameOver')}</p><div class="place">${esc(I18N.ordinal(r.place))}</div><h2>${e(r.place === 1 ? 'ph.youWin' : 'ph.wellPlayed')}</h2><p>★ ${p.stars} · ● ${p.coins}</p>${sum}`;
    }
    default: return '';
  }
}

$('main').onclick = e => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.id === 'ready') { b.disabled = true; sock.emit('p:ready'); return; }
  if (b.id === 'roll') { rolled = true; b.disabled = true; sock.emit('p:roll'); return; }
  if (b.id === 'buy') { b.disabled = true; sock.emit('p:star', true); return; }
  if (b.id === 'nobuy') { b.disabled = true; sock.emit('p:star', false); return; }
  if (b.dataset.pass) { document.querySelectorAll('[data-pass]').forEach(x => { x.disabled = true; }); sock.emit('p:pass', b.dataset.pass); return; }
  if (b.dataset.way) { document.querySelectorAll('[data-way]').forEach(x => { x.disabled = true; }); sock.emit('p:fork', +b.dataset.way); return; }
  if (b.dataset.animal) { store.set('dp-animal', b.dataset.animal); sock.emit('p:update', { animal: b.dataset.animal }); return; }
  if (b.dataset.lvl) { const p = mine(); sock.emit('p:update', { level: p.level + +b.dataset.lvl }); return; }
  if (b.dataset.opt != null && curQ && curQ.chosen == null) {
    curQ.chosen = +b.dataset.opt;
    b.classList.add('pick');
    document.querySelectorAll('.opt').forEach(o => { o.disabled = true; });
    sock.emit('p:answer', { id: curQ.id, choice: curQ.chosen });
  }
};

// ----- questions -----
// ----- team crossing: everyone sees every piece and who picked what -----
// Pick the piece you think comes next; tap it again to change your mind. When everyone has picked the
// same one, it drops into the bridge on the TV.
function drawCrossing() {
  const c = st.mini.cross;
  const p = mine();
  if (!c || !c.item || !c.pieces.length) { $('main').dataset.cross = ''; $('main').innerHTML = `<h2>${esc(t('ph.waitTiles'))}</h2>`; return; }
  const words = c.kind === 'words';
  const show = v => esc(words ? v : v.toUpperCase());
  // The buttons are built once per step (and when a piece sinks), so they don't jump while tapping.
  const key = c.stepId + ':' + c.pieces.map(x => x.sunk ? 1 : 0).join('');
  if ($('main').dataset.cross !== key) {
    $('main').dataset.cross = key;
    $('main').dataset.cook = '';
    $('main').dataset.h = '';
    $('main').innerHTML = `<p class="ask">${esc(t('tv.clue'))}</p><div class="prompt sm" id="tclue"></div><div class="tslots" id="tslots"></div>
      <p class="danger" id="tdanger" role="alert"></p>
      <p class="ask">${esc(t(words ? 'tv.pickWord' : 'tv.pickLetter'))}</p>
      <div class="pieces${words ? ' w' : ''}">${c.pieces.filter(x => !x.sunk).map(x => `<button class="piece" data-piece="${x.i}"><b>${show(x.label)}</b><span class="pk"></span></button>`).join('')}</div>
      <p class="xstat" id="tstat" aria-live="polite"></p>`;
    announce(t(words ? 'tv.pickWord' : 'tv.pickLetter'));
  }
  $('tclue').textContent = (c.item.clues && c.item.clues[p.speaks]) || c.item.clue;
  $('tslots').innerHTML = Array.from({ length: c.item.slots }, (_, i) => `<span>${c.item.filled[i] != null ? show(c.item.filled[i]) : '·'}</span>`).join(words ? ' ' : '');
  $('tdanger').textContent = c.chances < c.maxChances ? '⚠ ' + t('tv.careful', { n: c.chances }) : '';
  // Who picked what: faces on each piece, and this player's pick highlighted.
  document.querySelectorAll('#main [data-piece]').forEach(b => {
    const i = +b.dataset.piece;
    const who = Object.keys(c.picks).filter(id => c.picks[id] === i).map(id => st.players.find(x => x.id === id)).filter(Boolean);
    b.querySelector('.pk').innerHTML = who.map(x => face(x.animal, 30)).join('');
    b.setAttribute('aria-pressed', c.picks[p.id] === i);
    b.disabled = !!c.landing;
  });
  const waiting = st.players.filter(x => x.on && c.picks[x.id] == null).map(x => x.name);
  $('tstat').textContent = c.agreeing || c.landing ? t('tv.agree')
    : c.picks[p.id] != null ? (waiting.length ? t('tv.waitingFor', { names: waiting.join(', ') }) : t('ph.yourPick'))
      : '';
}
// ----- Echo: spell the word you hear -----
// The letter buttons are built once per word; taps only change which are used and what's in the slots.
function drawEcho() {
  const c = st.mini.echo, p = mine();
  const tiles = c.tiles[p.id];
  if (!tiles) { $('main').dataset.echo = ''; $('main').innerHTML = `<h2>${esc(t('ph.listenTv'))}</h2>`; return; }
  const up = x => esc(x.toUpperCase());
  if ($('main').dataset.echo !== c.id) {
    $('main').dataset.echo = c.id;
    $('main').dataset.cross = ''; $('main').dataset.cook = '';
    $('main').innerHTML = `<p class="ask">${esc(t('tv.word', { i: st.mini.i, n: st.mini.n }))} · ${esc(t('ph.echoSpell'))}</p>
      ${c.hints[p.id] ? `<p class="ehint">${esc(t('ph.echoHint', { meaning: c.hints[p.id] }))}</p>` : ''}
      <div class="eslots" id="eslots" aria-live="polite"></div>
      <div class="etiles">${tiles.map((x, i) => `<button class="etile" data-tile="${i}" lang="${esc(st.learning)}">${up(x)}</button>`).join('')}</div>
      <button class="btn sec ehear" id="ehear" type="button">🔊 ${esc(t('ph.hearAgain'))}</button>
      <div class="eact"><button class="btn sec" id="eundo" type="button">⌫ ${esc(t('ph.echoUndo'))}</button><button class="btn sec" id="eclear" type="button">${esc(t('ph.echoClear'))}</button></div>
      <p class="xstat" id="estat" aria-live="polite"></p>`;
    announce(t('ph.echoSpell'));
  }
  const built = c.built[p.id] || [];
  const done = c.done[p.id];
  const placed = built.filter(x => x != null).length;
  const full = placed === c.slots;
  // Slots are buttons: tap a placed letter to take it out; the next letter fills the first gap.
  $('eslots').innerHTML = Array.from({ length: c.slots }, (_, i) => {
    const has = built[i] != null;
    return `<button type="button" class="eslot${done ? ' ok' : full ? ' bad' : ''}" data-slot="${i}"${has && !done ? '' : ' disabled'}${has ? ` aria-label="${esc(t('ph.echoRemove', { letter: tiles[built[i]].toUpperCase() }))}"` : ''}>${has ? up(tiles[built[i]]) : ''}</button>`;
  }).join('');
  document.querySelectorAll('#main [data-tile]').forEach(b => { b.disabled = !!done || built.includes(+b.dataset.tile); });
  $('eundo').disabled = $('eclear').disabled = !!done || !placed;
  $('estat').textContent = done ? t('ph.echoRight', { place: I18N.ordinal(done.place) }) : full ? t('ph.echoNotQuite') : '';
}

// ----- Teken het: draw (if it's your turn) or guess -----
const PENS = ['#1b1f3b', '#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8d6e63'];
let pen = { c: PENS[0], w: 10 };
function drawDraw() {
  const c = st.mini.draw, p = mine();
  const me2 = p.id === c.drawer;
  const key = c.id + ':' + (me2 ? 'draw' : 'guess') + ':' + (c.reveal ? 'rv' : '') + ':' + (c.guesses[p.id] ? 'g' : '');
  if ($('main').dataset.draw === key) return;
  $('main').dataset.draw = key;
  ['cross', 'cook', 'echo', 'rain', 'race', 'lingo'].forEach(k => { $('main').dataset[k] = ''; });
  const side = c.teams.find(tm => tm.members.includes(p.id));
  const head = side ? `<p class="myteam" style="--team:${side.colour}">${esc(side.emblem + ' ' + side.name)}</p>` : '';
  if (c.reveal) {
    const mine2 = c.guesses[p.id];
    const res = me2 ? '' : mine2 ? (mine2.right ? `<p class="dres ok">✓ ${esc(t('ph.drawRight'))}</p>` : `<p class="dres no">✗ ${esc(t('ph.drawWrong'))}</p>`) : '';
    $('main').innerHTML = `${head}<div class="dbig">${c.reveal.img}</div><h2 lang="${esc(st.learning)}">${esc(c.reveal.text)}</h2><p>= ${esc(c.reveal.meanings[p.speaks] || c.reveal.meaning)}</p>${res}`;
    return;
  }
  if (!me2) {
    const drawer = st.players.find(x => x.id === c.drawer);
    if (c.guesses[p.id]) { $('main').innerHTML = `${head}<h2>${esc(t('ph.drawSent'))}</h2><p>${esc(t('ph.drawWait'))}</p>`; return; }
    $('main').innerHTML = `${head}<p class="ask">${esc(t('ph.drawGuess', { name: drawer ? drawer.name : '' }))}</p>
      <div class="opts">${c.options.map((o, i) => `<button class="opt" data-guess="${i}" lang="${esc(st.learning)}">${esc(o)}</button>`).join('')}</div>`;
    return;
  }
  // The drawer: the word, a square canvas, and the pens.
  const w = c.word || {};
  $('main').innerHTML = `<div class="dword"><span>${w.img || ''}</span><div><small>${esc(t('ph.drawThis'))}</small><b lang="${esc(st.learning)}">${esc(w.text || '')}</b><small>= ${esc((w.meanings || {})[p.speaks] || (w.meanings || {}).en || '')}</small></div></div>
    <canvas id="pad" aria-label="${esc(t('ph.drawThis'))}"></canvas>
    <div class="pens">${PENS.map(col => `<button class="penc${col === pen.c ? ' on' : ''}" data-pen="${col}" style="background:${col}" aria-label="${col}"></button>`).join('')}
      <button class="penw${pen.w === 10 ? ' on' : ''}" data-w="10" aria-label="thin">●</button><button class="penw big${pen.w === 26 ? ' on' : ''}" data-w="26" aria-label="thick">●</button></div>
    <div class="eact"><button class="btn sec" id="dundo" type="button">↶ ${esc(t('ph.drawUndo'))}</button><button class="btn sec" id="dclear" type="button">${esc(t('ph.drawClear'))}</button></div>`;
  startPad(c.id);
}
// The drawing pad: strokes go to the TV in small pieces (about 20 a second), in 0-1000 coordinates.
function startPad(id) {
  const cv = $('pad'), dpr = window.devicePixelRatio || 1;
  const size = cv.getBoundingClientRect().width;
  cv.width = cv.height = Math.round(size * dpr);
  const g = cv.getContext('2d');
  g.lineCap = g.lineJoin = 'round';
  let stroke = null, sid = 0, buf = [], last = null;
  const send = ink => sock.emit('p:tile', { id, ink });
  const at = e => { const b = cv.getBoundingClientRect(); return [Math.round((e.clientX - b.left) / b.width * 1000), Math.round((e.clientY - b.top) / b.height * 1000)]; };
  const flush = () => { if (stroke && buf.length) { send({ s: stroke, c: pen.c, w: pen.w, pts: buf }); buf = []; } };
  const timer = setInterval(() => { if (!document.body.contains(cv)) return clearInterval(timer); flush(); }, 50);
  const strokes = []; // for redrawing after an undo
  const redraw = () => {
    g.clearRect(0, 0, cv.width, cv.height);
    for (const s2 of strokes) { g.strokeStyle = s2.c; g.lineWidth = s2.w * cv.width / 1000; g.beginPath(); s2.pts.forEach(([x, y], i) => (i ? g.lineTo : g.moveTo).call(g, x * cv.width / 1000, y * cv.width / 1000)); if (s2.pts.length === 1) g.lineTo(s2.pts[0][0] * cv.width / 1000 + .1, s2.pts[0][1] * cv.width / 1000); g.stroke(); }
  };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); cv.setPointerCapture(e.pointerId);
    stroke = ++sid + Math.random(); last = at(e); buf = [last];
    strokes.push({ c: pen.c, w: pen.w, pts: [last] }); redraw();
  });
  cv.addEventListener('pointermove', e => {
    if (!stroke) return;
    const pts = (e.getCoalescedEvents ? e.getCoalescedEvents() : [e]).map(at);
    for (const pt of pts) { if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 4) continue; buf.push(pt); strokes[strokes.length - 1].pts.push(pt); last = pt; }
    redraw();
  });
  const up = () => { flush(); stroke = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  $('main').querySelectorAll('[data-pen]').forEach(b => b.onclick = () => { pen.c = b.dataset.pen; $('main').querySelectorAll('[data-pen]').forEach(x => x.classList.toggle('on', x === b)); });
  $('main').querySelectorAll('[data-w]').forEach(b => b.onclick = () => { pen.w = +b.dataset.w; $('main').querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', x === b)); });
  $('dundo').onclick = () => { if (strokes.length) { strokes.pop(); redraw(); send({ undo: true }); } };
  $('dclear').onclick = () => { strokes.length = 0; redraw(); send({ clear: true }); };
}

// ----- Lingo: the board, and a keyboard for whoever types -----
const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
function drawLingo() {
  const c = st.mini.lingo, p = mine();
  const side = c.teams.find(tm => tm.members.includes(p.id));
  const up = x => esc(String(x).toUpperCase());
  const typing = c.typer === p.id && c.turnId;
  const key = (c.turnId || 'idle') + ':' + typing + ':' + c.rows.length + ':' + (c.reveal ? 1 : 0);
  if ($('main').dataset.lingo !== key) {
    $('main').dataset.lingo = key;
    ['cross', 'cook', 'echo', 'rain', 'race'].forEach(k => { $('main').dataset[k] = ''; });
    const clue = c.word.clues[p.speaks] || c.word.clues.en || '';
    const kb = typing ? `<div class="kb">${KEYS.map((row, i) => `<div class="kbr">${i === 2 ? '<button class="kk wide" data-key="enter" type="button">⏎</button>' : ''}${row.split('').map(k => `<button class="kk" data-key="${k}" type="button">${k.toUpperCase()}</button>`).join('')}${i === 1 ? '<button class="kk" data-key="ij" type="button">IJ</button>' : ''}${i === 2 ? '<button class="kk wide" data-key="back" type="button">⌫</button>' : ''}</div>`).join('')}</div>` : '';
    const team = c.teams.find(tm => tm.id === c.turn);
    const typer = c.typer && st.players.find(x => x.id === c.typer);
    const say = c.reveal ? '' : typing ? t('ph.lingoYouType') : typer && side && c.turn === side.id ? t('ph.lingoHelp', { name: typer.name }) : team ? t('ph.lingoOther', { team: team.name }) : '';
    $('main').innerHTML = `${side ? `<p class="myteam" style="--team:${side.colour}">${esc(side.emblem + ' ' + side.name)}</p>` : ''}
      <p class="ask">${esc(t('tv.clue'))}: <b>${esc(clue)}</b></p>
      <div class="lg" id="lg"></div><p class="xstat" id="lsay">${esc(say)}</p>${kb}`;
    if (typing) {
      $('main').querySelectorAll('[data-key]').forEach(b => b.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (st.mini.lingo.turnId) sock.emit('p:tile', { id: st.mini.lingo.turnId, key: b.dataset.key });
      }));
      announce(t('ph.lingoYouType'));
    }
  }
  // The board: earlier rows with their colours, then the row being typed.
  const rows = c.rows.map(r => `<div class="lgr">${r.tokens.map((x, j) => `<span class="${r.marks[j]}">${up(x)}</span>`).join('')}</div>`);
  if (c.reveal) rows.push(`<div class="lgr">${c.reveal.tokens.map(x => `<span class="g">${up(x)}</span>`).join('')}</div>`);
  else if (c.turn) rows.push(`<div class="lgr now">${Array.from({ length: 5 }, (_, j) => `<span>${c.draft[j] ? up(c.draft[j]) : ''}</span>`).join('')}</div>`);
  $('lg').innerHTML = rows.join('');
  // The keyboard shows what's known about each letter.
  $('main').querySelectorAll('.kk[data-key]').forEach(b => { const m = c.known[b.dataset.key]; b.className = 'kk' + (b.classList.contains('wide') ? ' wide' : '') + (m ? ' ' + m : ''); });
  const enter = $('main').querySelector('[data-key="enter"]');
  if (enter) enter.disabled = (c.draft || []).length !== 5;
}

// ----- Fietsrace: answer to pedal -----
// Your team at the top, then a question; a right answer pedals, a wrong one wobbles for a moment.
function drawRace() {
  const c = st.mini.race, p = mine();
  const side = c.teams.find(tm => tm.members.includes(p.id));
  if (!side) { $('main').dataset.race = ''; $('main').innerHTML = `<h2>${esc(t('ph.listenTv'))}</h2>`; return; }
  const q = c.q[p.id];
  const key = c.winner ? 'end' : q ? q.id : 'wait';
  if ($('main').dataset.race !== key) {
    $('main').dataset.race = key;
    $('main').dataset.cross = ''; $('main').dataset.cook = ''; $('main').dataset.echo = ''; $('main').dataset.rain = '';
    const head = `<p class="myteam" style="--team:${side.colour}">${esc(side.emblem + ' ' + side.name)} · ${Math.round(side.pos)}%</p>`;
    let body;
    if (c.winner) {
      const w = c.teams.find(tm => tm.id === c.winner);
      body = `<h2>${esc(w ? t('msg.raceWins', { team: w.name }) : t('msg.raceTie'))}</h2>`;
    } else if (q) {
      body = `<p class="ask">${esc(t('ph.racePedal'))}</p><div class="prompt" lang="${esc(q.from)}">${esc(q.prompt)}</div>
        <div class="opts">${q.options.map((o, i) => `<button class="opt" data-race="${i}" lang="${esc(q.to)}">${esc(o)}</button>`).join('')}</div>`;
    } else {
      const last = c.last[p.id];
      body = `<h2 class="wobbly">${esc(t('ph.raceWobble'))}</h2>${last && last.answer ? `<p>${esc(t('ph.raceWas', { answer: last.answer }))}</p>` : ''}`;
    }
    $('main').innerHTML = head + `<div id="rbody">${body}</div>`;
  }
  const h = $('main').querySelector('.myteam');
  if (h) h.textContent = side.emblem + ' ' + side.name + ' · ' + Math.round(side.pos) + '%';
}

// ----- Woordregen: your topic and one big button -----
let rainFlash = 0;
function drawRain() {
  const c = st.mini.rain, p = mine();
  const tp = c.topics[p.id];
  if (!tp) { $('main').dataset.rain = ''; $('main').innerHTML = `<h2>${esc(t('ph.listenTv'))}</h2>`; return; }
  if ($('main').dataset.rain !== c.id) {
    $('main').dataset.rain = c.id;
    $('main').dataset.cross = ''; $('main').dataset.cook = ''; $('main').dataset.echo = '';
    $('main').innerHTML = `<p class="ask">${esc(t('ph.rainTopic'))}</p><h2 class="rtopic">${esc(t('topic.' + tp))}</h2>
      <button class="rtap" id="rtap" type="button">${esc(t('ph.rainTap'))}</button>
      <p class="rfeed" id="rfeed" aria-live="polite"></p><p class="ask" id="rscore"></p>`;
    announce(t('ph.rainTopic') + ' ' + t('topic.' + tp));
    // pointerdown, not click: in a fast game every millisecond counts.
    $('rtap').addEventListener('pointerdown', e => { e.preventDefault(); if (!c.over) sock.emit('p:tile', { id: c.id }); });
    $('rtap').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sock.emit('p:tile', { id: c.id }); } });
  }
  const last = c.last[p.id];
  if (last && last.at !== rainFlash) {
    rainFlash = last.at;
    const f = $('rfeed');
    f.textContent = last.ok ? '✓ ' + last.text + (last.meaning && last.meaning !== last.text ? ' = ' + last.meaning : '') : '✗ ' + t('ph.rainMiss');
    f.className = 'rfeed ' + (last.ok ? 'ok' : 'no');
    const b = $('rtap'); b.classList.remove('ok', 'no'); void b.offsetWidth; b.classList.add(last.ok ? 'ok' : 'no');
  }
  $('rtap').disabled = !!c.over;
  $('rscore').textContent = t('ph.score', { n: st.mini.scores[p.id] || 0 });
}

// ----- Koken: this phone's ingredients -----
// Pictures only from level 3; levels 1 and 2 also see the name in their own language.
let cookFlash = 0;
function drawKitchen() {
  const c = st.mini.cook, p = mine();
  const hand = (c && c.hands[p.id]) || [];
  const named = p.level <= 2;
  const key = c && c.deal + ':' + named;
  if ($('main').dataset.cook !== key) {
    $('main').dataset.cross = '';
    $('main').dataset.cook = key || '';
    $('main').innerHTML = `<p class="ask">${esc(t('ph.cookLook'))}</p>
      <div class="hand">${hand.map((x, i) => { const name = x.names[p.speaks] || x.names.en || ''; return `<button class="ing" data-ing="${i}" aria-label="${esc(name)}"><span aria-hidden="true">${x.img}</span>${named ? `<small>${esc(name)}</small>` : ''}</button>`; }).join('')}</div>
      <p class="xstat" id="kstat" aria-live="polite"></p>`;
  }
  // A flash on the button you just tapped: green into the pot, red for a mess.
  const ev = c && c.event;
  if (ev && ev.by === p.id && ev.at !== cookFlash && (ev.type === 'in' || ev.type === 'wrong')) {
    cookFlash = ev.at;
    const b = [...document.querySelectorAll('#main [data-ing]')].find(x => x.querySelector('span').textContent === ev.img);
    if (b) { b.classList.remove('ok', 'no'); void b.offsetWidth; b.classList.add(ev.type === 'in' ? 'ok' : 'no'); }
  }
  const busy = ev && (ev.type === 'done' || ev.type === 'burnt') && Date.now() - ev.at < 2500;
  document.querySelectorAll('#main [data-ing]').forEach(b => { b.disabled = !!busy; });
  $('kstat').textContent = !ev ? '' : ev.type === 'done' ? t('tv.dishDone', { dish: ev.name }) : ev.type === 'burnt' ? t('tv.burnt') : ev.type === 'wrong' && ev.by === p.id ? t(ev.enough ? 'tv.tooMuch' : 'tv.mess') : '';
}

$('main').addEventListener('click', e => {
  const c = st && st.mini && st.mini.echo;
  if (c && st.phase === 'echo') {
    const tile = e.target.closest('[data-tile]');
    if (tile) { sock.emit('p:tile', { id: c.id, i: +tile.dataset.tile }); return; }
    if (e.target.closest('#ehear')) { sock.emit('p:again'); return; }
    const slot = e.target.closest('[data-slot]');
    if (slot) { sock.emit('p:tile', { id: c.id, slot: +slot.dataset.slot }); return; }
    if (e.target.closest('#eundo')) { sock.emit('p:tile', { id: c.id, undo: true }); return; }
    if (e.target.closest('#eclear')) { sock.emit('p:tile', { id: c.id, clear: true }); return; }
  }
  const gb = e.target.closest('[data-guess]');
  if (gb && st && st.mini && st.mini.draw && st.mini.draw.id) {
    document.querySelectorAll('[data-guess]').forEach(x => { x.disabled = true; });
    sock.emit('p:tile', { id: st.mini.draw.id, guess: +gb.dataset.guess });
    return;
  }
  const rb = e.target.closest('[data-race]');
  if (rb && st && st.mini && st.mini.race && st.mini.race.q[mine().id]) {
    document.querySelectorAll('[data-race]').forEach(x => { x.disabled = true; });
    sock.emit('p:tile', { id: st.mini.race.q[mine().id].id, i: +rb.dataset.race });
    return;
  }
  const k = e.target.closest('[data-ing]');
  if (k && st && st.mini && st.mini.cook) { sock.emit('p:tile', { id: st.mini.cook.deal, i: +k.dataset.ing }); return; }
  const b = e.target.closest('[data-piece]');
  if (!b || !st || !st.mini || !st.mini.cross) return;
  sock.emit('p:tile', { id: st.mini.cross.stepId, i: +b.dataset.piece });
});

sock.on('q', q => {
  q.recv = Date.now();
  // The same question sent again after a pause: just restart its timer with the time left.
  if (curQ && curQ.id === q.id) {
    const t = document.querySelector('#main .timer');
    if (t) t.innerHTML = `<i style="--from:${(q.ms / q.total).toFixed(3)};animation-duration:${q.ms}ms"></i>`;
    return;
  }
  if (nextQ && nextQ.id === q.id) { nextQ = q; return; }
  if (Date.now() < feedbackUntil) { nextQ = q; return; }
  showQ(q);
});

// "What does this mean in English?" when the prompt is in the language being learned, otherwise
// "How do you say this in Dutch?".
function askText(q) {
  if (q.ctx === 'listen') return t('q.listenAsk');
  return q.from === q.learning ? t('q.ask.meaning', { lang: lang(q.to) }) : t('q.ask.say', { lang: lang(q.to) });
}

function showQ(q) {
  q.ms = Math.max(300, q.ms - (Date.now() - q.recv));
  curQ = q; nextQ = null;
  const ask = askText(q);
  const two = q.options.length <= 4 && q.options.every(o => o.length <= 12);
  const showText = q.text || (opts.words && q.ctx === 'listen');
  $('main').dataset.h = '';
  $('main').innerHTML = `<p class="ask">${esc(ask)}</p>${showText ? `<div class="prompt">${esc(q.prompt)}</div>` : ''}
    <div class="timer"><i style="--from:${(q.ms / q.total).toFixed(3)};animation-duration:${q.ms}ms"></i></div>
    <div class="opts${two ? ' two' : ''}">${q.options.map((o, i) => `<button class="opt" data-opt="${i}">${esc(o)}</button>`).join('')}</div>
    <p class="feedback" id="fb" aria-live="assertive"></p>`;
  if (opts.say && q.word) Voice.say(q.word);
  announce(ask + (showText ? ' ' + q.prompt : ''));
  render();
}

sock.on('res', r => {
  if (!curQ || curQ.id !== r.id) return;
  const btns = [...document.querySelectorAll('.opt')];
  btns.forEach(b => {
    b.disabled = true;
    if (curQ.options[+b.dataset.opt] === r.answer) b.classList.add('right');
    else if (+b.dataset.opt === curQ.chosen) b.classList.add('wrong');
  });
  const fb = $('fb');
  if (fb) { fb.textContent = r.correct ? t('fb.right') : r.timeout ? t('fb.timeUp') : t('fb.wrong', { answer: r.answer }); fb.className = 'feedback ' + (r.correct ? 'ok' : 'bad'); }
  feel(r.correct ? 'correct' : 'wrong');
  announce((r.correct ? t('ph.sr.right') : t('ph.sr.wrong')) + '. ' + (fb ? fb.textContent : ''));
  if (opts.say && r.word && r.from !== r.learning) Voice.say(r.word); // say the answer once it's been given
  const hold = curQ.ctx === 'speed' ? (r.correct ? 500 : 1300) : 1600;
  feedbackUntil = Date.now() + hold;
  const id = curQ.id;
  setTimeout(() => {
    if (!curQ || curQ.id !== id) return;
    curQ = null;
    if (nextQ) showQ(nextQ); else render();
  }, hold);
});

// An old error ("No room with that code") goes away as soon as you start typing again.
['code', 'name'].forEach(id => $(id).addEventListener('input', () => { $('jerr').textContent = ''; }));
if (!me) showJoin();
}
