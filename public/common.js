// Shared by the TV and phone pages: characters, levels, sounds and small helpers.

const ANIMALS = {
  kat: { name: 'Kat', en: 'cat', color: '#ff7a1a' },
  hond: { name: 'Hond', en: 'dog', color: '#3b82f6' },
  uil: { name: 'Uil', en: 'owl', color: '#9b5de5' },
  vos: { name: 'Vos', en: 'fox', color: '#e5484d' },
  kikker: { name: 'Kikker', en: 'frog', color: '#22b573' },
  beer: { name: 'Beer', en: 'bear', color: '#a86f4c' },
  konijn: { name: 'Konijn', en: 'rabbit', color: '#e8b400' },
  eend: { name: 'Eend', en: 'duck', color: '#14b8d4' },
};
const ANIMAL_IDS = Object.keys(ANIMALS);

// Level names and descriptions are in the locale files: level.1 … level.5 and level.info.1 … level.info.5.

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// A simple drawn face for each animal.
function face(animal, size) {
  const a = ANIMALS[animal] || ANIMALS.kat;
  const c = a.color;
  const ink = '#1b1f3b';
  let ears = '', eyes = `<circle cx="38" cy="56" r="5.5" fill="${ink}"/><circle cx="62" cy="56" r="5.5" fill="${ink}"/>`;
  let nose = `<ellipse cx="50" cy="68" rx="6" ry="4.5" fill="${ink}"/>`;
  let extra = '';
  switch (animal) {
    case 'kat': ears = `<path d="M22 44 L26 10 L48 30Z M78 44 L74 10 L52 30Z" fill="${c}"/><path d="M28 34 L30 18 L41 29Z M72 34 L70 18 L59 29Z" fill="#ffd2b3"/>`;
      extra = `<path d="M20 66h16M20 72h16M64 66h16M64 72h16" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>`; break;
    case 'hond': ears = `<ellipse cx="20" cy="54" rx="11" ry="22" fill="#1e3a8a" transform="rotate(14 20 54)"/><ellipse cx="80" cy="54" rx="11" ry="22" fill="#1e3a8a" transform="rotate(-14 80 54)"/>`;
      extra = `<ellipse cx="50" cy="74" rx="14" ry="10" fill="#dbeafe"/>`; nose = `<ellipse cx="50" cy="70" rx="7" ry="5" fill="${ink}"/>`; break;
    case 'uil': ears = `<path d="M24 34 L22 12 L40 28Z M76 34 L78 12 L60 28Z" fill="${c}"/>`;
      eyes = `<circle cx="36" cy="54" r="13" fill="#fff"/><circle cx="64" cy="54" r="13" fill="#fff"/><circle cx="36" cy="54" r="6.5" fill="${ink}"/><circle cx="64" cy="54" r="6.5" fill="${ink}"/>`;
      nose = `<path d="M44 66 L56 66 L50 76Z" fill="#ffb000"/>`; break;
    case 'vos': ears = `<path d="M18 48 L22 6 L46 30Z M82 48 L78 6 L54 30Z" fill="${c}"/><path d="M25 36 L27 16 L39 30Z M75 36 L73 16 L61 30Z" fill="#fff"/>`;
      extra = `<path d="M18 62 Q34 64 50 84 Q66 64 82 62 Q74 86 50 92 Q26 86 18 62Z" fill="#fff"/>`; nose = `<ellipse cx="50" cy="78" rx="5" ry="4" fill="${ink}"/>`; break;
    case 'kikker': ears = `<circle cx="32" cy="30" r="14" fill="${c}"/><circle cx="68" cy="30" r="14" fill="${c}"/>`;
      eyes = `<circle cx="32" cy="28" r="9" fill="#fff"/><circle cx="68" cy="28" r="9" fill="#fff"/><circle cx="32" cy="28" r="5" fill="${ink}"/><circle cx="68" cy="28" r="5" fill="${ink}"/>`;
      nose = `<path d="M30 66 Q50 82 70 66" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`; break;
    case 'beer': ears = `<circle cx="24" cy="30" r="13" fill="${c}"/><circle cx="76" cy="30" r="13" fill="${c}"/><circle cx="24" cy="30" r="6" fill="#e9c9b0"/><circle cx="76" cy="30" r="6" fill="#e9c9b0"/>`;
      extra = `<ellipse cx="50" cy="72" rx="15" ry="11" fill="#e9c9b0"/>`; break;
    case 'konijn': ears = `<ellipse cx="36" cy="20" rx="8" ry="22" fill="${c}"/><ellipse cx="64" cy="20" rx="8" ry="22" fill="${c}"/><ellipse cx="36" cy="22" rx="3.5" ry="15" fill="#fff3c4"/><ellipse cx="64" cy="22" rx="3.5" ry="15" fill="#fff3c4"/>`;
      nose = `<ellipse cx="50" cy="67" rx="5" ry="3.5" fill="#e5484d"/>`; extra = `<rect x="45" y="72" width="10" height="9" rx="2" fill="#fff"/>`; break;
    case 'eend': nose = `<ellipse cx="50" cy="72" rx="17" ry="8" fill="#ffa000"/>`; extra = `<path d="M44 26 Q50 14 56 26" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`; break;
  }
  return `<svg class="face" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">${ears}<circle cx="50" cy="60" r="34" fill="${c}"/>${extra}${eyes}${nose}</svg>`;
}

// Sounds made in the browser, so there are no audio files to load.
const SFX = (() => {
  let ctx = null;
  let on = true;
  let master = 1; // volume from 0 to 1
  const ac = () => ctx || (ctx = new (window.AudioContext || window.webkitAudioContext)());
  function tone(f, at, dur, type = 'square', vol = 0.14, slide = 0) {
    const c = ac(), t = c.currentTime + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + dur);
    g.gain.setValueAtTime(Math.max(0.0001, vol * master), t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + dur + 0.03);
  }
  const seq = (notes, step, dur, type, vol) => notes.forEach((f, i) => tone(f, i * step, dur, type, vol));
  const S = {
    coin: () => { tone(988, 0, 0.08); tone(1319, 0.08, 0.3); },
    plop: () => { tone(420, 0, 0.12, 'sine', 0.3, 2.2); tone(260, 0.1, 0.18, 'sine', 0.15, 0.6); }, // into the pot
    bonus: () => { tone(1319, 0, 0.08); tone(1760, 0.08, 0.25); },
    correct: () => seq([523, 659, 784, 1047], 0.08, 0.2, 'triangle', 0.2),
    wrong: () => { tone(220, 0, 0.22, 'sawtooth', 0.09); tone(165, 0.2, 0.35, 'sawtooth', 0.09); },
    lose: () => seq([784, 622, 494], 0.11, 0.16, 'square', 0.1),
    yourturn: () => { tone(660, 0, 0.12, 'triangle', 0.2); tone(880, 0.14, 0.24, 'triangle', 0.2); },
    star: () => seq([1047, 1319, 1568, 2093, 2637], 0.07, 0.35, 'sine', 0.16),
    sparkle: () => seq([1568, 2093, 1760, 2349], 0.06, 0.18, 'sine', 0.08),
    levelup: () => seq([523, 659, 784, 1047, 1319], 0.07, 0.22, 'square', 0.08),
    soft: () => tone(440, 0, 0.25, 'sine', 0.1, 0.8),
    dice: () => { for (let i = 0; i < 9; i++) tone(280 + Math.random() * 420, i * 0.07, 0.04, 'square', 0.06); },
    step: () => tone(520, 0, 0.06, 'triangle', 0.12),
    tick: () => tone(1250, 0, 0.04, 'square', 0.07),
    start: () => seq([392, 523, 659, 784], 0.12, 0.22, 'triangle', 0.18),
    mini: () => { seq([523, 523, 784, 659, 784, 1047], 0.11, 0.14, 'square', 0.09); },
    reveal: () => { tone(660, 0, 0.1, 'triangle', 0.15); tone(990, 0.1, 0.25, 'triangle', 0.15); },
    yay: () => seq([659, 784, 1047], 0.09, 0.2, 'triangle', 0.15),
    aww: () => tone(392, 0, 0.5, 'triangle', 0.13, 0.75),
    boo: () => tone(300, 0, 0.45, 'sawtooth', 0.07, 0.6),
    whistle: () => { tone(1800, 0, 0.15, 'sine', 0.12); tone(1800, 0.2, 0.4, 'sine', 0.12); },
    fanfare: () => [[523, 0], [659, 0.15], [784, 0.3], [1047, 0.45], [784, 0.72], [1047, 0.87]].forEach(([f, t]) => tone(f, t, 0.32, 'square', 0.1)),
    done: () => seq([659, 784], 0.12, 0.25, 'triangle', 0.15),
  };
  return {
    unlock() { try { const c = ac(); if (c.state !== 'running') c.resume(); } catch (e) { /* no audio */ } },
    locked() { return !ctx || ctx.state !== 'running'; },
    set enabled(v) { on = v; },
    set volume(v) { master = Math.min(1, Math.max(0, v)); },
    get volume() { return master; },
    get enabled() { return on; },
    play(n) { if (!on || master <= 0 || !S[n]) return; try { S[n](); } catch (e) { /* no audio */ } },
  };
})();

// Dutch speech with the device's best Dutch voice.
const Voice = (() => {
  let chosen = null;
  let pref = '';
  try { pref = localStorage.getItem('dp-voice') || ''; } catch (e) { /* private mode */ }
  const all = () => ('speechSynthesis' in window ? speechSynthesis.getVoices() : []);
  const dutch = () => all().filter(v => /^nl/i.test(v.lang));
  function best() {
    const nl = dutch();
    chosen = nl.find(v => v.name === pref) || nl.find(v => /natural|online/i.test(v.name) && /nl-NL/i.test(v.lang)) ||
      nl.find(v => /nl[-_]NL/i.test(v.lang)) || nl[0] || null;
    return chosen;
  }
  if ('speechSynthesis' in window) { best(); speechSynthesis.onvoiceschanged = () => { best(); Voice.onchange && Voice.onchange(); }; }
  let volume = 1;
  let cancelled = 0;
  return {
    onchange: null,
    set volume(v) { volume = Math.min(1, Math.max(0, v)); },
    get volume() { return volume; },
    list: dutch,
    get current() { return chosen || best(); },
    choose(name) { pref = name; try { localStorage.setItem('dp-voice', name); } catch (e) { /* */ } best(); },
    say(text, rate = 0.85) {
      if (!('speechSynthesis' in window) || !text) return Promise.resolve();
      return new Promise(res => {
        try {
          const u = new SpeechSynthesisUtterance(text);
          u.lang = 'nl-NL'; u.rate = rate; u.volume = volume;
          if (volume <= 0) { res(); return; }
          if (chosen || best()) u.voice = chosen;
          u.onend = u.onerror = () => res();
          // Some browsers (Edge, Chrome) silently drop speech that starts straight after cancel(), or
          // get stuck paused: resume, and leave a moment after a cancel.
          const go = () => { try { speechSynthesis.resume(); speechSynthesis.speak(u); } catch (e) { res(); } };
          if (Date.now() - cancelled < 250) setTimeout(go, 250); else go();
          setTimeout(res, 5000);
        } catch (e) { res(); }
      });
    },
    stop() { try { if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); cancelled = Date.now(); } } catch (e) { /* */ } },
  };
})();

// ----- Game screens: one file per minigame (and other full-screen phases) in public/games/ -----
// The server sends them all as /games.js. Each file calls Games.add() with:
//   id       a name (the minigame's id on the server, where there is one)
//   phases   the game phases it draws (st.phase), usually one
//   tv:      { css, full, music, screen(s), after(root, s), onTv(o) }
//              screen(s) returns the HTML for the TV: full size when `full` (the board steps aside), or
//              else in the board's centre panel. after() runs once it's on screen (to measure or paint).
//              onTv(o) sees every 'tv' event (sounds, speech, and game data like Teken het's ink).
//              music: the TV's track; leave it out to use the minigame's own `music` (server side).
//   phone:   { css, draw(s, p), click(e, s, p) }
//              draw(s, p) returns HTML for the phone's screen, or draws the screen itself and returns
//              nothing (for screens that update in place: use UI.fresh(key) to know when to rebuild).
//              click() gets taps on the phone's screen while this game is on.
// UI is filled in by the page (tv.js or phone.js) with what the screens need: the state, the socket,
// player lookups, re-rendering and so on. Each game file is wrapped in { } so its names stay its own.
const UI = {
  // How long ago (in ms) this screen first saw `key`: for things that show for a moment after something
  // happened. Never compare a time from the server with Date.now() here: a phone's or TV's clock can be
  // well off the server's. Use the server's time only as part of the key.
  age(key) {
    const now = performance.now();
    if (!UI.ages.has(key)) {
      UI.ages.set(key, now);
      if (UI.ages.size > 300) UI.ages.delete(UI.ages.keys().next().value);
    }
    return now - UI.ages.get(key);
  },
  ages: new Map(),
};
const Games = (() => {
  const byPhase = {};
  const page = document.documentElement.dataset.page; // 'tv' or 'phone'
  return {
    add(g) {
      g.phases.forEach(ph => { byPhase[ph] = g; });
      const css = g[page] && g[page].css;
      // After the page's own styles, as if it were written at the end of them.
      if (css) { const el = document.createElement('style'); el.dataset.game = g.id; el.textContent = css; document.body.appendChild(el); }
    },
    at: phase => byPhase[phase] || null,
    all: () => [...new Set(Object.values(byPhase))],
  };
})();
