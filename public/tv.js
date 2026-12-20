{
const sock = io();
const $ = id => document.getElementById(id);
// Reload when the game's code has changed since this page was loaded (see BUILD in server.js).
let build = null;
sock.on('build', b => { if (build && b !== build) location.reload(); build = b; });
const t = I18N.t;
let st = null;
let started = false;
let publicUrl = '';
let host = null;
try { host = JSON.parse(localStorage.getItem('dp-host') || 'null'); } catch (e) { /* */ }

fetch('/config.json').then(r => r.json()).then(c => { publicUrl = c.publicUrl || ''; if (st) render(); }).catch(() => {});

// ----- screen language -----
// The TV shows the room's common language; each phone picks its own.
let savedLang = 'en';
try { savedLang = localStorage.getItem('dp-tv-lang') || 'en'; } catch (e) { /* */ }
let textReady = false;
I18N.init(savedLang).then(lang => {
  textReady = true;
  $('uilang').innerHTML = I18N.options(lang);
  applySound();
  fillVoices();
  if (st) render();
});
$('uilang').onchange = async () => {
  const code = $('uilang').value;
  try { localStorage.setItem('dp-tv-lang', code); } catch (e) { /* */ }
  await I18N.use(code);
  sendCommon();
  fillVoices();
  applySound();
  if (st) render();
};

// ----- connecting as the TV -----
// The TV's screen language is the room's common language: the server uses it for shared text like
// the meaning shown after the listening game.
const sendCommon = () => { if (textReady) sock.emit('host:settings', Object.assign({ common: I18N.lang }, gameSettings)); };
function create() {
  sock.emit('host:create', null, r => {
    host = r;
    try { localStorage.setItem('dp-host', JSON.stringify(r)); } catch (e) { /* */ }
    sendCommon();
  });
}
function join() {
  if (host) sock.emit('host:rejoin', host, r => { if (!r.ok) create(); else sendCommon(); });
  else create();
}
$('go').onclick = () => {
  SFX.unlock();
  Music.init();
  try { speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch (e) { /* */ }
  $('gate').hidden = true;
  started = true;
  join();
};
sock.on('connect', () => { if (started) join(); });
$('newroom').onclick = () => { host = null; create(); };

// ----- sounds and speech -----
let sayToken = 0;
async function say(text, repeat) {
  const n = ++sayToken;
  Voice.stop();
  Music.duck(true); // the music dips while the TV speaks
  await Voice.say(text);
  if (repeat && n === sayToken) { await new Promise(r => setTimeout(r, 1400)); if (n === sayToken) await Voice.say(text, 0.7); }
  if (n === sayToken) setTimeout(() => { if (n === sayToken) Music.duck(false); }, 400);
}
sock.on('tv', o => {
  if (!started) return;
  if (o.s) SFX.play(o.s);
  if (o.say) setTimeout(() => say(o.say, o.repeat), o.delay || 0);
});

// Voice names are long ("Microsoft Fenna Online (Natural) - Dutch (Netherlands)"), so show a short label.
function shortVoice(v) {
  let n = v.name
    .replace(/^(Microsoft|Apple|Google)\s+/i, m => (/google/i.test(m) ? 'Google ' : ''))
    .replace(/\s*[-–]\s*(Dutch|Nederlands|Flemish).*$/i, '')
    .replace(/\s*\((Dutch|Nederlands)[^)]*\)/i, '');
  const natural = /natural|neural|premium|enhanced/i.test(n);
  n = n.replace(/\s*Online/i, '').replace(/\s*\((Natural|Neural|Premium|Enhanced)\)/i, '').trim();
  const bits = [n || v.name];
  if (natural) bits.push(t('tv.voiceNatural'));
  if (/BE/i.test(v.lang.split(/[-_]/)[1] || '')) bits.push(t('tv.voiceFlemish'));
  return bits.join(' · ');
}
function fillVoices() {
  if (!textReady) return;
  const v = Voice.list();
  const cur = Voice.current;
  $('voice').innerHTML = v.length
    ? v.map(x => `<option value="${esc(x.name)}" title="${esc(x.name)}"${cur && x.name === cur.name ? ' selected' : ''}>${esc(shortVoice(x))}</option>`).join('')
    : `<option value="">${esc(t('tv.voiceNone'))}</option>`;
  $('voice').title = cur ? cur.name : '';
}
Voice.onchange = fillVoices;
$('voice').onchange = () => { Voice.choose($('voice').value); $('voice').title = $('voice').value; say('Hallo! Welkom bij het spel.'); };
$('testv').onclick = () => say('Hallo! Welkom bij het spel.');

// ----- volume -----
// Effects and voice volume, plus mute, kept on this TV.
let sound = { music: 50, fx: 80, voice: 100, mute: false };
try { sound = Object.assign(sound, JSON.parse(localStorage.getItem('dp-tv-sound') || '{}')); } catch (e) { /* */ }
function applySound() {
  SFX.volume = sound.mute ? 0 : sound.fx / 100;
  Music.volume = sound.mute ? 0 : sound.music / 100;
  $('vol-music').value = sound.music;
  Voice.volume = sound.mute ? 0 : sound.voice / 100;
  $('vol-fx').value = sound.fx;
  $('vol-voice').value = sound.voice;
  $('mute').textContent = t(sound.mute ? 'tv.unmute' : 'tv.mute');
  $('mute').setAttribute('aria-pressed', sound.mute);
  try { localStorage.setItem('dp-tv-sound', JSON.stringify(sound)); } catch (e) { /* */ }
}
$('vol-music').oninput = () => { sound.music = +$('vol-music').value; applySound(); };
$('vol-fx').oninput = () => { sound.fx = +$('vol-fx').value; applySound(); };
$('vol-fx').onchange = () => SFX.play('coin');
$('vol-voice').oninput = () => { sound.voice = +$('vol-voice').value; applySound(); };
$('vol-voice').onchange = () => say('Hallo!');
const toggleMute = () => { sound.mute = !sound.mute; if (sound.mute) Voice.stop(); applySound(); };
$('mute').onclick = toggleMute;
document.addEventListener('keydown', e => { if ((e.key === 'm' || e.key === 'M') && !e.target.closest('select,input')) toggleMute(); });

// ----- lobby controls -----
// Game settings are remembered on this TV and sent to every new room.
let gameSettings = {};
try { gameSettings = JSON.parse(localStorage.getItem('dp-tv-game') || '{}'); } catch (e) { /* */ }
function setGame(o) {
  Object.assign(gameSettings, o);
  try { localStorage.setItem('dp-tv-game', JSON.stringify(gameSettings)); } catch (e) { /* */ }
  sock.emit('host:settings', o);
}
$('rounds').onchange = () => setGame({ rounds: +$('rounds').value });
$('dir').onchange = () => setGame({ dir: $('dir').value });
$('order').onchange = () => setGame({ order: $('order').value });
// Minigame chooser: a panel with a checklist, opened from the Minigames field in the lobby.
// Tap to include or leave out; at least one stays chosen.
function showMinis(on) {
  $('miniov').hidden = !on;
  if (on) setTimeout(() => { const f = $('minis').querySelector('button'); if (f) f.focus(); }, 0);
}
$('minibtn').onclick = () => showMinis(true);
$('miniclose').onclick = () => showMinis(false);
$('miniov').onclick = e => { if (e.target === $('miniov')) showMinis(false); };
$('minis').onclick = e => {
  const b = e.target.closest('[data-mini]');
  if (!b || !st) return;
  const on = new Set(st.settings.minigames);
  on.has(b.dataset.mini) ? on.delete(b.dataset.mini) : on.add(b.dataset.mini);
  if (on.size) setGame({ minigames: st.minigames.map(m => m.id).filter(x => on.has(x)) });
};
$('start').onclick = () => sock.emit('host:start');
$('plist').onclick = e => { const b = e.target.closest('[data-kick]'); if (b) sock.emit('host:kick', b.dataset.kick); };
$('skip').onclick = () => sock.emit('host:skip');
const togglePause = () => { if (st && !['lobby', 'end'].includes(st.phase)) sock.emit('host:pause', !st.paused); };
$('pause').onclick = togglePause;
$('resume').onclick = togglePause;
document.addEventListener('keydown', e => {
  if ((e.key === 'p' || e.key === 'P' || e.key === ' ') && !covers.size && !e.target.closest('button,select,input')) { e.preventDefault(); togglePause(); }
});
let endArmed = 0;
$('end').onclick = () => {
  if (Date.now() - endArmed < 3000) { sock.emit('host:lobby'); $('end').textContent = t('tv.end'); return; }
  endArmed = Date.now();
  $('end').textContent = t('tv.endConfirm');
  setTimeout(() => { $('end').textContent = t('tv.end'); }, 3000);
};

sock.on('state', s => { st = s; render(); });

// Which music fits each part of the game. None during the listening game (the spoken word must be
// clear) or over the results and the end, which have their own fanfare.
const MUSIC = { lobby: 'lobby', turn: 'board', moving: 'board', star: 'board', question: 'board', intro: 'mini', speed: 'mini', tiles: 'mini' };

function render() {
  if (!st || !textReady) return;
  if (started) { Music.play(MUSIC[st.phase] || null); Music.pause(!!st.paused); }
  const lobby = st.phase === 'lobby';
  $('lobby').hidden = !lobby;
  if (!lobby) $('miniov').hidden = true;
  if (lobby) { showJoin(false); $('paused').hidden = true; document.body.classList.remove('paused'); tvPausedAt = 0; }
  $('game').hidden = lobby;
  lobby ? renderLobby() : renderGame();
}

function joinInfo() {
  const base = (publicUrl || location.origin).replace(/\/$/, '');
  return { url: base + '/?room=' + st.code, short: base.replace(/^https?:\/\//, '') };
}
function setQr(img, url) { if (img.dataset.u !== url) { img.src = '/qr.svg?t=' + encodeURIComponent(url); img.dataset.u = url; } }

// Panels that cover the board (Join, TV settings) pause a running game while any of them is open,
// and resume it when the last one closes, unless the game was already paused before.
const covers = new Set();
let coverPaused = false;
function cover(name, on) {
  const before = covers.size;
  on ? covers.add(name) : covers.delete(name);
  const running = st && st.phase !== 'lobby' && st.phase !== 'end';
  if (!before && covers.size && running && !st.paused) { coverPaused = true; sock.emit('host:pause', true); }
  if (before && !covers.size) { if (coverPaused && running) sock.emit('host:pause', false); coverPaused = false; }
}

// A full-screen QR code during the game, for latecomers and phones that need to rejoin.
function showJoin(on) {
  $('joinov').hidden = !on;
  cover('join', on);
  if (!on || !st) return;
  const j = joinInfo();
  setQr($('qr2'), j.url);
  $('code2').textContent = st.code;
  $('url2').textContent = t('tv.orGoTo', { url: j.short });
}
$('joinbtn').onclick = () => showJoin($('joinov').hidden);
$('joinclose').onclick = () => showJoin(false);

// TV settings: voice, screen language and volume. Opened from the lobby or during a game.
function showSettings(on) {
  $('setov').hidden = !on;
  cover('settings', on);
  if (on) { fillVoices(); applySound(); setTimeout(() => $('setclose').focus(), 0); }
}
$('setbtn').onclick = () => showSettings(true);
$('setbtn2').onclick = () => showSettings(true);
$('setclose').onclick = () => showSettings(false);
$('setov').onclick = e => { if (e.target === $('setov')) showSettings(false); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { showSettings(false); showJoin(false); showMinis(false); return; }
  if (!st || st.phase === 'lobby' || e.target.closest('select,input')) return;
  if (e.key === 'j' || e.key === 'J') showJoin($('joinov').hidden);
});

const lang = code => t('lang.' + code);
// The Questions setting. With everyone learning the same language and speaking the same one, it names them
// ("Dutch → English"); otherwise it describes them ("Learning language → own language").
function dirLabel(d) {
  if (d === 'mixed') return t('dir.mixed');
  const learn = [...new Set(st.players.map(p => p.learning))];
  const own = [...new Set(st.players.map(p => (p.speaks !== p.learning ? p.speaks : st.common)))];
  if (learn.length === 1 && own.length === 1 && learn[0] !== own[0]) {
    return d === 'meaning' ? t('dir.arrow', { from: lang(learn[0]), to: lang(own[0]) }) : t('dir.arrow', { from: lang(own[0]), to: lang(learn[0]) });
  }
  return t(d === 'meaning' ? 'dir.meaningAny' : 'dir.sayAny');
}
const levelLine = p => t('level.' + p.level) + (p.on ? '' : ' · ' + t('tv.offline'));

function renderLobby() {
  const j = joinInfo();
  $('code').textContent = st.code;
  setQr($('qr'), j.url);
  $('url').textContent = t('tv.orGoTo', { url: j.short });
  $('lhwarn').hidden = !!publicUrl || !/^(localhost|127\.|\[::1\])/.test(location.hostname);
  $('pcount').textContent = st.players.length ? t('tv.players', { n: st.players.length }) : t('tv.playersNone');
  $('plist').innerHTML = st.players.length
    ? st.players.map(p => `<div class="pcard${p.on ? '' : ' off'}">${face(p.animal, 52)}<div><b>${esc(p.name)}</b><small>${esc(levelLine(p))}</small></div><button data-kick="${esc(p.id)}" aria-label="${esc(t('tv.remove', { name: p.name }))}">×</button></div>`).join('')
    : `<p class="empty">${esc(t('tv.waitingPlayers'))}</p>`;
  $('rounds').value = String(st.settings.rounds);
  const minis = st.minigames.map(m => `<button class="mrow" data-mini="${esc(m.id)}" aria-pressed="${st.settings.minigames.includes(m.id)}"><span class="box" aria-hidden="true"></span>${esc(t('mini.' + m.id + '.title'))}${m.team ? `<small>${esc(t('tv.team'))}</small>` : ''}</button>`).join('');
  $('minibtn').textContent = t('tv.minisChosen', { n: st.settings.minigames.length, total: st.minigames.length }) + ' · ' + t('tv.order.' + st.settings.order);
  if ($('minis').dataset.h !== minis) { $('minis').innerHTML = minis; $('minis').dataset.h = minis; }
  $('order').innerHTML = ['shuffle', 'inorder'].map(o => `<option value="${o}"${o === st.settings.order ? ' selected' : ''}>${esc(t('tv.order.' + o))}</option>`).join('');
  $('dir').innerHTML = ['mixed', 'meaning', 'say'].map(d => `<option value="${d}"${d === st.settings.dir ? ' selected' : ''}>${esc(dirLabel(d))}</option>`).join('');
  $('start').disabled = !st.players.length;
}

// ----- the board -----
// 24 spaces around the edge of an 8 × 6 grid, clockwise from the top left.
function cellOf(i) {
  if (i < 8) return [i + 1, 1];
  if (i < 12) return [8, i - 6];
  if (i < 20) return [8 - (i - 12), 6];
  return [1, 6 - (i - 19)];
}
let built = false;
function buildBoard() {
  $('board').insertAdjacentHTML('afterbegin', st.board.map((type, i) => {
    const [c, r] = cellOf(i);
    const lbl = type === 'blue' ? '+3' : type === 'red' ? '−3' : type === 'q' ? '?' : `<span data-i18n="space.start">${esc(t('space.start'))}</span>`;
    return `<div class="sp ${type}" id="sp${i}" style="grid-column:${c};grid-row:${r}"><span class="lbl">${lbl}</span><div class="toks"></div></div>`;
  }).join(''));
  built = true;
}
function renderBoard() {
  if (!built) buildBoard();
  st.board.forEach((type, i) => {
    const sp = $('sp' + i);
    const has = sp.querySelector('.star');
    if (i === st.starAt && !has) sp.insertAdjacentHTML('afterbegin', '<span class="star"></span>');
    if (i !== st.starAt && has) has.remove();
    const here = st.players.filter(p => p.pos === i);
    const box = sp.querySelector('.toks');
    const key = here.map(p => p.id).join(',');
    if (box.dataset.k !== key) {
      box.dataset.k = key;
      box.className = 'toks' + (here.length > 2 ? ' many' : '');
      box.innerHTML = here.map(p => face(p.animal, 40)).join('');
    }
  });
}

function name(pid) { const p = st.players.find(x => x.id === pid); return p ? p.name : ''; }
function player(pid) { return st.players.find(x => x.id === pid); }
let qKey = '', qStart = 0, tvPausedAt = 0;
let kickArmed = { id: null, until: 0 };
$('standings').onclick = e => {
  const b = e.target.closest('[data-kick]');
  if (!b) return;
  const id = b.dataset.kick;
  if (kickArmed.id === id && Date.now() < kickArmed.until) { kickArmed = { id: null, until: 0 }; sock.emit('host:kick', id); return; }
  kickArmed = { id, until: Date.now() + 3000 };
  renderGame();
  setTimeout(() => { if (kickArmed.id === id) { kickArmed = { id: null, until: 0 }; if (st && st.phase !== 'lobby') renderGame(); } }, 3100);
};

function renderGame() {
  // Keep the TV's question timer in step with pauses.
  if (st.paused && !tvPausedAt) { tvPausedAt = Date.now(); Voice.stop(); }
  if (!st.paused && tvPausedAt) { qStart += Date.now() - tvPausedAt; tvPausedAt = 0; }
  document.body.classList.toggle('paused', !!st.paused);
  $('paused').hidden = !st.paused;
  $('pause').hidden = st.phase === 'end';
  $('pause').textContent = st.paused ? t('tv.resume') : t('tv.pause');
  // Minigame instructions and the team crossing replace the board with their own full-size screen.
  const full = st.phase === 'tiles' || st.phase === 'intro';
  $('board').hidden = full;
  $('crossing').hidden = !full;
  if (full) $('crossing').innerHTML = st.phase === 'intro' ? introScreen(st) : crossingScreen(st);
  renderBoard();
  $('round').textContent = t('tv.round', { n: Math.min(st.round, st.rounds), total: st.rounds });
  $('msg').textContent = I18N.msg(st.msg);
  $('skip').hidden = !['turn', 'star'].includes(st.phase) && !(st.phase === 'intro' && st.mini.ready);
  $('skip').textContent = st.phase === 'intro' ? t('tv.startNow') : t('tv.skip');
  const standings = st.players.map(p => {
    // A player whose phone has disconnected can be removed, with a second tap to confirm.
    const armed = kickArmed.id === p.id && Date.now() < kickArmed.until;
    const kick = p.on ? '' : `<button class="kick${armed ? ' armed' : ''}" data-kick="${esc(p.id)}" aria-label="${esc(t('tv.remove', { name: p.name }))}">${armed ? esc(t('tv.removeConfirm')) : '×'}</button>`;
    return `<div class="st${p.id === st.turn ? ' now' : ''}${p.on ? '' : ' off'}">${face(p.animal, 48)}<b>${esc(p.name)}</b><div class="nums"><span class="s">★ ${p.stars}</span><span class="c">● ${p.coins}</span></div><small>${esc(levelLine(p))}</small>${p.id === st.turn ? `<em class="nowtag">${esc(t('tv.turnNow'))}</em>` : ''}${kick}</div>`;
  }).join('');
  // Only redraw when something changed, so a button isn't replaced while someone is tapping it.
  if (standings !== $('standings').dataset.h) { $('standings').innerHTML = standings; $('standings').dataset.h = standings; }
  $('center').innerHTML = center();
}

// "What does this mean in English?" when the prompt is in the language being learned, otherwise
// "How do you say this in Dutch?".
const askLabel = q => (q.from === q.learning ? t('q.ask.meaning', { lang: lang(q.to) }) : t('q.ask.say', { lang: lang(q.to) }));

function center() {
  const s = st;
  const p = player(s.turn);
  switch (s.phase) {
    case 'turn':
      return `${face(p.animal, 120)}<h2>${esc(t('turn.of', { name: p.name }))}</h2><p>${esc(t('tv.rollOnPhone'))}</p>`;
    case 'moving':
      return `<div class="dice">${s.dice}</div><h3>${esc(t('tv.moves', { name: p.name, n: s.dice }))}</h3>`;
    case 'star':
      return `<div class="word">★</div><h2>${esc(t('star.reached', { name: p.name }))}</h2><p>${esc(t('tv.starBuy', { n: s.starCost }))}</p>`;
    case 'question': {
      const q = s.q;
      const label = askLabel(q);
      if (s.reveal) {
        const r = s.reveal;
        return `<h3>${esc(label)}</h3><div class="word">${esc(r.prompt)}</div><h2 class="${r.correct ? 'ok' : 'bad'}">${esc(t(r.correct ? 'tv.correct' : 'tv.notThisTime'))}</h2><p>${esc(r.prompt)} = <b>${esc(r.answer)}</b></p>`;
      }
      const k = q.pid + q.at;
      if (k !== qKey) { qKey = k; qStart = Date.now(); }
      const gone = ((Date.now() - qStart - (tvPausedAt ? Date.now() - tvPausedAt : 0)) / 1000).toFixed(2);
      return `<h3>${esc(name(q.pid))} · ${esc(label)}</h3><div class="word">${esc(q.prompt)}</div><div class="timer"><i style="animation-duration:${q.time}s;animation-delay:-${gone}s"></i></div><p>${esc(t('tv.choicesOn', { n: q.n, name: name(q.pid) }))}</p>`;
    }
    case 'intro':
      // Each minigame has a title (mini.<id>.title) and a TV intro (tv.<id>Intro) in the locale files.
      return ''; // shown full size, see introScreen()
    case 'tiles':
      return ''; // the crossing has its own board, see crossingScreen()
    case 'listen': {
      const head = `<h3>${esc(t('tv.word', { i: s.mini.i, n: s.mini.n }))}</h3>`;
      if (s.reveal) {
        const r = s.reveal;
        const meaning = (r.meanings && r.meanings[I18N.lang]) || r.answer;
        return `${head}<div class="word">${esc(r.word)}</div><h2>= ${esc(meaning)}</h2><p>${esc(r.fastest ? t('tv.fastest', { name: r.fastest }) : t('tv.nobody'))}</p>`;
      }
      return `${head}<svg width="120" height="120" viewBox="0 0 24 24" fill="none" stroke="#ffd23f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg><h2>${esc(t('tv.listening'))}</h2><div class="row">${s.players.map(x => `<div class="who${x.answered ? ' ok' : ''}">${face(x.animal, 64)}${esc(x.name)}</div>`).join('')}</div>`;
    }
    case 'speed': {
      const max = Math.max(5, ...Object.values(s.mini.scores));
      return `<h3>${esc(t('mini.speed.title'))}</h3><div class="word">${s.mini.left}</div><div class="bars">${s.players.map(x => `<div class="bar">${face(x.animal, 40)}<span><i style="width:${(s.mini.scores[x.id] || 0) / max * 100}%;background:${ANIMALS[x.animal].color}"></i></span><b>${s.mini.scores[x.id] || 0}</b></div>`).join('')}</div>`;
    }
    case 'miniend':
      if (s.mini.teamResult) {
        const tr = s.mini.teamResult;
        return `<h3>${esc(t('mini.' + s.mini.type + '.title'))}</h3><h2>${esc(t('tv.teamResult'))}</h2><div class="word">${esc(tr.crossed ? t('tv.teamCrossed') : t('tv.teamIslands', { n: tr.done }))}</div><p>${esc(tr.prize ? t('tv.teamPrize', { n: tr.prize }) : t('tv.teamNone'))}</p><div class="row">${s.players.map(x => `<div class="who">${face(x.animal, 64)}${esc(x.name)}</div>`).join('')}</div>`;
      }
      return `<h2>${esc(t('tv.miniResults'))}</h2><div class="results">${s.mini.result.map(r => { const x = player(r.id); return x ? `<div class="res"><span class="pl">${esc(I18N.ordinal(r.place))}</span>${face(x.animal, 44)}<span>${esc(x.name)} · ${esc(t('tv.points', { n: r.score }))}</span><em>${r.prize ? '+' + r.prize + ' ●' : ''}</em></div>` : ''; }).join('')}</div>`;
    case 'end': {
      const rk = s.ranking.map(r => ({ ...r, p: player(r.id) })).filter(r => r.p);
      const top = rk.slice(0, 3);
      const order = top.length === 3 ? [top[1], top[0], top[2]] : top.length === 2 ? [top[1], top[0]] : top;
      const h = { 1: 22, 2: 15, 3: 10 };
      return `<h2>${esc(t('tv.wins', { name: rk[0] ? rk[0].p.name : '' }))}</h2><div class="podium">${order.map(r => `<div class="pod">${face(r.p.animal, 90)}<b>${esc(r.p.name)}</b><small>★ ${r.p.stars} · ● ${r.p.coins}</small><div style="height:${h[r.place] || 8}vmin">${r.place}</div></div>`).join('')}</div>${rk.length > 3 ? `<p>${rk.slice(3).map(r => esc(I18N.ordinal(r.place)) + ' ' + esc(r.p.name)).join(' · ')}</p>` : ''}<button class="big" id="tolobby">${esc(t('tv.backToLobby'))}</button>`;
    }
    default:
      return '';
  }
}
// Minigame instructions. They stay up until everyone taps "I'm ready" on their phone (or the TV presses
// Start now), with a time limit as a fallback.
function introScreen(s) {
  const ready = s.mini.ready || {};
  const on = s.players.filter(x => x.on);
  const n = on.filter(x => ready[x.id]).length;
  return `<div class="xintro"><h3>${esc(t('mini.label'))}${s.mini.team ? ' · ' + esc(t('tv.team')) : ''}</h3><h2>${esc(t('mini.' + s.mini.type + '.title'))}</h2>
    <p class="intro">${esc(t('tv.' + s.mini.type + 'Intro', { lang: lang(s.learning) }))}</p>
    <div class="row">${s.players.map(x => `<div class="who${ready[x.id] ? ' ok' : ''}">${face(x.animal, 72)}${esc(x.name)}</div>`).join('')}</div>
    <p class="rdy">${esc(t('tv.readyCount', { n, total: on.length }))}${s.mini.ready ? ' · ' + esc(t('tv.startsIn', { n: s.mini.left })) : ''}</p></div>`;
}

// ----- the team crossing (tile floor, sentence bridge) -----
// The whole board area becomes a river. Pieces (letters or words) float down it in lanes, each showing
// the faces of the players who picked it. When everyone agrees, that piece drops into the bridge along
// the bottom. The built part of the bridge wobbles when it's damaged.
// The screen redraws every second for the countdown, so animations are timed from the clock (a
// negative delay) to carry on smoothly instead of restarting.
const DRIFT = 12; // seconds for a piece to float down its lane
let lastEvent = 0, eventUntil = 0, landKey = '', landAt = 0;
const since = (t0, period) => (((Date.now() - t0) / 1000) % period).toFixed(2);
// Text size by length, so longer words still fit (see the roadmap for a better solution).
const fit = (label, words) => ' len' + (words ? (label.length <= 4 ? 1 : label.length <= 7 ? 2 : label.length <= 10 ? 3 : 4) : 1);

function crossingScreen(s) {
  const c = s.mini.cross;
  if (!c || !c.item) return `<div class="xwait"><h2>${esc(t('mini.' + s.mini.type + '.title'))}</h2></div>`;
  const words = c.kind === 'words';
  const show = v => esc(words ? v : v.toUpperCase());
  const ev = c.event || {};
  if (ev.at !== lastEvent) { lastEvent = ev.at; eventUntil = Date.now() + 2600; setTimeout(() => { if (st && st.phase === 'tiles') renderGame(); }, 2700); }
  const recent = Date.now() < eventUntil;
  const danger = c.chances < c.maxChances;
  const shaky = danger ? (c.chances === 1 ? ' shaky2' : ' shaky') : '';
  const faces = ids => ids.map(id => { const p = player(id); return p ? face(p.animal, 40) : ''; }).join('');

  // The landing piece: when everyone agreed, it floats down and drops into the gap.
  const lk = c.landing ? c.stepId + ':' + c.landing.i : '';
  if (lk !== landKey) { landKey = lk; landAt = Date.now(); }
  const landing = c.landing ? `animation-delay:-${since(landAt, 99)}s` : '';

  // The river: one lane per piece that hasn't sunk.
  const pickers = i => Object.keys(c.picks).filter(id => c.picks[id] === i);
  const lanes = c.pieces.map(pc => {
    if (pc.sunk) return `<div class="lane"><div class="ripple" style="animation-delay:-${since(0, 3)}s"></div></div>`;
    const who = pickers(pc.i);
    const going = c.landing && c.landing.i === pc.i;
    const style = going ? landing : `animation-delay:-${since(0 - pc.i * 3100, DRIFT)}s`;
    return `<div class="lane"><div class="piece${fit(pc.label, words)}${who.length ? ' picked' : ''}${going ? ' going' : ''}" style="${style}"><b>${show(pc.label)}</b><span class="pk">${faces(who)}</span></div></div>`;
  }).join('');

  // The bridge along the bottom: built planks, the gap being filled, and the gaps still to come.
  const team = s.players.map(x => face(x.animal, 40)).join('');
  const here = c.step - 1;
  const planks = [];
  for (let i = 0; i < c.item.slots; i++) {
    if (i < c.step) planks.push(`<div class="plank on${fit(c.item.filled[i], words)}${shaky}">${show(c.item.filled[i])}${i === here ? `<div class="xteam">${team}</div>` : ''}</div>`);
    else if (i === c.step && c.landing) planks.push(`<div class="plank gap now"><div class="plank on drop${fit(c.landing.label, words)}" style="${landing}">${show(c.landing.label)}</div></div>`);
    else planks.push(`<div class="plank gap${i === c.step ? ' now' : ''}">${i === c.step ? '?' : ''}</div>`);
  }

  // What's happening, in words as well as on screen.
  const waiting = s.players.filter(x => x.on && c.picks[x.id] == null).map(x => x.name);
  let status;
  if (recent && ev.type === 'fall') status = `<p class="xstat bad">${esc(t('tv.broke'))}${ev.answer ? ' · ' + esc(ev.answer) : ''}</p>`;
  else if (recent && ev.type === 'wrong') status = `<p class="xstat bad" role="alert">⚠ ${esc(t('tv.damaged', { n: ev.left }))}</p>`;
  else if (recent && ev.type === 'island') status = `<p class="xstat ok">${esc(t('tv.islandReached'))} · ${esc(ev.answer || '')}</p>`;
  else if (ev.type === 'shore') status = `<p class="xstat ok">${esc(t('tv.shore'))} · ${esc(ev.answer || '')}</p>`;
  else if (ev.type === 'time') status = `<p class="xstat bad">${esc(t('tv.timeUp'))}</p>`;
  else if (c.agreeing || c.landing) status = `<p class="xstat ok">${esc(t('tv.agree'))}</p>`;
  else if (waiting.length) status = `<p class="xstat">${esc(t('tv.waitingFor', { names: waiting.join(', ') }))}</p>`;
  else status = `<p class="xstat">${esc(t(words ? 'tv.pickWord' : 'tv.pickLetter'))}</p>`;
  const caution = danger && !(recent && (ev.type === 'wrong' || ev.type === 'fall')) ? `<span class="caution">⚠ ${esc(t('tv.careful', { n: c.chances }))}</span>` : '';

  const pips = Array.from({ length: c.maxChances }, (_, i) => `<span class="pip${i < c.chances ? ' on' : ''}" aria-hidden="true"></span>`).join('');
  const isl = Array.from({ length: c.islands }, (_, i) => `<span class="isl${i < c.reached ? ' on' : ''}${i === c.reached ? ' cur' : ''}" aria-hidden="true"></span>`).join('');
  const clue = (c.item.clues && c.item.clues[I18N.lang]) || c.item.clue;
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('tv.clue'))}</small><b>${esc(clue)}</b></div>
      <div class="xinfo"><div class="xisls">${isl}<span>${esc(t('tv.islandOf', { i: Math.min(c.reached + 1, c.islands), n: c.islands }))}</span></div>
        <div class="xpips">${pips}<span>${esc(t('tv.chances', { n: c.chances }))}</span></div></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${s.mini.left}</div>
    </div>
    <div class="xflow" style="--flow:-${since(0, 4)}s">${lanes}</div>
    <div class="xbridge"><div class="bank${here < 0 ? shaky : ''}">${here < 0 ? `<div class="xteam">${team}</div>` : ''}</div>${planks.join('')}<div class="bank far${c.reached + 1 >= c.islands ? ' shore' : ''}"></div></div>
    <div class="xfoot">${status}${caution}</div>`;
}

$('center').onclick = e => { if (e.target.closest('#tolobby')) sock.emit('host:lobby'); };
}
