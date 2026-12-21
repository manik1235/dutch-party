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
  if (o.ink) Ink.apply(o.ink); // Teken het: the drawing, live from the drawer's phone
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
  // Mute buttons in the lobby and in the game's top bar: red while muted, so a muted TV is obvious
  // (it's remembered across reloads).
  document.querySelectorAll('.mutebtn').forEach(b => {
    b.textContent = t(sound.mute ? 'tv.unmute' : 'tv.mute');
    b.setAttribute('aria-pressed', sound.mute);
    b.classList.toggle('muted', !!sound.mute);
  });
  try { localStorage.setItem('dp-tv-sound', JSON.stringify(sound)); } catch (e) { /* */ }
}
$('vol-music').oninput = () => { sound.music = +$('vol-music').value; applySound(); };
$('vol-fx').oninput = () => { sound.fx = +$('vol-fx').value; applySound(); };
$('vol-fx').onchange = () => SFX.play('coin');
$('vol-voice').oninput = () => { sound.voice = +$('vol-voice').value; applySound(); };
$('vol-voice').onchange = () => say('Hallo!');
const toggleMute = () => { sound.mute = !sound.mute; if (sound.mute) Voice.stop(); applySound(); };
$('mute').onclick = toggleMute;
$('mute2').onclick = toggleMute;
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
$('boardsel').onchange = () => setGame({ board: $('boardsel').value });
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
  setGame({ minigames: st.minigames.map(m => m.id).filter(x => on.has(x)) }); // none chosen is fine: just the board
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
  const minis = st.minigames.map(m => `<button class="mrow" data-mini="${esc(m.id)}" aria-pressed="${st.settings.minigames.includes(m.id)}"><span class="box" aria-hidden="true"></span>${esc(t('mini.' + m.id + '.title'))}${m.team ? `<small>${esc(t('tv.team'))}</small>` : ''}${m.minPlayers > 1 ? `<small>${esc(t('tv.sidesMin', { n: m.minPlayers }))}</small>` : ''}</button>`).join('');
  $('minibtn').textContent = (st.settings.minigames.length ? t('tv.minisChosen', { n: st.settings.minigames.length, total: st.minigames.length }) + ' · ' + t('tv.order.' + st.settings.order) : t('tv.minisNone'));
  // A note when some chosen games need more players than have joined (they're skipped until there are enough).
  const here = st.players.filter(x => x.on).length;
  const tooFew = st.minigames.filter(m => st.settings.minigames.includes(m.id) && m.minPlayers > here);
  const playable = st.settings.minigames.length - tooFew.length;
  $('mininote').textContent = !st.settings.minigames.length ? t('tv.noMinisNote')
    : tooFew.length ? tooFew.map(m => t('tv.needsPlayers', { game: t('mini.' + m.id + '.title'), n: m.minPlayers })).join(' · ') + (playable ? '' : ' · ' + t('tv.noMiniYet')) : '';
  $('mininote').hidden = !$('mininote').textContent;
  if ($('minis').dataset.h !== minis) { $('minis').innerHTML = minis; $('minis').dataset.h = minis; }
  $('boardsel').innerHTML = st.boards.concat('random').map(b => `<option value="${b}"${b === st.settings.board ? ' selected' : ''}>${esc(t('board.' + b))}</option>`).join('');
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
// Each board is drawn once (and again when the board changes). Classic: tiles in a grid, with the
// players inside them. Free boards (De grachten): scenery, quays, landmarks with Dutch names, and the
// players on a layer of their own, so they can hop smoothly from space to space.
let builtBoard = '';
const spaceLabel = type => type === 'blue' ? '+3' : type === 'red' ? '−3' : type === 'q' ? '?' : `<span data-i18n="space.start">${esc(t('space.start'))}</span>`;
// Where a space is, in percent of the board: used for the camera and the players' layer.
function spaceXY(i) {
  const sp = st.board.spaces[i];
  if (st.board.layout === 'free') return [sp.x, sp.y];
  // Classic: the middle of the tile as laid out (offsets aren't affected by the camera's zoom).
  const el = $('sp' + i), b = $('board');
  if (el && b.offsetWidth) return [(el.offsetLeft + el.offsetWidth / 2) / b.offsetWidth * 100, (el.offsetTop + el.offsetHeight * 0.62) / b.offsetHeight * 100];
  const [c, r] = cellOf(i);
  return [(c - 0.5) / 8 * 100, (r - 0.4) / 6 * 100];
}
function buildBoard() {
  const b = st.board, el = $('board');
  el.querySelectorAll('.sp, .fscene, #ftoks, .lm').forEach(x => x.remove());
  el.classList.toggle('free', b.layout === 'free');
  el.classList.toggle('grid', b.layout !== 'free');
  if (b.layout === 'free') {
    // Quays between the spaces, then the scenery, then the spaces and landmarks, then the players.
    const lines = b.spaces.flatMap((sp, i) => sp.next.map(j => `<line x1="${sp.x}" y1="${sp.y * 0.75}" x2="${b.spaces[j].x}" y2="${b.spaces[j].y * 0.75}"/>`)).join('');
    el.insertAdjacentHTML('afterbegin', `<div class="fscene" aria-hidden="true">
        <svg class="quays" viewBox="0 0 100 75" preserveAspectRatio="none">${lines}</svg>
        <span class="drift boat1">🚤</span><span class="drift duck1">🦆</span><span class="drift duck2">🦆</span>
        <span class="tree" style="left:3%;top:90%">🌳</span><span class="tree" style="left:97%;top:4%">🌳</span><span class="tree" style="left:30%;top:20%">🌷</span><span class="tree" style="left:70%;top:20%">🌷</span>
      </div>` +
      b.landmarks.map((l, k) => `<div class="lm${/grachtenpand|café|kerk|museum/.test(l.nl) ? ' lit' : ''}" id="lm${k}" style="left:${l.x}%;top:${l.y}%"><span class="lmi">${l.img}</span><span class="lmt" lang="nl">${esc(l.nl)}</span></div>`).join('') +
      b.spaces.map((sp, i) => `<div class="sp f ${sp.type}" id="sp${i}" style="left:${sp.x}%;top:${sp.y}%"><span class="lbl">${spaceLabel(sp.type)}</span></div>`).join('') +
      `<div id="ftoks" aria-hidden="true"></div>`);
  } else {
    el.insertAdjacentHTML('afterbegin', b.spaces.map((sp, i) => {
      const [c, r] = cellOf(i);
      return `<div class="sp ${sp.type}" id="sp${i}" style="grid-column:${c};grid-row:${r}"><span class="lbl">${spaceLabel(sp.type)}</span></div>`;
    }).join('') + `<div id="ftoks" aria-hidden="true"></div>`);
  }
  builtBoard = b.id;
}
function renderBoard() {
  if (builtBoard !== st.board.id) buildBoard();
  const b = st.board, free = b.layout === 'free';
  b.spaces.forEach((sp, i) => {
    const el = $('sp' + i);
    const has = el.querySelector('.star');
    if (i === st.starAt && !has) el.insertAdjacentHTML('afterbegin', '<span class="star"></span>');
    if (i !== st.starAt && has) has.remove();
  });
  // Players on their own layer, on both kinds of board: each one slides (and hops) to its space;
  // several on one space stand side by side, closer together (and smaller) when there are many.
  {
    const layer = $('ftoks');
    for (const p of st.players) {
      let tok = layer.querySelector(`[data-pid="${p.id}"]`);
      if (!tok) { layer.insertAdjacentHTML('beforeend', `<div class="ftok" data-pid="${p.id}">${face(p.animal, 40)}</div>`); tok = layer.lastElementChild; }
      const mates = st.players.filter(x => x.pos === p.pos);
      const k = mates.indexOf(p), n = mates.length;
      const [x, y] = spaceXY(p.pos);
      const room = free ? 8 : 11; // how wide a space is, in percent of the board
      const dx = n > 1 ? (k - (n - 1) / 2) * Math.min(free ? 2.6 : 3.4, room / n) : 0;
      tok.classList.toggle('small', n > 3);
      if (tok.dataset.pos !== String(p.pos)) {
        tok.dataset.pos = p.pos;
        tok.classList.remove('hop'); void tok.offsetWidth; tok.classList.add('hop');
      }
      tok.style.left = (x + dx) + '%';
      tok.style.top = y + '%';
      tok.classList.toggle('me', p.id === st.turn);
    }
    layer.querySelectorAll('.ftok').forEach(tk => { if (!st.players.some(p => p.id === tk.dataset.pid)) tk.remove(); });
  }
  if (free) {
    // A landmark just named: it pops, and shows its meaning too.
    const lm = st.landmark && Date.now() - st.landmark.at < 3500 ? st.landmark.i : -1;
    b.landmarks.forEach((l, k) => {
      const el = $('lm' + k);
      const on = k === lm;
      if (on !== el.classList.contains('say')) {
        el.classList.toggle('say', on);
        el.querySelector('.lmt').innerHTML = esc(l.nl) + (on ? `<small>= ${esc(l[I18N.lang] || l.en)}</small>` : '');
      }
    });
    if (lm >= 0) setTimeout(() => { if (st && st.phase !== 'lobby') renderBoard(); }, 3600);
  }
  // At a fork: the ways to choose from glow, with their names.
  document.querySelectorAll('#board .sp.way').forEach(x => { x.classList.remove('way'); const tg = x.querySelector('.wayname'); if (tg) tg.remove(); });
  if (st.phase === 'fork' && st.fork) st.fork.options.forEach((o, k) => {
    const el = $('sp' + o.to);
    if (!el) return;
    el.classList.add('way');
    el.insertAdjacentHTML('beforeend', `<span class="wayname" lang="nl">${k + 1}. ${esc(o.nl)}</span>`);
  });
  camera();
  dayNight();
}

// The camera: while someone moves (or chooses a way), the board zooms in around them.
function camera() {
  const el = $('board');
  const p = st.players.find(x => x.id === st.turn);
  const on = p && ['moving', 'fork'].includes(st.phase) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!on) { el.style.transform = ''; el.classList.remove('zoomed'); return; }
  const z = 1.6;
  const [x, y] = spaceXY(p.pos);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const tx = clamp(50 - x * z, 100 - 100 * z, 0), ty = clamp(50 - y * z, 100 - 100 * z, 0);
  el.style.transform = `translate(${tx}%, ${ty}%) scale(${z})`;
  el.classList.add('zoomed');
}

// Day to night: the sky darkens as the rounds go by, and windows light up on the canal board.
function dayNight() {
  const total = Math.max(1, st.rounds - 1);
  const night = Math.min(1, Math.max(0, (Math.min(st.round, st.rounds) - 1) / total));
  const wrap = $('board').parentElement;
  wrap.style.setProperty('--night', night.toFixed(2));
  let sky = wrap.querySelector('.skyicon');
  if (!sky) { wrap.insertAdjacentHTML('beforeend', '<span class="skyicon" aria-hidden="true"></span>'); sky = wrap.querySelector('.skyicon'); }
  sky.textContent = night < 0.45 ? '☀️' : night < 0.8 ? '🌇' : '🌙';
  sky.style.left = (6 + night * 88) + '%';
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
  const full = st.phase === 'tiles' || st.phase === 'intro' || st.phase === 'cook' || st.phase === 'rain' || st.phase === 'race' || st.phase === 'lingo' || st.phase === 'draw' || st.phase === 'pass';
  $('board').hidden = full;
  $('crossing').hidden = !full;
  if (full) $('crossing').innerHTML = st.phase === 'intro' ? introScreen(st) : st.phase === 'cook' ? cookScreen(st) : st.phase === 'rain' ? rainScreen(st) : st.phase === 'race' ? raceScreen(st) : st.phase === 'lingo' ? lingoScreen(st) : st.phase === 'draw' ? drawScreen(st) : st.phase === 'pass' ? passScreen(st) : crossingScreen(st);
  if (st.phase === 'tiles') afterCrossing();
  if (st.phase === 'cook') fitLines($('crossing'));
  if (st.phase === 'draw') Ink.paint();
  renderBoard();
  $('round').textContent = t('tv.round', { n: Math.min(st.round, st.rounds), total: st.rounds });
  $('msg').textContent = I18N.msg(st.msg);
  $('skip').hidden = !['turn', 'star', 'fork', 'pass'].includes(st.phase) && !(st.phase === 'intro' && st.mini.ready);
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
    case 'fork': {
      const ways = (s.fork ? s.fork.options : []).map((o, k) => `<div class="wayopt"><b>${k + 1}</b><span lang="nl">${esc(o.nl)}</span><small>${esc(o[I18N.lang] || o.en)}</small></div>`).join('');
      return `<h2>${esc(t('tv.forkChoose', { name: p.name }))}</h2><div class="ways">${ways}</div>`;
    }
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
    case 'cook':
      return ''; // the kitchen has its own board, see cookScreen()
    case 'rain':
      return ''; // the rain has its own sky, see rainScreen()
    case 'race':
      return ''; // the race has its own track, see raceScreen()
    case 'lingo':
      return ''; // Lingo has its own board, see lingoScreen()
    case 'draw':
      return ''; // Teken het has its own drawing board, see drawScreen()
    case 'pass':
      return ''; // the "season pass", see passScreen()
    case 'listen': {
      const head = `<h3>${esc(t('tv.word', { i: s.mini.i, n: s.mini.n }))}</h3>`;
      if (s.reveal) {
        const r = s.reveal;
        const meaning = (r.meanings && r.meanings[I18N.lang]) || r.answer;
        return `${head}<div class="word">${esc(r.word)}</div><h2>= ${esc(meaning)}</h2><p>${esc(r.fastest ? t('tv.fastest', { name: r.fastest }) : t('tv.nobody'))}</p>`;
      }
      return `${head}<button class="again" id="again" type="button" aria-label="${esc(t('tv.sayAgain'))}" title="${esc(t('tv.sayAgain'))}"><svg width="120" height="120" viewBox="0 0 24 24" fill="none" stroke="#ffd23f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg></button><h2>${esc(t('tv.listening'))}</h2><div class="row">${s.players.map(x => `<div class="who${x.answered ? ' ok' : ''}">${face(x.animal, 64)}${esc(x.name)}</div>`).join('')}</div>`;
    }
    case 'echo': {
      // Echo: who's spelling and who's done, never the letters themselves.
      const c = s.mini.echo || {};
      const head = `<h3>${esc(t('tv.word', { i: s.mini.i, n: s.mini.n }))}</h3>`;
      if (c.reveal) {
        const meaning = (c.reveal.meanings && c.reveal.meanings[I18N.lang]) || c.reveal.answer;
        const names = c.reveal.spelled.map(id => player(id)).filter(Boolean).map(x => x.name);
        return `${head}<div class="word" lang="${esc(s.learning)}">${esc(c.reveal.word)}</div><h2>= ${esc(meaning)}</h2><p>${esc(names.length ? t('tv.spelledBy', { names: names.join(', ') }) : t('tv.nobodySpelled'))}</p>`;
      }
      const who = s.players.map(x => {
        const done = c.done && c.done[x.id];
        const n = ((c.built && c.built[x.id]) || []).filter(v => v != null).length;
        const dots = Array.from({ length: c.slots || 0 }, (_, i) => `<i class="${done ? 'ok' : i < n ? 'on' : ''}"></i>`).join('');
        return `<div class="who${done ? ' ok' : ''}">${face(x.animal, 64)}${esc(x.name)}<span class="edots" aria-hidden="true">${dots}</span>${done ? `<b class="eplace">${esc(I18N.ordinal(done.place))}</b>` : ''}</div>`;
      }).join('');
      return `${head}<button class="again" id="again" type="button" aria-label="${esc(t('tv.sayAgain'))}" title="${esc(t('tv.sayAgain'))}"><svg width="110" height="110" viewBox="0 0 24 24" fill="none" stroke="#ffd23f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg></button><h2>${esc(t('tv.echoListen'))}</h2><div class="count${s.mini.left <= 5 ? ' low' : ''}">${s.mini.left}</div><div class="row">${who}</div>`;
    }
    case 'speed': {
      const max = Math.max(5, ...Object.values(s.mini.scores));
      return `<h3>${esc(t('mini.speed.title'))}</h3><div class="word">${s.mini.left}</div><div class="bars">${s.players.map(x => `<div class="bar">${face(x.animal, 40)}<span><i style="width:${(s.mini.scores[x.id] || 0) / max * 100}%;background:${ANIMALS[x.animal].color}"></i></span><b>${s.mini.scores[x.id] || 0}</b></div>`).join('')}</div>`;
    }
    case 'miniend':
      if (s.mini.teamResult) {
        const tr = s.mini.teamResult;
        return `<h3>${esc(t('mini.' + s.mini.type + '.title'))}</h3><h2>${esc(t('tv.teamResult'))}</h2><div class="word">${esc(tr.crossed ? t('tv.teamCrossed') : t(tr.unit || 'tv.teamIslands', { n: tr.done }))}</div><p>${esc(tr.prize ? t('tv.teamPrize', { n: tr.prize }) : t('tv.teamNone'))}</p><div class="row">${s.players.map(x => `<div class="who">${face(x.animal, 64)}${esc(x.name)}</div>`).join('')}</div>`;
      }
      return `<h2>${esc(t('tv.miniResults'))}</h2><div class="results">${s.mini.result.map(r => { const x = player(r.id); return x ? `<div class="res"><span class="pl">${esc(I18N.ordinal(r.place))}</span>${face(x.animal, 44)}<span>${esc(x.name)} · ${esc(t('tv.points', { n: r.score }))}</span><em>${r.prize ? '+' + r.prize + ' ●' : ''}</em></div>` : ''; }).join('')}</div>`;
    case 'end': {
      const rk = s.ranking.map(r => ({ ...r, p: player(r.id) })).filter(r => r.p);
      const top = rk.slice(0, 3);
      const order = top.length === 3 ? [top[1], top[0], top[2]] : top.length === 2 ? [top[1], top[0]] : top;
      const h = { 1: 12, 2: 8, 3: 5 };
      return `<h2 class="endh">${esc(t('tv.wins', { name: rk[0] ? rk[0].p.name : '' }))}</h2><div class="podium">${order.map(r => `<div class="pod">${face(r.p.animal, 60)}<b>${esc(r.p.name)}</b><small>★ ${r.p.stars} · ● ${r.p.coins}</small>${r.asked ? `<small class="lw">${esc(t('tv.rightOf', { right: r.right, asked: r.asked }))}${r.learned.length ? ` · <b>${esc(t('tv.learnedN', { n: r.learned.length }))}</b>` : ''}</small>` : ''}<div style="height:${h[r.place] || 8}vmin">${r.place}</div></div>`).join('')}</div>${rk.length > 3 ? `<p>${rk.slice(3).map(r => esc(I18N.ordinal(r.place)) + ' ' + esc(r.p.name) + (r.learned && r.learned.length ? ' (' + esc(t('tv.learnedN', { n: r.learned.length })) + ')' : '')).join(' · ')}</p>` : ''}<button class="big" id="tolobby">${esc(t('tv.backToLobby'))}</button>`;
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
    ${s.mini.sides ? `<div class="sides">${s.mini.sides.map(tm => `<div class="side" style="--team:${tm.colour}"><b>${tm.emblem} ${esc(tm.name)}</b><div class="row">${tm.members.map(id => player(id)).filter(Boolean).map(x => `<div class="who${ready[x.id] ? ' ok' : ''}">${face(x.animal, 64)}${esc(x.name)}</div>`).join('')}</div></div>`).join('<span class="vs">vs</span>')}</div>`
      : `<div class="row">${s.players.map(x => `<div class="who${ready[x.id] ? ' ok' : ''}">${face(x.animal, 72)}${esc(x.name)}</div>`).join('')}</div>`}
    <p class="rdy">${esc(t('tv.readyCount', { n, total: on.length }))}${s.mini.ready ? ' · ' + esc(t('tv.startsIn', { n: s.mini.left })) : ''}</p></div>`;
}

// ----- the team crossing (tile floor, sentence bridge) -----
// A pond with pieces (letters or words) bobbing in place, and the bridge along the bottom. The team
// stands at the end of the bridge built so far. Each player's fishing line goes out to the piece they
// picked; when everyone agrees, that piece is reeled in to the gap next to them. Right builds the
// bridge, wrong crashes into it.
// The screen redraws every second for the countdown, so animations are timed from the clock (a
// negative delay) to carry on smoothly instead of restarting.
let lastEvent = 0, eventUntil = 0, landKey = '', landAt = 0;
const since = (t0, period) => (((Date.now() - t0) / 1000) % period).toFixed(2);
// Where pieces float in the pond (centre, in % of the pond), spread out so they never overlap.
const SPOTS = [[20, 26], [52, 20], [82, 30], [32, 64], [66, 66], [86, 72]];
function spotsFor(stepId, n) {
  let h = 0; for (const ch of String(stepId)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const order = SPOTS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { h = (h * 1103515245 + 12345) >>> 0; const j = h % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  return order.slice(0, n).sort((x, y) => x - y).map(i => SPOTS[i]);
}

// The clue's size depends only on its length, so it stays the same for the whole stretch.
const clueSize = text => (text.length <= 22 ? '' : text.length <= 40 ? 'm' : 's');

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

  const lk = c.landing ? c.stepId + ':' + c.landing.i : '';
  if (lk !== landKey) { landKey = lk; landAt = Date.now(); }

  // The pond: every piece that hasn't sunk, bobbing in its own spot.
  const spots = spotsFor(c.stepId, c.pieces.length);
  const pond = c.pieces.map((pc, k) => {
    if (pc.sunk) return '';
    const [x, y] = spots[k];
    const going = c.landing && c.landing.i === pc.i;
    const delay = going ? '' : `animation-delay:-${since(0 - k * 900, 3.2)}s;`;
    const picked = Object.values(c.picks).includes(pc.i);
    return `<div class="piece${going ? ' going' : ''}${picked ? ' picked' : ''}" data-i="${pc.i}" style="left:${x}%;top:${y}%;${delay}"><b class="fit">${show(pc.label)}</b></div>`;
  }).join('');
  const crack = recent && (ev.type === 'wrong' || ev.type === 'fall');

  // The bridge: built planks, the gap being filled now, and the gaps still to come. The team stands
  // at the end of the built part, each with a fishing rod.
  // While celebrating an island (or the far shore), the team stands on the far bank and dances.
  const party = c.celebrate;
  const team = `<div class="xteam${party ? ' dance' : ''}">${s.players.map((x, k) => `<span class="angler${x.on ? '' : ' off'}" data-pid="${x.id}" style="animation-delay:-${(k * 0.17).toFixed(2)}s">${face(x.animal, 40)}</span>`).join('')}</div>`;
  const here = party ? Infinity : c.step - 1;
  const planks = [];
  for (let i = 0; i < c.item.slots; i++) {
    if (i < c.step) planks.push(`<div class="plank on${i === here ? ' here' : ''}${shaky}${i === c.step - 1 && recent && ev.type === 'right' ? ' new" style="animation-delay:-' + ((Date.now() - eventUntil + 2600) / 1000).toFixed(2) + 's' : ''}">${i === here ? team : ''}<span class="fit">${show(c.item.filled[i])}</span></div>`);
    else planks.push(`<div class="plank gap${i === c.step ? ' now' : ''}${i === c.step && crack ? ' crack' : ''}">${i === c.step ? (crack ? '💥' : '?') : ''}</div>`);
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
  const caution = danger && !crack ? `<span class="caution">⚠ ${esc(t('tv.careful', { n: c.chances }))}</span>` : '';

  const pips = Array.from({ length: c.maxChances }, (_, i) => `<span class="pip${i < c.chances ? ' on' : ''}" aria-hidden="true"></span>`).join('');
  const isl = Array.from({ length: c.islands }, (_, i) => `<span class="isl${i < c.reached ? ' on' : ''}${i === c.reached ? ' cur' : ''}" aria-hidden="true"></span>`).join('');
  const clue = (c.item.clues && c.item.clues[I18N.lang]) || c.item.clue;
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('tv.clue'))}</small><b class="${clueSize(clue)}">${esc(clue)}</b></div>
      <div class="xinfo"><div class="xisls">${isl}<span>${esc(t('tv.islandOf', { i: Math.min(c.reached + 1, c.islands), n: c.islands }))}</span></div>
        <div class="xpips">${pips}<span>${esc(t('tv.chances', { n: c.chances }))}</span></div></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${s.mini.left}</div>
    </div>
    <div class="xpond" style="--wave:-${since(0, 6)}s">${pond}</div>
    <div class="xbridge"><div class="bank${here < 0 ? shaky : ''}">${here < 0 && !party ? team : ''}</div>${planks.join('')}<div class="bank far${c.reached >= c.islands || (!party && c.reached + 1 >= c.islands) ? ' shore' : ''}${party ? ' party' : ''}">${party ? team + (party === 'shore' ? '<div class="confetti" aria-hidden="true">🎉</div>' : '') : ''}</div></div>
    <div class="xfoot">${status}${caution}</div>
    <svg class="xlines" aria-hidden="true"></svg>`;
}

// ----- The Gouden Klomp Pass: an easter egg for Aydan (see seasonPass() on the server) -----
let passAt = 0;
function passScreen(s) {
  const c = s.pass || {};
  const p = player(c.pid);
  if (!passAt) passAt = Date.now();
  // A countdown that's always "about to end", as these offers are.
  const left = 9 - Math.floor((Date.now() - passAt) / 1000) % 10;
  setTimeout(() => { if (st && st.phase === 'pass') renderGame(); }, 1000);
  const perks = ['perk1', 'perk2', 'perk3', 'perk4', 'perk5', 'perk6'].map((k, i) => `<li style="animation-delay:${(i * 0.12).toFixed(2)}s">${esc(t('pass.' + k))}</li>`).join('');
  if (c.result) {
    passAt = 0;
    return `<div class="pass done"><div class="pbadge">🥇</div><h2>${esc(t(c.result === 'buy' ? 'pass.declined' : 'pass.wise'))}</h2><p>${esc(t('pass.free'))}</p></div>`;
  }
  return `<div class="pass">
      <div class="pshine" aria-hidden="true"></div>
      <p class="pfor">${esc(t('pass.just', { name: p ? p.name : '' }))}</p>
      <h1><span class="pbadge">🥇</span> ${esc(t('pass.title'))}</h1>
      <div class="pprice"><s>€ 99,99</s> <b>€ 49,99</b> <span class="ptag">${esc(t('pass.sale'))}</span></div>
      <ul class="pperks">${perks}</ul>
      <p class="pends">${esc(t('pass.ends'))} 00:00:0${left}</p>
      <p class="pwait">${esc(t('pass.waiting', { name: p ? p.name : '' }))}</p>
    </div>`;
}

// ----- Teken het: the drawing, the options, and who has guessed -----
// The strokes arrive as "ink" events and are kept here, so the drawing survives the screen being redrawn.
// Points are 0-1000 in both directions (the board is square).
const Ink = (() => {
  let strokes = [];
  function paint() {
    const cv = document.getElementById('inkcv');
    if (!cv) return;
    const box = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(box.width * dpr)) { cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr); }
    const g = cv.getContext('2d'), k = cv.width / 1000;
    g.clearRect(0, 0, cv.width, cv.height);
    g.lineCap = g.lineJoin = 'round';
    for (const st of strokes) {
      if (!st.pts.length) continue;
      g.strokeStyle = st.c; g.lineWidth = st.w * k;
      g.beginPath();
      g.moveTo(st.pts[0][0] * k, st.pts[0][1] * k);
      if (st.pts.length === 1) g.lineTo(st.pts[0][0] * k + 0.1, st.pts[0][1] * k);
      for (const [x, y] of st.pts.slice(1)) g.lineTo(x * k, y * k);
      g.stroke();
    }
  }
  return {
    apply(o) {
      if (o.clear) strokes = [];
      else if (o.undo) strokes.pop();
      else if (o.s != null && Array.isArray(o.pts)) {
        let st = strokes.find(x => x.id === o.s);
        if (!st) { st = { id: o.s, c: String(o.c || '#1b1f3b').slice(0, 9), w: Math.min(60, Math.max(2, +o.w || 8)), pts: [] }; strokes.push(st); }
        st.pts.push(...o.pts.filter(p => Array.isArray(p) && p.length === 2).slice(0, 200));
      }
      paint();
    },
    paint,
  };
})();
function drawScreen(s) {
  const c = s.mini.draw;
  if (!c || !c.id) return `<div class="xwait"><h2>${esc(t('mini.draw.title'))}</h2></div>`;
  const drawer = player(c.drawer);
  const teamOf = id => c.teams.find(tm => tm.members.includes(id));
  const dt = teamOf(c.drawer);
  const rv = c.reveal;
  // While drawing: who has guessed (not whether they're right, that would give it away).
  const who = s.players.filter(x => x.id !== c.drawer).map(x => {
    const gs = c.guesses[x.id];
    const mark = rv ? (gs && gs.right ? '✓' : '✗') : gs ? '🔒' : '';
    return `<div class="dg${rv && gs && gs.right ? ' ok' : ''}" style="--team:${(teamOf(x.id) || {}).colour || '#888'}">${face(x.animal, 40)}<span>${esc(x.name)}</span><b>${mark}</b></div>`;
  }).join('');
  const opts = c.options.map((o, i) => `<li class="${rv && o === rv.text ? 'right' : ''}" lang="${esc(s.learning)}"><b>${'ABCD'[i]}</b>${esc(o)}</li>`).join('');
  const scores = c.teams.map(tm => `<div class="dteam" style="--team:${tm.colour}"><b>${tm.emblem} ${esc(tm.name)}</b><span>${tm.score}</span></div>`).join('');
  const meaning = rv ? ((rv.meanings && rv.meanings[I18N.lang]) || rv.meaning) : '';
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('mini.draw.title'))} · ${esc(t('tv.drawingOf', { i: s.mini.i, n: s.mini.n }))}</small><b style="color:${dt ? dt.colour : 'inherit'}">${esc(t('tv.drawDrawing', { name: drawer ? drawer.name : '' }))}</b></div>
      <div class="xinfo"><div class="dteams">${scores}</div></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${rv ? '' : s.mini.left}</div>
    </div>
    <div class="drawarea">
      <div class="paper"><canvas id="inkcv"></canvas>${rv ? `<div class="dreveal"><span>${rv.img}</span><b lang="${esc(s.learning)}">${esc(rv.text)}</b><small>= ${esc(meaning)}</small></div>` : ''}</div>
      <div class="dside"><p class="dask">${esc(t('tv.drawWhich'))}</p><ol class="dopts">${opts}</ol><div class="dwho">${who}</div></div>
    </div>`;
}

// ----- Lingo: the grid, whose turn it is, and the scores -----
// Rows flip in once (the flip is timed from when the row first appeared, so a redraw doesn't replay it).
const lingoSeen = {};
function lingoScreen(s) {
  const c = s.mini.lingo;
  if (!c || !c.word) return `<div class="xwait"><h2>${esc(t('mini.lingo.title'))}</h2></div>`;
  const up = x => esc(String(x).toUpperCase());
  const teamOf = id => c.teams.find(tm => tm.id === id);
  const rows = [];
  for (let i = 0; i < 6; i++) {
    const row = c.rows[i];
    let cells;
    if (row) {
      const key = s.mini.i + ':' + i;
      if (!lingoSeen[key]) lingoSeen[key] = Date.now();
      const ago = (Date.now() - lingoSeen[key]) / 1000;
      cells = row.tokens.map((x, j) => `<span class="lc ${row.marks[j]}" style="animation-delay:${(j * 0.15 - ago).toFixed(2)}s">${up(x)}</span>`).join('');
      rows.push(`<div class="lrow" style="--team:${teamOf(row.team).colour}">${cells}</div>`);
    } else if (i === c.rows.length && c.turn) {
      const d = c.draft || [];
      cells = Array.from({ length: 5 }, (_, j) => `<span class="lc draft${j === 0 && d[0] === c.word.first ? ' first' : ''}">${d[j] ? up(d[j]) : ''}</span>`).join('');
      rows.push(`<div class="lrow now" style="--team:${teamOf(c.turn).colour}">${cells}</div>`);
    } else {
      rows.push(`<div class="lrow">${Array.from({ length: 5 }, () => '<span class="lc"></span>').join('')}</div>`);
    }
  }
  const scores = c.teams.map(tm => `<div class="lteam${c.turn === tm.id ? ' on' : ''}" style="--team:${tm.colour}"><b>${tm.emblem} ${esc(tm.name)}</b><span>${tm.score}</span><div class="lmem">${tm.members.map(id => { const p = player(id); return p ? `<span class="${c.typer === id ? 'typing' : ''}">${face(p.animal, 34)}</span>` : ''; }).join('')}</div></div>`).join('');
  const clue = c.word.clues[I18N.lang] || c.word.clues.en || '';
  const typer = c.typer && player(c.typer);
  // The answer: as a row of green tiles when the grid is full (or nobody got it), then what it means.
  const answer = c.reveal && !c.reveal.solvedBy ? `<span class="lans">${c.reveal.tokens.map(x => `<span class="lc g">${up(x)}</span>`).join('')}</span>` : '';
  const status = c.reveal ? `<p class="xstat ok lrev" lang="${esc(s.learning)}">${answer || up(c.reveal.word)} = ${esc(clue)}</p>`
    : typer ? `<p class="xstat">${esc(t('tv.lingoTyping', { name: typer.name, team: teamOf(c.turn).name }))}</p>` : '';
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('tv.clue'))} · ${esc(t('tv.word', { i: s.mini.i, n: s.mini.n }))}</small><b>${esc(clue)}</b></div>
      <div class="xinfo"><span>${esc(t('tv.lingoHint'))}</span></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${c.turn ? s.mini.left : ''}</div>
    </div>
    <div class="lingo"><div class="lgrid">${rows.join('')}</div><div class="lteams">${scores}</div></div>
    <div class="xfoot">${status}</div>`;
}

// ----- Fietsrace: two teams, two bikes, one canal -----
// A bike drawn in SVG (so it always faces the finish), with the team's riders above it.
const BIKE = c => `<svg class="bike" viewBox="0 0 64 40" aria-hidden="true"><g fill="none" stroke="#1b1f3b" stroke-width="3"><circle class="wheel" cx="13" cy="27" r="10"/><circle class="wheel" cx="51" cy="27" r="10"/></g><g fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M13 27 L26 12 L44 12 L51 27 M26 12 L32 27 L44 12 M32 27 L13 27"/><path d="M24 7 h8 M44 12 l-2 -6 h6"/></g></svg>`;
function raceScreen(s) {
  const c = s.mini.race;
  if (!c) return `<div class="xwait"><h2>${esc(t('mini.race.title'))}</h2></div>`;
  const lanes = c.teams.map(tm => {
    const riders = tm.members.map(id => { const p = player(id); return p ? face(p.animal, 44) : ''; }).join('');
    const wob = c.wobble[tm.id] && Date.now() - c.wobble[tm.id] < 900 ? ' wobble' : '';
    const won = c.winner === tm.id ? ' won' : '';
    return `<div class="lane-r" style="--team:${tm.colour}">
        <div class="lname"><b>${tm.emblem} ${esc(tm.name)}</b><span>${Math.round(tm.pos)}%</span></div>
        <div class="road"><div class="rider${wob}${won}" style="left:${(3 + tm.pos * 0.86).toFixed(1)}%"><div class="riders">${riders}</div>${BIKE(tm.colour)}</div><div class="finish" aria-hidden="true"></div></div>
      </div>`;
  }).join('<div class="canal" aria-hidden="true"><span>🦆</span><span>⛵</span></div>');
  const winner = c.winner && c.winner !== 'tie' ? c.teams.find(x => x.id === c.winner) : null;
  const status = c.winner ? `<p class="xstat ok">${esc(winner ? t('msg.raceWins', { team: winner.name }) : t('msg.raceTie'))}</p>` : `<p class="xstat">${esc(t('tv.raceHint'))}</p>`;
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('mini.label'))}</small><b>${esc(t('mini.race.title'))}</b></div>
      <div class="xinfo"></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${s.mini.left}</div>
    </div>
    <div class="track">${lanes}</div>
    <div class="xfoot">${status}</div>`;
}

// ----- Woordregen: words falling from the sky -----
// Each word falls from its own spot. Its position comes from its age on the game clock (sent with every
// update), so it carries on smoothly when the screen is redrawn, and stops when the game is paused.
let rainClock = { now: -1, at: 0 };
function rainScreen(s) {
  const c = s.mini.rain;
  if (!c) return `<div class="xwait"><h2>${esc(t('mini.rain.title'))}</h2></div>`;
  if (c.now !== rainClock.now) rainClock = { now: c.now, at: Date.now() };
  const now = c.now + (st.paused ? 0 : Date.now() - rainClock.at);
  const drops = c.drops.map(d => {
    const age = Math.max(0, now - d.born) / 1000;
    const who = d.caught.map(id => { const p = player(id); return p ? face(p.animal, 34) : ''; }).join('');
    return `<div class="drop${d.caught.length ? ' caught' : ''}" style="left:${d.x}%;animation-duration:${(c.fallMs / 1000).toFixed(2)}s;animation-delay:-${age.toFixed(2)}s" lang="${esc(s.learning)}">${esc(d.text)}${who ? `<span class="dwho">${who}</span>` : ''}</div>`;
  }).join('');
  const players = s.players.map(x => {
    const tp = c.topics[x.id];
    const last = c.last[x.id];
    const flash = last && Date.now() - last.at < 900 ? (last.ok ? ' ok' : ' no') : '';
    return `<div class="rp${flash}">${face(x.animal, 48)}<div><b>${esc(x.name)}</b><small>${tp ? esc(t('topic.' + tp)) : ''}</small></div><span class="rscore">${s.mini.scores[x.id] || 0}</span></div>`;
  }).join('');
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('mini.label'))}</small><b>${esc(t('mini.rain.title'))}</b></div>
      <div class="xinfo"><span>${esc(t('tv.rainHint'))}</span></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${s.mini.left}</div>
    </div>
    <div class="sky">${drops}</div>
    <div class="rplayers">${players}</div>`;
}

// ----- Koken: the kitchen -----
// The recipe on the left, in the learning language only: an ingredient's picture appears once it's in
// the pot. The pot on the right: whatever a player taps drops in (or bounces off, if it's wrong).
let cookEvent = 0, cookUntil = 0, cookAt = 0;
function cookScreen(s) {
  const c = s.mini.cook;
  if (!c || !c.dish) return `<div class="xwait"><h2>${esc(t('mini.koken.title'))}</h2></div>`;
  const ev = c.event || {};
  if (ev.at !== cookEvent) { cookEvent = ev.at; cookAt = Date.now(); cookUntil = Date.now() + 2600; setTimeout(() => { if (st && st.phase === 'cook') renderGame(); }, 2700); }
  const recent = Date.now() < cookUntil;
  const ago = `animation-delay:-${((Date.now() - cookAt) / 1000).toFixed(2)}s`;
  const who = id => { const p = player(id); return p ? face(p.animal, 40) : ''; };
  const lines = c.lines.map(l => {
    const done = l.got >= l.need;
    const dots = l.need > 1 ? `<span class="kdots" aria-hidden="true">${Array.from({ length: l.need }, (_, i) => `<i class="${i < l.got ? 'on' : ''}"></i>`).join('')}</span>` : '';
    return `<li class="${done ? 'done' : ''}"><span class="kimg" aria-hidden="true">${done ? l.img : ''}</span><span>${esc(l.text)}</span>${dots}${done ? '<b class="tick" aria-hidden="true">✓</b>' : ''}</li>`;
  }).join('');
  // The pot: what's in it floats in the soup; the latest drops in from above, or bounces off.
  const soup = c.pot.slice(-8).map((img, i) => `<span style="left:${12 + (i * 37) % 70}%;animation-delay:-${(i * 0.7).toFixed(1)}s">${img}</span>`).join('');
  let fly = '';
  if (recent && ev.type === 'in') fly = `<div class="kfly in" style="${ago}">${ev.img}<span class="kby">${who(ev.by)}</span></div>`;
  if (recent && ev.type === 'wrong') fly = `<div class="kfly out" style="${ago}">${ev.img}<span class="kby">${who(ev.by)}</span></div><div class="kpuff" style="${ago}">💨</div>`;
  const burnt = recent && ev.type === 'burnt';
  const ready = recent && ev.type === 'done';
  const pips = Array.from({ length: c.maxMess }, (_, i) => `<span class="pip${i < c.maxMess - c.mess ? ' on' : ''}" aria-hidden="true"></span>`).join('');
  let status;
  if (ready) status = `<p class="xstat ok">${esc(t('tv.dishDone', { dish: ev.name }))}</p>`;
  else if (burnt) status = `<p class="xstat bad">${esc(t('tv.burnt'))}</p>`;
  else if (recent && ev.type === 'wrong') status = `<p class="xstat bad" role="alert">${esc(t(ev.enough ? 'tv.tooMuch' : 'tv.mess'))}</p>`;
  else if (ev.type === 'time') status = `<p class="xstat bad">${esc(t('tv.cookTime'))}</p>`;
  else status = `<p class="xstat">${esc(t('ph.cookLook'))}</p>`;
  // The dish in the TV's language only once it's done (or burnt): before that it gives ingredients away.
  const trans = (c.dish.names && (c.dish.names[I18N.lang] || c.dish.names.en)) || '';
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('tv.recipe'))}</small><b class="${clueSize(c.dish.name)}" lang="${esc(s.learning)}">${esc(c.dish.name)}</b>${(ready || burnt) && trans && trans !== c.dish.name ? `<small class="ktrans">= ${esc(trans)}</small>` : ''}</div>
      <div class="xinfo"><div class="xpips">${pips}<span>${esc(t('tv.messes', { n: c.maxMess - c.mess }))}</span></div>
        <div class="kserved">🍽️ ${esc(t('tv.dishes', { n: c.dishes }))}</div></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${s.mini.left}</div>
    </div>
    <div class="kitchen">
      <ul class="krecipe" lang="${esc(s.learning)}">${lines}</ul>
      <div class="kstove">
        ${fly}
        <div class="kpot${burnt ? ' burnt' : ''}${ready ? ' ready' : ''}" style="${burnt || ready ? ago : ''}">
          <div class="ksteam" aria-hidden="true"><i></i><i></i><i></i></div>
          <div class="ksoup">${soup}</div>
          ${ready ? `<div class="kdish" style="${ago}">${c.dish.img}</div>` : ''}${burnt ? `<div class="kdish" style="${ago}">🔥</div>` : ''}
        </div>
      </div>
    </div>
    <div class="xfoot">${status}</div>`;
}

// Recipe lines: shrink a whole line (word, dots and tick) until it fits on the card.
function fitLines(root) {
  root.querySelectorAll('.krecipe li').forEach(li => {
    li.style.fontSize = '';
    let size = parseFloat(getComputedStyle(li).fontSize);
    while (li.scrollWidth > li.clientWidth + 1 && size > 12) { size *= 0.92; li.style.fontSize = size + 'px'; }
  });
}

// Shrinks text that doesn't fit on one line, so long words never wrap.
function fitText(root) {
  root.querySelectorAll('.fit').forEach(el => {
    const box = el.parentElement;
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    const room = box.clientWidth - 8;
    while (el.scrollWidth > room && size > 10) { size *= 0.92; el.style.fontSize = size + 'px'; }
  });
}

// After each redraw: fit the text, start the reeling in, and keep the fishing lines on their pieces.
let lineLoop = 0;
function afterCrossing() {
  const root = $('crossing');
  fitText(root);
  // The team stands on the plank (or bank) they've reached: when it's narrow, they huddle closer.
  const team = root.querySelector('.xteam');
  if (team) {
    const room = team.parentElement.clientWidth - 8, faces = team.children;
    if (team.scrollWidth > room && faces.length > 1) {
      const w = faces[0].getBoundingClientRect().width;
      team.style.gap = Math.max(-w * 0.55, (room - w * faces.length) / (faces.length - 1)) + 'px';
    }
  }
  const c = st && st.mini && st.mini.cross;
  const going = root.querySelector('.piece.going');
  const gap = root.querySelector('.plank.gap.now');
  if (going && gap && c) {
    going.style.animation = 'none';
    const a = going.getBoundingClientRect(), b = gap.getBoundingClientRect();
    going.style.setProperty('--dx', (b.left + b.width / 2 - (a.left + a.width / 2)) + 'px');
    going.style.setProperty('--dy', (b.top + b.height / 2 - (a.top + a.height / 2)) + 'px');
    going.style.animation = '';
    going.style.animationDuration = (c.landMs / 1000) + 's';
    going.style.animationDelay = -Math.min((Date.now() - landAt) / 1000, c.landMs / 1000) + 's';
  }
  if (!lineLoop) lineLoop = requestAnimationFrame(drawLines);
}
// Each player's line runs from the rod over their head to the piece they picked. Redrawn every frame,
// so it follows the bobbing and the reeling in.
function drawLines() {
  lineLoop = 0;
  const root = $('crossing');
  const svg = root.querySelector('.xlines');
  const c = st && st.phase === 'tiles' && st.mini && st.mini.cross;
  if (!svg || !c || root.hidden) return;
  const box = svg.getBoundingClientRect();
  const lines = [];
  for (const [pid, i] of Object.entries(c.picks)) {
    const who = root.querySelector(`.angler[data-pid="${pid}"]`);
    const piece = root.querySelector(`.piece[data-i="${i}"]`);
    const p = st.players.find(x => x.id === pid);
    if (!who || !piece || !p) continue;
    const a = who.getBoundingClientRect(), b = piece.getBoundingClientRect();
    const x1 = a.left + a.width * 0.8 - box.left, y1 = a.top - a.height * 0.6 - box.top; // rod tip
    const x2 = b.left + b.width / 2 - box.left, y2 = b.bottom - 4 - box.top;              // hook
    const col = ANIMALS[p.animal].color;
    const sag = Math.min(60, Math.abs(x2 - x1) * 0.15 + 20);
    lines.push(`<path d="M${a.left + a.width * 0.45 - box.left} ${a.top + 4 - box.top} L${x1} ${y1}" stroke="#7a4d27" stroke-width="5" stroke-linecap="round"/>`,
      `<path d="M${x1} ${y1} Q${(x1 + x2) / 2} ${(y1 + y2) / 2 + sag} ${x2} ${y2}" stroke="${col}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
      `<circle cx="${x2}" cy="${y2}" r="6" fill="${col}" stroke="#fff" stroke-width="2"/>`);
  }
  svg.innerHTML = lines.join('');
  lineLoop = requestAnimationFrame(drawLines);
}

$('center').onclick = e => {
  if (e.target.closest('#tolobby')) sock.emit('host:lobby');
  if (e.target.closest('#again')) sock.emit('host:again');
};
}
