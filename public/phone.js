{
const sock = io();
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
};
const canVib = 'vibrate' in navigator;
let me = store.get('dp-me', null);          // { code, pid, name }
const opts = Object.assign({ snd: true, vib: true, say: false }, store.get('dp-opts', {}));
let st = null;
let curQ = null;      // the question on screen
let nextQ = null;     // a question that arrived while feedback was showing
let feedbackUntil = 0;
let rolled = false;

SFX.enabled = opts.snd;
const params = new URLSearchParams(location.search);

// ----- joining -----
function showJoin(err) {
  $('play').hidden = true; $('join').hidden = false;
  if (!$('code').value) $('code').value = (params.get('room') || (me && me.code) || '').toUpperCase();
  if (!$('name').value) $('name').value = store.get('dp-name', '');
  $('jerr').textContent = err || '';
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
  sock.emit('p:join', { code, name, pid: old, animal: store.get('dp-animal', '') }, r => {
    $('jbtn').disabled = false;
    if (!r || r.err) { $('jerr').textContent = (r && r.err) || 'Could not join.'; return; }
    me = { code: r.code, pid: r.pid, name };
    store.set('dp-me', me);
    if (params.get('room')) history.replaceState(null, '', '/');
    $('join').hidden = true; $('play').hidden = false;
  });
};
function rejoin() {
  if (!me) return showJoin();
  if (params.get('room') && params.get('room').toUpperCase() !== me.code) return showJoin();
  sock.emit('p:join', { code: me.code, pid: me.pid, name: me.name }, r => {
    if (!r || r.err) { me = null; store.set('dp-me', null); showJoin(r && r.err); return; }
    $('join').hidden = true; $('play').hidden = false;
  });
}
sock.on('connect', rejoin);
sock.on('kicked', () => { me = null; store.set('dp-me', null); st = null; showJoin('You were removed from the game.'); });

// ----- sound, vibration and speech on this phone -----
const VIB = { coin: [35], bonus: [25, 40, 25], correct: [40, 50, 40], wrong: [220], lose: [120, 70, 120], yourturn: [90, 60, 90, 60, 160], star: [60, 40, 60, 40, 220], levelup: [30, 30, 30, 30, 30, 30, 200], dice: [20, 30, 20, 30, 20] };
function feel(s) {
  SFX.play(s);
  if (opts.vib && canVib && VIB[s]) { try { navigator.vibrate(VIB[s]); } catch (e) { /* */ } }
}
function toast(t) {
  if (!t) return;
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = t;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 1900);
}
sock.on('fx', o => { feel(o.s); toast(o.t); });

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
function syncOpts() { $('o-snd').checked = opts.snd; $('o-vib').checked = opts.vib; $('o-say').checked = opts.say; }
$('gear').onclick = () => { syncOpts(); $('leave').hidden = !st || st.phase !== 'lobby'; $('sheet').hidden = false; };
$('close').onclick = () => { $('sheet').hidden = true; };
$('sheet').onclick = e => { if (e.target === $('sheet')) $('sheet').hidden = true; };
['snd', 'vib', 'say'].forEach(k => {
  $('o-' + k).onchange = () => {
    opts[k] = $('o-' + k).checked; store.set('dp-opts', opts); SFX.enabled = opts.snd;
    if (k === 'snd' && opts.snd) { SFX.unlock(); SFX.play('coin'); }
    if (k === 'vib' && opts.vib && canVib) navigator.vibrate(60);
    if (k === 'say' && opts.say) Voice.say('Hallo!');
  };
});
$('leave').onclick = () => { sock.emit('p:leave'); me = null; store.set('dp-me', null); st = null; $('sheet').hidden = true; showJoin(); };

// ----- game state -----
sock.on('state', s => {
  const was = st;
  st = s;
  if (!was || was.turn !== s.turn || was.phase !== s.phase) rolled = false;
  render();
});

function mine() { return st && me && st.players.find(p => p.id === me.pid); }
function player(id) { return st.players.find(p => p.id === id); }

function render() {
  const p = mine();
  if (!p) return;
  $('pz').hidden = !st.paused;
  document.body.classList.toggle('paused', !!st.paused);
  $('who').innerHTML = `${face(p.animal, 40)}<div><b>${esc(p.name)}</b><small>${esc(LEVEL_NAMES[p.level])}</small></div>`;
  $('nums').innerHTML = st.phase === 'lobby' ? '' : `<span class="s">★ ${p.stars}</span><span class="c">● ${p.coins}</span>`;
  if (curQ) return; // the question screen draws itself
  $('main').innerHTML = screen(p);
}

function screen(p) {
  const s = st;
  const t = player(s.turn);
  switch (s.phase) {
    case 'lobby': {
      const taken = s.players.filter(x => x.id !== p.id).map(x => x.animal);
      return `<h2>You’re in!</h2><p>Pick your character and level, then wait for the TV to start.</p>
        <div class="animals">${ANIMAL_IDS.map(a => `<button data-animal="${a}" aria-pressed="${a === p.animal}"${taken.includes(a) ? ' disabled' : ''}>${face(a, 54)}${esc(ANIMALS[a].name)}</button>`).join('')}</div>
        <div class="lvl"><button data-lvl="-1" aria-label="Easier"${p.level <= 1 ? ' disabled' : ''}>−</button><div><b>Level ${p.level} · ${esc(LEVEL_NAMES[p.level])}</b><small>${esc(LEVEL_INFO[p.level])}</small></div><button data-lvl="1" aria-label="Harder"${p.level >= 5 ? ' disabled' : ''}>+</button></div>
        <p>Your level goes up after 3 right answers in a row and down after 2 wrong ones. It’s saved for next time.</p>`;
    }
    case 'turn':
      if (t && t.id === p.id) return `<h2>Your turn!</h2><button class="btn roll" id="roll"${rolled ? ' disabled' : ''}>Roll!</button>`;
      return `${t ? face(t.animal, 110) : ''}<h2>${esc(t ? t.name : '')}’s turn</h2><p>Watch the TV</p>`;
    case 'moving':
      return `<div class="dice">${s.dice}</div><h2>${t && t.id === p.id ? 'You rolled ' + s.dice : esc(t ? t.name : '') + ' rolled ' + s.dice}</h2>`;
    case 'star':
      if (t && t.id === p.id) return `<div class="dice">★</div><h2>Buy the star for ${s.starCost} coins?</h2><button class="btn" id="buy">Buy the star</button><button class="btn sec" id="nobuy">Not now</button>`;
      return `<div class="dice">★</div><h2>${esc(t ? t.name : '')} reached the star</h2>`;
    case 'question':
      if (s.q && s.q.pid === p.id) return s.reveal ? `<h2>${s.reveal.correct ? 'Nice!' : 'Next time!'}</h2>` : '<h2>Get ready…</h2>';
      return `${t ? face(t.animal, 90) : ''}<h2>${esc(t ? t.name : '')} is answering</h2><p>Do you know it too?</p>`;
    case 'intro':
      return s.mini.type === 'listen'
        ? '<h3 class="ask">Minigame</h3><h2>Luister goed!</h2><p>Listen to the TV and pick what the word means. Fastest right answer gets a bonus.</p>'
        : '<h3 class="ask">Minigame</h3><h2>Snel, snel!</h2><p>Answer as many questions as you can in 30 seconds.</p>';
    case 'listen':
      return s.reveal ? `<h2>“${esc(s.reveal.nl)}”</h2><p>means “${esc(s.reveal.answer)}”</p>` : '<h2>Listen to the TV…</h2>';
    case 'speed':
      return `<h2>${s.mini.left}s left</h2><p>Score: ${s.mini.scores[p.id] || 0}</p>`;
    case 'miniend': {
      const r = s.mini.result.find(x => x.id === p.id);
      return r ? `<p>Minigame</p><div class="place">${ordinal(r.place)}</div><h2>${r.score} point${r.score === 1 ? '' : 's'}</h2><p>${r.prize ? '+' + r.prize + ' coins' : 'No coins this time'}</p>` : '';
    }
    case 'end': {
      const r = s.ranking.find(x => x.id === p.id);
      return r ? `<p>Game over</p><div class="place">${ordinal(r.place)}</div><h2>${r.place === 1 ? 'You win!' : 'Well played!'}</h2><p>★ ${p.stars} · ● ${p.coins}</p>` : '';
    }
    default: return '';
  }
}

$('main').onclick = e => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.id === 'roll') { rolled = true; b.disabled = true; sock.emit('p:roll'); return; }
  if (b.id === 'buy') { b.disabled = true; sock.emit('p:star', true); return; }
  if (b.id === 'nobuy') { b.disabled = true; sock.emit('p:star', false); return; }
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

function showQ(q) {
  q.ms = Math.max(300, q.ms - (Date.now() - q.recv));
  curQ = q; nextQ = null;
  const ask = q.ctx === 'listen' ? 'What did the TV say?' : q.dir === 'nl' ? 'What does this mean in English?' : 'How do you say this in Dutch?';
  const two = q.options.length <= 4 && q.options.every(o => o.length <= 12);
  $('main').innerHTML = `<p class="ask">${esc(ask)}</p>${q.text ? `<div class="prompt">${esc(q.prompt)}</div>` : ''}
    <div class="timer"><i style="--from:${(q.ms / q.total).toFixed(3)};animation-duration:${q.ms}ms"></i></div>
    <div class="opts${two ? ' two' : ''}">${q.options.map((o, i) => `<button class="opt" data-opt="${i}">${esc(o)}</button>`).join('')}</div>
    <p class="feedback" id="fb" aria-live="assertive"></p>`;
  if (opts.say && q.nl) Voice.say(q.nl);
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
  if (fb) { fb.textContent = r.correct ? 'Goed zo!' : r.timeout ? 'Time’s up!' : 'Oops! It’s “' + r.answer + '”'; fb.className = 'feedback ' + (r.correct ? 'ok' : 'bad'); }
  feel(r.correct ? 'correct' : 'wrong');
  if (opts.say && r.nl && curQ.dir === 'en') Voice.say(r.nl);
  const hold = curQ.ctx === 'speed' ? (r.correct ? 500 : 1300) : 1600;
  feedbackUntil = Date.now() + hold;
  const id = curQ.id;
  setTimeout(() => {
    if (!curQ || curQ.id !== id) return;
    curQ = null;
    if (nextQ) showQ(nextQ); else render();
  }, hold);
});

if (!me) showJoin();
}
