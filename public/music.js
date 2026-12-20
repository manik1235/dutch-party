// Background music for the TV, generated in the browser with Web Audio: no files, no licences.
//
//   Music.init()            once, after a click (browsers only allow sound after one)
//   Music.play('board')     switch track with a short crossfade; Music.play(null) fades out
//   Music.volume = 0.5      0 … 1
//   Music.duck(true/false)  dip the music while the TV speaks
//   Music.pause(true/false) stop while the game is paused
//
// A track is a loop of 16th-note steps. For each step, the track's parts say what to play: chords,
// bass, arpeggio, melody and drums. Music.render() plays a track into an OfflineAudioContext, which
// the preview script uses to make listenable audio files.
const Music = (() => {
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  // Chords as MIDI notes: root for the bass, three tones for chords and arpeggios.
  const C = [48, 60, 64, 67], Am = [45, 57, 60, 64], F = [41, 57, 60, 65], G = [43, 55, 59, 62];
  const Dm = [50, 62, 65, 69], E = [40, 56, 59, 64];
  const _ = null;

  const TRACKS = {
    // Calm and sparse, for waiting in the lobby.
    lobby: {
      bpm: 76, chords: [C, Am, F, G],
      parts(i, ch, beat) {
        const ev = [];
        if (i === 0) ch.slice(1).forEach(n => ev.push({ n, len: 16, type: 'sine', vol: 0.05, attack: 0.6 }));
        if (i === 0 || i === 8) ev.push({ n: ch[0], len: 7, type: 'triangle', vol: 0.12 });
        if (i % 4 === 2) ev.push({ n: ch[1 + (beat % 3)] + 12, len: 2, type: 'sine', vol: 0.045 });
        return ev;
      },
    },
    // Cheerful and steady, while people take turns on the board.
    board: {
      bpm: 104, chords: [C, Am, F, G],
      melody: [
        72, _, 74, _, 76, _, _, _, 79, _, 76, _, 74, _, _, _,
        72, _, _, _, 69, _, 72, _, 74, _, _, _, _, _, _, _,
        69, _, 72, _, 77, _, _, _, 76, _, 74, _, 72, _, _, _,
        74, _, 71, _, 74, _, 79, _, 77, _, 76, _, 74, _, _, _,
      ],
      parts(i, ch, beat, step) {
        const ev = [];
        if (i % 8 === 0) ev.push({ drum: 'kick', vol: 0.35 });
        if (i % 4 === 2) ev.push({ drum: 'hat', vol: 0.05 });
        if (i % 4 === 0) ev.push({ n: ch[0], len: 2, type: 'triangle', vol: 0.16 });
        if (i % 2 === 0) ev.push({ n: ch[1 + [0, 1, 2, 1][(i / 2) % 4]], len: 1.5, type: 'triangle', vol: 0.045 });
        const m = this.melody[step % this.melody.length];
        if (m) ev.push({ n: m, len: 1.8, type: 'square', vol: 0.028, cutoff: 1800 });
        return ev;
      },
    },
    // Faster and busier, for minigames.
    mini: {
      bpm: 132, chords: [Am, F, C, E, Am, Dm, G, E],
      melody: [
        69, _, 72, 76, _, 72, 69, _, 77, _, 76, _, 72, _, _, _,
        72, _, 76, 79, _, 76, 72, _, 76, _, 75, _, 76, _, _, _,
      ],
      parts(i, ch, beat, step) {
        const ev = [];
        if (i % 4 === 0) ev.push({ drum: 'kick', vol: 0.32 });
        if (i % 2 === 1) ev.push({ drum: 'hat', vol: 0.045 });
        if (i === 4 || i === 12) ev.push({ drum: 'snare', vol: 0.09 });
        if (i % 2 === 0) ev.push({ n: ch[0] + (i % 4 ? 12 : 0), len: 1.6, type: 'triangle', vol: 0.15 });
        ev.push({ n: ch[1 + (i % 3)] + 12, len: 0.8, type: 'square', vol: 0.016, cutoff: 2400 });
        const m = this.melody[step % this.melody.length];
        if (m && (step >> 4) % 4 >= 2) ev.push({ n: m, len: 1.6, type: 'square', vol: 0.026, cutoff: 2000 });
        return ev;
      },
    },
  };

  // ----- sound makers -----
  let noise = null;
  function noiseBuffer(c) {
    if (noise && noise.sampleRate === c.sampleRate) return noise;
    const b = c.createBuffer(1, c.sampleRate * 0.3, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return (noise = b);
  }
  function tone(c, dest, e, t, stepLen) {
    const o = c.createOscillator(), g = c.createGain();
    const dur = e.len * stepLen;
    const a = e.attack || 0.01;
    o.type = e.type;
    o.frequency.setValueAtTime(hz(e.n), t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(e.vol, t + Math.min(a, dur / 2));
    g.gain.setTargetAtTime(0.0001, t + Math.max(a, dur * 0.6), dur * 0.25);
    let node = o;
    if (e.cutoff) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = e.cutoff; o.connect(f); node = f; }
    node.connect(g).connect(dest);
    o.start(t); o.stop(t + dur * 1.6 + 0.05);
  }
  function drum(c, dest, e, t) {
    const g = c.createGain();
    g.connect(dest);
    if (e.drum === 'kick') {
      const o = c.createOscillator();
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      g.gain.setValueAtTime(e.vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g); o.start(t); o.stop(t + 0.25);
      return;
    }
    const s = c.createBufferSource(), f = c.createBiquadFilter();
    s.buffer = noiseBuffer(c);
    f.type = e.drum === 'hat' ? 'highpass' : 'bandpass';
    f.frequency.value = e.drum === 'hat' ? 7000 : 1800;
    const len = e.drum === 'hat' ? 0.04 : 0.13;
    g.gain.setValueAtTime(e.vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g);
    s.start(t); s.stop(t + len + 0.02);
  }
  function playStep(c, dest, tr, step, t) {
    const stepLen = 60 / tr.bpm / 4;
    const bar = step >> 4, i = step & 15;
    const ch = tr.chords[bar % tr.chords.length];
    for (const e of tr.parts(i, ch, Math.floor(step / 4), step)) e.drum ? drum(c, dest, e, t) : tone(c, dest, e, t, stepLen);
  }
  const loopLength = tr => 16 * Math.max(tr.chords.length, tr.melody ? tr.melody.length / 16 : 0);

  // ----- live playback -----
  let ctx = null, out = null;
  let volume = 0.5, ducked = false, paused = false;
  let cur = null; // { name, tr, gain, step, next }
  let timer = null;

  function level() { return paused ? 0 : volume * (ducked ? 0.22 : 1); }
  function applyLevel(fast) { if (out) out.gain.setTargetAtTime(level(), ctx.currentTime, fast ? 0.05 : 0.25); }

  function tick() {
    if (!cur || paused) return;
    const stepLen = 60 / cur.tr.bpm / 4;
    if (cur.next < ctx.currentTime) cur.next = ctx.currentTime + 0.05; // after a pause or a slow tab
    while (cur.next < ctx.currentTime + 0.15) {
      playStep(ctx, cur.gain, cur.tr, cur.step, cur.next);
      cur.step = (cur.step + 1) % loopLength(cur.tr);
      cur.next += stepLen;
    }
  }

  return {
    tracks: Object.keys(TRACKS),
    init() {
      if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        out = ctx.createGain(); out.gain.value = level(); out.connect(ctx.destination);
        timer = setInterval(tick, 30);
      } catch (e) { ctx = null; }
    },
    play(name) {
      if (!ctx || (cur ? cur.name : null) === (name || null)) return;
      if (cur) { const old = cur.gain; old.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.25); setTimeout(() => old.disconnect(), 1500); }
      cur = null;
      if (!name || !TRACKS[name]) return;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.setTargetAtTime(1, ctx.currentTime + 0.3, 0.3);
      g.connect(out);
      cur = { name, tr: TRACKS[name], gain: g, step: 0, next: ctx.currentTime + 0.35 };
    },
    get track() { return cur ? cur.name : null; },
    set volume(v) { volume = Math.min(1, Math.max(0, v)); applyLevel(true); },
    get volume() { return volume; },
    duck(on) { if (ducked !== !!on) { ducked = !!on; applyLevel(true); } },
    pause(on) { if (paused !== !!on) { paused = !!on; applyLevel(false); } },
    // Plays a track into an OfflineAudioContext, for previews and level checks.
    render(c, name, seconds) {
      const tr = TRACKS[name];
      const stepLen = 60 / tr.bpm / 4;
      const g = c.createGain(); g.gain.value = 0.5; g.connect(c.destination);
      for (let s = 0, t = 0.05; t < seconds - 1; s++, t += stepLen) playStep(c, g, tr, s % loopLength(tr), t);
    },
  };
})();
