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
  // Game screens may want these too (like Teken het's ink, which arrives this way).
  Games.all().forEach(g => { if (g.tv && g.tv.onTv) g.tv.onTv(o); });
  // o.key: the game waits for this line to be said, so tell it when it's done (or at once, if there's no sound yet).
  const said = () => { if (o.key) sock.emit('host:said', o.key); };
  if (!started) return said();
  if (o.s) SFX.play(o.s);
  if (o.say) setTimeout(() => say(o.say, o.repeat).then(said), o.delay || 0);
  else said();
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
    // The top bar's is an icon (with its words for screen readers); the lobby's has words.
    if (b.classList.contains('icon')) { b.textContent = sound.mute ? '🔇' : '🔊'; b.title = t(sound.mute ? 'tv.unmute' : 'tv.mute').replace('🔇', '').trim(); b.setAttribute('aria-label', b.title); }
    else b.textContent = t(sound.mute ? 'tv.unmute' : 'tv.mute');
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
  const play = e.target.closest('[data-play]');
  if (play) { if (!play.disabled) { showMinis(false); sock.emit('host:play', play.dataset.play); } return; }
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
// The menu (☰): join, TV settings and ending the game. Closes on a choice, a tap outside it, or Escape.
const showMenu = open => { $('menu').hidden = !open; $('menubtn').setAttribute('aria-expanded', open); if (open) $('menu').querySelector('button').focus(); };
$('menubtn').onclick = e => { e.stopPropagation(); showMenu($('menu').hidden); };
document.addEventListener('click', e => { if (!$('menu').hidden && !e.target.closest('.menuwrap')) showMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('menu').hidden) { showMenu(false); $('menubtn').focus(); } });
let endArmed = 0;
$('end').onclick = () => {
  if (Date.now() - endArmed < 3000) { showMenu(false); sock.emit('host:lobby'); $('end').textContent = t('tv.end'); return; }
  endArmed = Date.now();
  $('end').textContent = t('tv.endConfirm');
  setTimeout(() => { $('end').textContent = t('tv.end'); }, 3000);
};

sock.on('state', s => { st = s; render(); });

// Which music fits each part of the game: none over the results and the end, which have their own
// fanfare. During a minigame, the minigame says (`music` in its file in minigames/, null for quiet).
const MUSIC = { lobby: 'lobby', turn: 'board', moving: 'board', fork: 'board', star: 'board', question: 'board', intro: 'mini' };
function track() {
  const game = Games.at(st.phase);
  if (!game) return MUSIC[st.phase] || null;
  return 'music' in game.tv ? game.tv.music : (st.mini && st.mini.music) || null;
}

function render() {
  if (!st || !textReady) return;
  if (started) { Music.play(track()); Music.pause(!!st.paused); }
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
$('joinbtn').onclick = () => { showMenu(false); showJoin($('joinov').hidden); };
$('joinclose').onclick = () => showJoin(false);

// TV settings: voice, screen language and volume. Opened from the lobby or during a game.
function showSettings(on) {
  $('setov').hidden = !on;
  cover('settings', on);
  if (on) { fillVoices(); applySound(); setTimeout(() => $('setclose').focus(), 0); }
}
$('setbtn').onclick = () => showSettings(true);
$('setbtn2').onclick = () => { showMenu(false); showSettings(true); };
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
  // Each minigame: a tick to include it in games, and ▶ to play just that one now (minigame mode), which
  // needs enough players in the lobby (and the right learning language, for games written in one).
  const inLobby = st.players.filter(x => x.on).length;
  const minis = st.minigames.map(m => {
    const title = t('mini.' + m.id + '.title');
    const why = !inLobby ? t('tv.playNeedsPlayers') : m.minPlayers > inLobby ? t('tv.sidesMin', { n: m.minPlayers }) : m.learning && !m.learning.includes(st.learning) ? t('tv.playWrongLang') : '';
    return `<div class="mline"><button class="mrow" data-mini="${esc(m.id)}" aria-pressed="${st.settings.minigames.includes(m.id)}"><span class="box" aria-hidden="true"></span>${esc(title)}${m.team ? `<small>${esc(t('tv.team'))}</small>` : ''}${m.minPlayers > 1 ? `<small>${esc(t('tv.sidesMin', { n: m.minPlayers }))}</small>` : ''}</button><button class="mplay" data-play="${esc(m.id)}" aria-label="${esc(t('tv.playNow', { game: title }))}" title="${esc(why || t('tv.playNow', { game: title }))}"${why ? ' disabled' : ''}>▶</button></div>`;
  }).join('');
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
const spaceLabel = type => type === 'blue' ? '+3' : type === 'red' ? '−3' : type === 'q' ? '?' : type === 'duel' ? '⚔' : `<span data-i18n="space.start">${esc(t('space.start'))}</span>`;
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
  el.querySelectorAll('.sp, .fscene, #ftoks, .lm, .bridgesign').forEach(x => x.remove());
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
    const lm = st.landmark && UI.age('landmark:' + st.landmark.at) < 3500 ? st.landmark.i : -1;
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
  // The drawbridge: while it's open, its way is closed (dimmed), with a sign in Dutch and its meaning.
  if (b.bridge) {
    const open = !!st.bridgeOpen;
    b.bridge.spaces.forEach(i => $('sp' + i).classList.toggle('shut', open));
    let sign = $('bridgesign');
    if (!sign) { $('board').insertAdjacentHTML('beforeend', `<div class="bridgesign${b.bridge.x > 70 ? ' edge' : ''}" id="bridgesign" style="left:${b.bridge.x}%;top:${b.bridge.y}%"></div>`); sign = $('bridgesign'); }
    sign.hidden = !open;
    const html = `<span class="bsi">🚧</span><span class="bst" lang="nl">De brug is open${I18N.lang === 'nl' ? '' : `<small>= ${esc(t('tv.bridgeOpenMeans'))}</small>`}</span>`;
    if (open && sign.innerHTML !== html) sign.innerHTML = html;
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

// Redrawing a screen makes new elements, and a new element's CSS animations start from the beginning: with
// a redraw every second for the timer, everything would keep popping. So animations that were already on
// screen carry on where they were (or stay finished). It's the same animation if it's on the same place, with the
// same classes and text, in one redraw after another. Animations with their own animation-delay in
// a style attribute time themselves, and are left alone.
const motion = new Map(); // per redrawn element: animation -> when it started
function keepMotion(root) {
  const was = motion.get(root) || new Map(), now = performance.now(), is = new Map();
  for (const a of root.getAnimations({ subtree: true })) {
    const el = a.effect && a.effect.target;
    if (!a.animationName || !el || el === root || el.style.animationDelay) continue;
    let where = '';
    for (let x = el; x && x !== root; x = x.parentElement) where += [...x.parentElement.children].indexOf(x) + '.';
    const key = [where, el.className.baseVal == null ? el.className : el.className.baseVal, a.effect.pseudoElement, a.animationName, el.textContent].join('|');
    const from = was.has(key) ? was.get(key) : now;
    is.set(key, from);
    if (from < now) a.currentTime = now - from;
  }
  motion.set(root, is);
}

function renderGame() {
  // Keep the TV's question timer in step with pauses.
  if (st.paused && !tvPausedAt) { tvPausedAt = Date.now(); Voice.stop(); }
  if (!st.paused && tvPausedAt) { qStart += Date.now() - tvPausedAt; tvPausedAt = 0; }
  document.body.classList.toggle('paused', !!st.paused);
  $('paused').hidden = !st.paused;
  $('pause').hidden = st.phase === 'end';
  // Minigame instructions, and most minigames (see public/games/), replace the board with a full-size screen.
  const game = Games.at(st.phase);
  // Results (after a minigame, and the end of the game) need more room than the board's centre panel:
  // they get the whole screen. So does everything in minigame mode, where the board never shows.
  const ownScreen = st.phase === 'intro' || !!(game && game.tv && game.tv.full);
  const full = ownScreen || !!st.solo || st.phase === 'miniend' || st.phase === 'end';
  $('board').hidden = full;
  $('stage').hidden = !full;
  if (full) $('stage').innerHTML = st.phase === 'intro' ? introScreen(st) : ownScreen ? game.tv.screen(st) : `<div class="center">${center()}</div>`;
  if (full && game && game.tv.after) game.tv.after($('stage'), st);
  if (full) keepMotion($('stage')); else motion.delete($('stage'));
  renderBoard();
  $('round').textContent = st.solo ? t('tv.soloMode') : t('tv.round', { n: Math.min(st.round, st.rounds), total: st.rounds });
  $('msg').textContent = I18N.msg(st.msg);
  // Vervoeg!'s table waits for everyone's Ready; the TV can move on.
  const tableUp = st.phase === 'conj' && st.mini && st.mini.conj && st.mini.conj.reveal;
  $('skip').hidden = !['turn', 'star', 'fork', 'pass'].includes(st.phase) && !(st.phase === 'intro' && st.mini.ready) && !tableUp;
  $('skip').textContent = st.phase === 'intro' ? t('tv.startNow') : tableUp ? t('tv.next') : t('tv.skip');
  const standings = st.players.map(p => {
    // A player whose phone has disconnected can be removed, with a second tap to confirm.
    const armed = kickArmed.id === p.id && Date.now() < kickArmed.until;
    const kick = p.on ? '' : `<button class="kick${armed ? ' armed' : ''}" data-kick="${esc(p.id)}" aria-label="${esc(t('tv.remove', { name: p.name }))}">${armed ? esc(t('tv.removeConfirm')) : '×'}</button>`;
    return `<div class="st${p.id === st.turn ? ' now' : ''}${p.on ? '' : ' off'}">${face(p.animal, 48)}<b>${esc(p.name)}</b><div class="nums"><span class="s">★ ${p.stars}</span><span class="c">● ${p.coins}</span></div><small>${esc(levelLine(p))}</small>${p.id === st.turn ? `<em class="nowtag">${esc(t('tv.turnNow'))}</em>` : ''}${kick}</div>`;
  }).join('');
  // Only redraw when something changed, so a button isn't replaced while someone is tapping it.
  if (standings !== $('standings').dataset.h) { $('standings').innerHTML = standings; $('standings').dataset.h = standings; }
  if (!st.solo) { $('center').innerHTML = center(); keepMotion($('center')); }
  // A long word (welterusten, ziekenhuis…) shrinks to fit the panel instead of spilling out of it.
  document.querySelectorAll('.center .word').forEach(el => {
    el.style.fontSize = '';
    const room = el.clientWidth, need = el.scrollWidth;
    if (need > room) el.style.fontSize = (parseFloat(getComputedStyle(el).fontSize) * room / need * 0.96) + 'px';
  });
}

// "What does this mean in English?" when the prompt is in the language being learned, otherwise
// "How do you say this in Dutch?".
const askLabel = q => (q.from === q.learning ? t('q.ask.meaning', { lang: lang(q.to) }) : t('q.ask.say', { lang: lang(q.to) }));

// Something for everyone between turns: the drawbridge (in Dutch, with its meaning), or the message.
function announcement(s) {
  const k = s.msg && s.msg.k;
  if (k === 'msg.bridgeOpen' || k === 'msg.bridgeClosed') {
    const open = k === 'msg.bridgeOpen';
    const meaning = I18N.lang === 'nl' ? '' : `<p>= ${esc(t(open ? 'tv.bridgeOpenMeans' : 'tv.bridgeClosedMeans'))}</p>`;
    return `<div class="word" aria-hidden="true">${open ? '🚧' : '🌉'}</div><h2 lang="nl">${open ? 'De brug is open!' : 'De brug is weer dicht.'}</h2>${meaning}`;
  }
  return s.msg ? `<h2>${esc(I18N.msg(s.msg))}</h2>` : '';
}

function center() {
  const s = st;
  const p = player(s.turn);
  switch (s.phase) {
    case 'turn':
      // Between turns (nobody's turn): an announcement, like the drawbridge opening.
      if (!p) return announcement(s);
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
    default: {
      // A game that draws in the centre panel (like the listening game), see public/games/.
      const game = Games.at(s.phase);
      return game && game.tv && !game.tv.full ? game.tv.screen(s) : '';
    }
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

// What the game screens in public/games/ can use (see Games in common.js).
Object.defineProperty(UI, 'st', { get: () => st }); // the latest state (Object.assign would copy it once)
Object.assign(UI, {
  sock, $, t, lang,
  player,
  render: () => { if (st) renderGame(); },
  // A clue's size depends only on its length, so it stays the same for a whole stretch.
  clueSize: text => (text.length <= 22 ? '' : text.length <= 40 ? 'm' : 's'),
});

// The centre panel's buttons, on the board or full size (minigame mode).
const centreClick = e => {
  if (e.target.closest('#tolobby')) sock.emit('host:lobby');
  if (e.target.closest('#again')) sock.emit('host:again');
};
$('center').onclick = centreClick;
$('stage').addEventListener('click', centreClick);
}
