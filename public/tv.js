{
const sock = io();
const $ = id => document.getElementById(id);
let st = null;
let started = false;
let publicUrl = '';
let host = null;
try { host = JSON.parse(localStorage.getItem('dp-host') || 'null'); } catch (e) { /* */ }

fetch('/config.json').then(r => r.json()).then(c => { publicUrl = c.publicUrl || ''; if (st) renderLobby(); }).catch(() => {});

// ----- connecting as the TV -----
function create() {
  sock.emit('host:create', null, r => {
    host = r;
    try { localStorage.setItem('dp-host', JSON.stringify(r)); } catch (e) { /* */ }
  });
}
function join() {
  if (host) sock.emit('host:rejoin', host, r => { if (!r.ok) create(); });
  else create();
}
$('go').onclick = () => {
  SFX.unlock();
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
  const t = ++sayToken;
  Voice.stop();
  await Voice.say(text);
  if (repeat && t === sayToken) { await new Promise(r => setTimeout(r, 1400)); if (t === sayToken) await Voice.say(text, 0.7); }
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
  if (natural) bits.push('natural');
  if (/BE/i.test(v.lang.split(/[-_]/)[1] || '')) bits.push('Flemish');
  return bits.join(' · ');
}
function fillVoices() {
  const v = Voice.list();
  const cur = Voice.current;
  $('voice').innerHTML = v.length
    ? v.map(x => `<option value="${esc(x.name)}" title="${esc(x.name)}"${cur && x.name === cur.name ? ' selected' : ''}>${esc(shortVoice(x))}</option>`).join('')
    : '<option value="">No Dutch voice on this device</option>';
  $('voice').title = cur ? cur.name : '';
}
fillVoices();
Voice.onchange = fillVoices;
$('voice').onchange = () => { Voice.choose($('voice').value); $('voice').title = $('voice').value; say('Hallo! Welkom bij het spel.'); };
$('testv').onclick = () => say('Hallo! Welkom bij het spel.');

// ----- lobby controls -----
$('rounds').onchange = () => sock.emit('host:settings', { rounds: +$('rounds').value });
$('dir').onchange = () => sock.emit('host:settings', { dir: $('dir').value });
$('start').onclick = () => sock.emit('host:start');
$('plist').onclick = e => { const b = e.target.closest('[data-kick]'); if (b) sock.emit('host:kick', b.dataset.kick); };
$('skip').onclick = () => sock.emit('host:skip');
const togglePause = () => { if (st && !['lobby', 'end'].includes(st.phase)) sock.emit('host:pause', !st.paused); };
$('pause').onclick = togglePause;
$('resume').onclick = togglePause;
document.addEventListener('keydown', e => {
  if ((e.key === 'p' || e.key === 'P' || e.key === ' ') && !e.target.closest('button,select,input')) { e.preventDefault(); togglePause(); }
});
let endArmed = 0;
$('end').onclick = () => {
  if (Date.now() - endArmed < 3000) { sock.emit('host:lobby'); $('end').textContent = 'End game'; return; }
  endArmed = Date.now();
  $('end').textContent = 'Tap again to end';
  setTimeout(() => { $('end').textContent = 'End game'; }, 3000);
};

sock.on('state', s => { st = s; render(); });

function render() {
  const lobby = st.phase === 'lobby';
  $('lobby').hidden = !lobby;
  if (lobby) { showJoin(false); $('paused').hidden = true; document.body.classList.remove('paused'); tvPausedAt = 0; }
  $('game').hidden = lobby;
  lobby ? renderLobby() : renderGame();
}

function joinInfo() {
  const base = (publicUrl || location.origin).replace(/\/$/, '');
  return { url: base + '/?room=' + st.code, short: base.replace(/^https?:\/\//, '') };
}
function setQr(img, url) { if (img.dataset.u !== url) { img.src = '/qr.svg?t=' + encodeURIComponent(url); img.dataset.u = url; } }

// A full-screen QR code during the game, for latecomers and phones that need to rejoin.
function showJoin(on) {
  $('joinov').hidden = !on;
  if (!on || !st) return;
  const j = joinInfo();
  setQr($('qr2'), j.url);
  $('code2').textContent = st.code;
  $('url2').textContent = 'or go to ' + j.short + ' and type the room code';
}
$('joinbtn').onclick = () => showJoin($('joinov').hidden);
$('joinclose').onclick = () => showJoin(false);
document.addEventListener('keydown', e => {
  if (!st || st.phase === 'lobby' || e.target.closest('select,input')) return;
  if (e.key === 'j' || e.key === 'J') showJoin($('joinov').hidden);
  if (e.key === 'Escape') showJoin(false);
});

function renderLobby() {
  if (!st) return;
  const j = joinInfo();
  $('code').textContent = st.code;
  setQr($('qr'), j.url);
  $('url').textContent = 'or go to ' + j.short + ' and type the room code';
  $('lhwarn').hidden = !!publicUrl || !/^(localhost|127\.|\[::1\])/.test(location.hostname);
  $('pcount').textContent = st.players.length ? st.players.length + ' player' + (st.players.length > 1 ? 's' : '') : 'Players';
  $('plist').innerHTML = st.players.length
    ? st.players.map(p => `<div class="pcard${p.on ? '' : ' off'}">${face(p.animal, 52)}<div><b>${esc(p.name)}</b><small>${esc(LEVEL_NAMES[p.level])}${p.on ? '' : ' · offline'}</small></div><button data-kick="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">×</button></div>`).join('')
    : '<p class="empty">Waiting for players to join…</p>';
  $('rounds').value = String(st.settings.rounds);
  $('dir').value = st.settings.dir;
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
  const b = $('board');
  b.insertAdjacentHTML('afterbegin', st.board.map((t, i) => {
    const [c, r] = cellOf(i);
    const lbl = t === 'blue' ? '+3' : t === 'red' ? '−3' : t === 'q' ? '?' : 'START';
    return `<div class="sp ${t}" id="sp${i}" style="grid-column:${c};grid-row:${r}"><span class="lbl">${lbl}</span><div class="toks"></div></div>`;
  }).join(''));
  built = true;
}
const lastPos = {};
function renderBoard() {
  if (!built) buildBoard();
  st.board.forEach((t, i) => {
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
  st.players.forEach(p => { lastPos[p.id] = p.pos; });
}

function name(pid) { const p = st.players.find(x => x.id === pid); return p ? p.name : ''; }
function player(pid) { return st.players.find(x => x.id === pid); }
let qKey = '', qStart = 0, tvPausedAt = 0;

function renderGame() {
  // Keep the TV's question timer in step with pauses.
  if (st.paused && !tvPausedAt) { tvPausedAt = Date.now(); Voice.stop(); }
  if (!st.paused && tvPausedAt) { qStart += Date.now() - tvPausedAt; tvPausedAt = 0; }
  document.body.classList.toggle('paused', !!st.paused);
  $('paused').hidden = !st.paused;
  $('pause').hidden = st.phase === 'end';
  $('pause').textContent = st.paused ? 'Resume' : 'Pause';
  renderBoard();
  $('round').textContent = 'Round ' + Math.min(st.round, st.rounds) + ' of ' + st.rounds;
  $('msg').textContent = st.msg;
  $('skip').hidden = !['turn', 'star'].includes(st.phase);
  $('standings').innerHTML = st.players.map(p => `<div class="st${p.id === st.turn ? ' now' : ''}${p.on ? '' : ' off'}">${face(p.animal, 48)}<b>${esc(p.name)}</b><div class="nums"><span class="s">★ ${p.stars}</span><span class="c">● ${p.coins}</span></div><small>${esc(LEVEL_NAMES[p.level])}${p.on ? '' : ' · offline'}</small></div>`).join('');
  $('center').innerHTML = center();
}

function center() {
  const s = st;
  const p = player(s.turn);
  switch (s.phase) {
    case 'turn':
      return `${face(p.animal, 120)}<h2>${esc(p.name)}’s turn</h2><p>Roll the dice on your phone</p>`;
    case 'moving':
      return `<div class="dice">${s.dice}</div><h3>${esc(p.name)} moves ${s.dice} space${s.dice > 1 ? 's' : ''}</h3>`;
    case 'star':
      return `<div class="word">★</div><h2>${esc(p.name)} reached the star</h2><p>Buy it for ${s.starCost} coins? Decide on your phone.</p>`;
    case 'question': {
      const q = s.q;
      const label = q.dir === 'nl' ? 'What does this mean in English?' : 'How do you say this in Dutch?';
      if (s.reveal) {
        const r = s.reveal;
        return `<h3>${esc(label)}</h3><div class="word">${esc(r.prompt)}</div><h2 class="${r.correct ? 'ok' : 'bad'}">${r.correct ? 'Correct!' : 'Not this time'}</h2><p>${esc(r.prompt)} = <b>${esc(r.answer)}</b></p>`;
      }
      const k = q.pid + q.at;
      if (k !== qKey) { qKey = k; qStart = Date.now(); }
      const gone = ((Date.now() - qStart - (tvPausedAt ? Date.now() - tvPausedAt : 0)) / 1000).toFixed(2);
      return `<h3>${esc(name(q.pid))} · ${esc(label)}</h3><div class="word">${esc(q.prompt)}</div><div class="timer"><i style="animation-duration:${q.time}s;animation-delay:-${gone}s"></i></div><p>${q.n} choices on ${esc(name(q.pid))}’s phone</p>`;
    }
    case 'intro':
      return s.mini.type === 'listen'
        ? `<h3>Minigame</h3><h2>Luister goed!</h2><p>The TV says a Dutch word. Pick what it means on your phone. The fastest right answer earns a bonus point.</p>`
        : `<h3>Minigame</h3><h2>Snel, snel!</h2><p>30 seconds of questions, each at your own level. Every right answer is a point.</p>`;
    case 'listen': {
      if (s.reveal) {
        const r = s.reveal;
        return `<h3>Word ${s.mini.i} of ${s.mini.n}</h3><div class="word">${esc(r.nl)}</div><h2>= ${esc(r.answer)}</h2>${r.fastest ? `<p>Fastest: <b>${esc(r.fastest)}</b></p>` : '<p>Nobody got this one</p>'}`;
      }
      return `<h3>Word ${s.mini.i} of ${s.mini.n}</h3><svg width="120" height="120" viewBox="0 0 24 24" fill="none" stroke="#ffd23f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg><h2>Listen…</h2><div class="row">${s.players.map(x => `<div class="who${x.answered ? ' ok' : ''}">${face(x.animal, 64)}${esc(x.name)}</div>`).join('')}</div>`;
    }
    case 'speed': {
      const max = Math.max(5, ...Object.values(s.mini.scores));
      return `<h3>Snel, snel!</h3><div class="word">${s.mini.left}</div><div class="bars">${s.players.map(x => `<div class="bar">${face(x.animal, 40)}<span><i style="width:${(s.mini.scores[x.id] || 0) / max * 100}%;background:${ANIMALS[x.animal].color}"></i></span><b>${s.mini.scores[x.id] || 0}</b></div>`).join('')}</div>`;
    }
    case 'miniend':
      return `<h2>Minigame results</h2><div class="results">${s.mini.result.map(r => { const x = player(r.id); return x ? `<div class="res"><span class="pl">${ordinal(r.place)}</span>${face(x.animal, 44)}<span>${esc(x.name)} · ${r.score} pt${r.score === 1 ? '' : 's'}</span><em>${r.prize ? '+' + r.prize + ' ●' : ''}</em></div>` : ''; }).join('')}</div>`;
    case 'end': {
      const rk = s.ranking.map(r => ({ ...r, p: player(r.id) })).filter(r => r.p);
      const top = rk.slice(0, 3);
      const order = top.length === 3 ? [top[1], top[0], top[2]] : top.length === 2 ? [top[1], top[0]] : top;
      const h = { 1: 22, 2: 15, 3: 10 };
      return `<h2>${esc(rk[0] ? rk[0].p.name : '')} wins!</h2><div class="podium">${order.map(r => `<div class="pod">${face(r.p.animal, 90)}<b>${esc(r.p.name)}</b><small>★ ${r.p.stars} · ● ${r.p.coins}</small><div style="height:${h[r.place] || 8}vmin">${r.place}</div></div>`).join('')}</div>${rk.length > 3 ? `<p>${rk.slice(3).map(r => ordinal(r.place) + ' ' + esc(r.p.name)).join(' · ')}</p>` : ''}<button class="big" onclick="document.dispatchEvent(new Event('tolobby'))">Back to lobby</button>`;
    }
    default:
      return '';
  }
}
document.addEventListener('tolobby', () => sock.emit('host:lobby'));
}
