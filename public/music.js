// Background music for the TV, generated in the browser with Web Audio: no files, no licences.
//
//   Music.init()            once, after a click (browsers only allow sound after one)
//   Music.play('board')     switch track with a short crossfade; Music.play(null) fades out
//   Music.volume = 0.5      0 … 1
//   Music.duck(true/false)  dip the music while the TV speaks
//   Music.pause(true/false) stop while the game is paused
//
// A track is a loop of bars of 16 steps (16th notes). Each track has a chord per bar, a melody written
// out note by note, and a parts() function that says, for each step, what the band plays: electric
// piano chords, plucked chords, bass, a soft pad and light drums. The melody comes in for some bars and
// rests for others, so the loop (about 40 seconds) doesn't feel like it repeats every few seconds.
// Music.render() plays a track into an OfflineAudioContext, for previews and level checks.
const Music = (() => {
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  // Chords: a bass note and a soft four-note voicing (sevenths and ninths, for a warm sound).
  const ch = (bass, ...voice) => ({ bass, voice });
  const Cmaj9 = ch(48, 52, 55, 59, 62), Am9 = ch(45, 55, 59, 60, 64), Dm9 = ch(50, 53, 57, 60, 64);
  const G13 = ch(43, 53, 57, 59, 64), Fmaj9 = ch(41, 55, 57, 60, 64), Em7 = ch(40, 55, 59, 62, 64);
  const C = ch(48, 55, 60, 64, 67), Am = ch(45, 57, 60, 64, 69), F = ch(41, 57, 60, 65, 69), G = ch(43, 55, 59, 62, 67);
  const Dm = ch(50, 57, 62, 65, 69), E7 = ch(40, 56, 59, 62, 68);

  // Melodies, one list of [step, note, length in steps] per bar.
  const LOBBY_TUNE = [
    [[0, 76, 3], [4, 74, 2], [6, 72, 6]],
    [[2, 72, 2], [4, 76, 10]],
    [[0, 77, 3], [4, 76, 2], [6, 74, 6]],
    [[4, 71, 2], [6, 74, 2], [8, 79, 8]],
    [[0, 76, 3], [4, 74, 2], [6, 72, 4], [12, 67, 3]],
    [[0, 69, 2], [2, 72, 2], [4, 76, 10]],
    [[0, 77, 2], [2, 76, 2], [4, 72, 4], [10, 69, 5]],
    [[0, 71, 4], [6, 74, 2], [8, 72, 8]],
  ];
  const BOARD_TUNE = [
    [[0, 72, 2], [2, 76, 2], [4, 79, 3], [8, 76, 2], [10, 74, 2], [12, 72, 3]],
    [[0, 76, 2], [2, 72, 2], [4, 69, 5], [12, 72, 2], [14, 74, 2]],
    [[0, 77, 2], [2, 76, 2], [4, 77, 2], [6, 81, 5], [12, 79, 3]],
    [[0, 79, 2], [2, 77, 2], [4, 74, 3], [8, 71, 3], [12, 74, 3]],
    [[0, 72, 2], [2, 76, 2], [4, 79, 3], [8, 76, 2], [10, 74, 2], [12, 72, 3]],
    [[0, 76, 2], [2, 79, 2], [4, 81, 5], [12, 79, 2], [14, 77, 2]],
    [[0, 77, 2], [2, 74, 2], [4, 72, 2], [6, 74, 5], [12, 77, 3]],
    [[0, 74, 3], [4, 71, 2], [6, 74, 2], [8, 72, 7]],
  ];
  const MINI_TUNE = [
    [[0, 76, 2], [3, 76, 1], [4, 77, 2], [6, 76, 2], [8, 72, 3], [12, 69, 3]],
    [[0, 72, 2], [2, 74, 2], [4, 76, 3], [8, 77, 2], [10, 76, 2], [12, 72, 3]],
    [[0, 79, 3], [3, 76, 1], [4, 79, 2], [6, 81, 2], [8, 79, 3], [12, 76, 3]],
    [[0, 74, 2], [2, 76, 2], [4, 74, 2], [6, 71, 2], [8, 74, 7]],
    [[0, 76, 2], [3, 76, 1], [4, 77, 2], [6, 76, 2], [8, 72, 3], [12, 69, 3]],
    [[0, 72, 2], [2, 74, 2], [4, 76, 3], [8, 77, 2], [10, 79, 2], [12, 81, 3]],
    [[0, 79, 2], [2, 77, 2], [4, 76, 2], [6, 74, 2], [8, 72, 3], [12, 74, 3]],
    [[0, 71, 2], [2, 74, 2], [4, 76, 3], [8, 80, 7]],
  ];
  const tune = (t, bar) => t[bar % t.length].map(([i, n, len]) => ({ i, n, len }));

  const TRACKS = {
    // Warm and unhurried, for gathering in the lobby: electric piano, a soft pad, a light groove.
    // The tune joins in the second half.
    lobby: {
      bpm: 80, swing: 0.16, bars: 16,
      chords: [Cmaj9, Am9, Dm9, G13, Cmaj9, Am9, Fmaj9, G13],
      parts(i, c, bar) {
        const ev = [];
        if (i === 0) c.voice.forEach(n => ev.push({ v: 'pad', n, len: 16, vol: 0.022 }));
        if (i === 0 || i === 6) c.voice.forEach(n => ev.push({ v: 'keys', n, len: i ? 3 : 5, vol: i ? 0.026 : 0.034 }));
        if (i === 0) ev.push({ v: 'bass', n: c.bass, len: 6, vol: 0.2 });
        if (i === 10) ev.push({ v: 'bass', n: c.bass + 7, len: 4, vol: 0.14 });
        if (i === 0 || i === 10) ev.push({ drum: 'kick', vol: 0.2 });
        if (i === 4 || i === 12) ev.push({ drum: 'rim', vol: 0.05 });
        if (i % 2 === 0) ev.push({ drum: 'shaker', vol: i % 4 ? 0.012 : 0.02 });
        if (bar >= 8) for (const m of tune(LOBBY_TUNE, bar)) if (m.i === i) ev.push({ v: 'marimba', n: m.n, len: m.len, vol: 0.07 });
        return ev;
      },
    },
    // Bouncy and cheerful, while people take turns: plucked off-beat chords, a walking bass, claps,
    // and a marimba tune in the first half (bells in the second).
    board: {
      bpm: 100, swing: 0.12, bars: 16,
      chords: [C, Am, F, G, C, Am, Dm, G],
      parts(i, c, bar) {
        const ev = [];
        if (i % 4 === 2) c.voice.slice(1).forEach(n => ev.push({ v: 'pluck', n, len: 1.5, vol: 0.03 }));
        if (i === 0) c.voice.forEach(n => ev.push({ v: 'pad', n, len: 16, vol: 0.012 }));
        const walk = { 0: 0, 6: 7, 8: 12, 12: 7 };
        if (i in walk) ev.push({ v: 'bass', n: c.bass + walk[i], len: 2, vol: 0.17 });
        if (i === 0 || i === 8 || (i === 10 && bar % 2)) ev.push({ drum: 'kick', vol: 0.22 });
        if (i === 4 || i === 12) ev.push({ drum: 'clap', vol: 0.06 });
        if (i % 2 === 0) ev.push({ drum: 'hat', vol: i % 4 ? 0.016 : 0.024 });
        if (bar < 8) { for (const m of tune(BOARD_TUNE, bar)) if (m.i === i) ev.push({ v: 'marimba', n: m.n, len: m.len, vol: 0.08 }); }
        else if (i % 4 === 0) ev.push({ v: 'bell', n: c.voice[(i / 4 + bar) % 4] + 12, len: 3, vol: 0.022 });
        return ev;
      },
    },
    // Livelier, for minigames: a steady beat, rippling plucked arpeggios, a pumping bass, and the tune
    // in the second half.
    mini: {
      bpm: 120, swing: 0, bars: 16,
      chords: [Am, F, C, G, Am, F, G, E7],
      parts(i, c, bar) {
        const ev = [];
        if (i % 4 === 0) ev.push({ drum: 'kick', vol: 0.24 });
        if (i === 4 || i === 12) ev.push({ drum: 'clap', vol: 0.065 });
        if (i % 4 === 2) ev.push({ drum: 'hat', vol: 0.025 });
        if (i % 2 === 0) ev.push({ v: 'bass', n: c.bass + (i % 4 ? 12 : 0), len: 1.6, vol: 0.15 });
        ev.push({ v: 'pluck', n: c.voice[[0, 1, 2, 3, 2, 1][i % 6]] + 12, len: 1, vol: 0.016 });
        if (i === 0) c.voice.forEach(n => ev.push({ v: 'pad', n, len: 16, vol: 0.014 }));
        if (bar >= 8) for (const m of tune(MINI_TUNE, bar)) if (m.i === i) ev.push({ v: 'marimba', n: m.n, len: m.len, vol: 0.075 });
        return ev;
      },
    },
  };

  // ----- instruments -----
  let noise = null;
  function noiseBuffer(c) {
    if (noise && noise.sampleRate === c.sampleRate) return noise;
    const b = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return (noise = b);
  }
  function osc(c, type, f, t, detune) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (detune) o.detune.setValueAtTime(detune, t);
    return o;
  }
  // An envelope: quick (or slow) rise, then a decay towards a level, then a release at the note's end.
  function env(c, t, vol, attack, decay, sustain, end, release) {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setTargetAtTime(vol * sustain, t + attack, decay);
    g.gain.setTargetAtTime(0.0001, end, release);
    return g;
  }
  // Each instrument returns its output node; the band sends it to the mix (and some to the echo).
  const VOICES = {
    // Electric piano: a sine with a soft bell-like overtone that fades quickly.
    keys(c, e, t, dur) {
      const f = hz(e.n), g = env(c, t, e.vol, 0.008, 0.5, 0.35, t + dur, 0.25);
      const a = osc(c, 'sine', f, t), b = osc(c, 'sine', f * 2, t, 4);
      const bg = c.createGain(); bg.gain.setValueAtTime(0.35, t); bg.gain.setTargetAtTime(0.02, t, 0.12);
      a.connect(g); b.connect(bg).connect(g);
      [a, b].forEach(o => { o.start(t); o.stop(t + dur + 1.5); });
      return { node: g, echo: 0.25, pan: -0.15 };
    },
    // Marimba: a round sine with a bright overtone that dies away very fast.
    marimba(c, e, t, dur) {
      const f = hz(e.n), g = env(c, t, e.vol, 0.004, 0.22, 0.25, t + Math.min(dur, 0.6), 0.18);
      const a = osc(c, 'sine', f, t), b = osc(c, 'sine', f * 4, t);
      const bg = c.createGain(); bg.gain.setValueAtTime(0.3, t); bg.gain.setTargetAtTime(0.001, t, 0.03);
      a.connect(g); b.connect(bg).connect(g);
      [a, b].forEach(o => { o.start(t); o.stop(t + dur + 1.2); });
      return { node: g, echo: 0.3, pan: 0.15 };
    },
    // Bells: high, soft and short, for the second half of the board track.
    bell(c, e, t, dur) {
      const f = hz(e.n), g = env(c, t, e.vol, 0.003, 0.35, 0.1, t + dur, 0.4);
      const a = osc(c, 'sine', f, t), b = osc(c, 'sine', f * 2.76, t);
      const bg = c.createGain(); bg.gain.value = 0.25;
      a.connect(g); b.connect(bg).connect(g);
      [a, b].forEach(o => { o.start(t); o.stop(t + dur + 2); });
      return { node: g, echo: 0.45, pan: 0.3 };
    },
    // Plucked chords, a bit like a ukulele: a triangle wave through a filter that closes quickly.
    pluck(c, e, t, dur) {
      const f = hz(e.n), g = env(c, t, e.vol, 0.003, 0.09, 0.15, t + dur, 0.08);
      const o = osc(c, 'triangle', f, t, (Math.random() - 0.5) * 6);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3200, t); lp.frequency.setTargetAtTime(700, t, 0.06);
      o.connect(lp).connect(g);
      o.start(t); o.stop(t + dur + 0.6);
      return { node: g, echo: 0.15, pan: -0.25 };
    },
    // Bass: round and soft, with just enough edge to be heard on TV speakers.
    bass(c, e, t, dur) {
      const f = hz(e.n), g = env(c, t, e.vol, 0.006, 0.25, 0.55, t + dur * 0.9, 0.08);
      const a = osc(c, 'sine', f, t), b = osc(c, 'triangle', f * 2, t);
      const bg = c.createGain(); bg.gain.value = 0.18;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      a.connect(lp); b.connect(bg).connect(lp); lp.connect(g);
      [a, b].forEach(o => { o.start(t); o.stop(t + dur + 0.6); });
      return { node: g, echo: 0, pan: 0 };
    },
    // Pad: two slightly detuned saw waves, filtered dark, fading in and out slowly.
    pad(c, e, t, dur) {
      const f = hz(e.n), g = env(c, t, e.vol, Math.min(1.2, dur / 3), 2, 0.8, t + dur, 0.8);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 850; lp.Q.value = 0.3;
      const a = osc(c, 'sawtooth', f, t, -7), b = osc(c, 'sawtooth', f, t, 7);
      a.connect(lp); b.connect(lp); lp.connect(g);
      [a, b].forEach(o => { o.start(t); o.stop(t + dur + 4); });
      return { node: g, echo: 0.2, pan: 0 };
    },
  };
  function drum(c, dest, e, t) {
    const g = c.createGain();
    g.connect(dest);
    if (e.drum === 'kick') {
      const o = osc(c, 'sine', 120, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      g.gain.setValueAtTime(e.vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.connect(g); o.start(t); o.stop(t + 0.3);
      return;
    }
    if (e.drum === 'rim') {
      const o = osc(c, 'triangle', 1700, t);
      g.gain.setValueAtTime(e.vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      o.connect(g); o.start(t); o.stop(t + 0.05);
      return;
    }
    const s = c.createBufferSource(), f = c.createBiquadFilter();
    s.buffer = noiseBuffer(c);
    const kind = { hat: ['highpass', 8000, 0.035], shaker: ['bandpass', 6500, 0.07], clap: ['bandpass', 1400, 0.16] }[e.drum];
    f.type = kind[0]; f.frequency.value = kind[1];
    if (e.drum === 'clap') {
      // A clap is a few quick bursts, then a short tail.
      [0, 0.012, 0.024].forEach(d => { g.gain.setValueAtTime(e.vol, t + d); g.gain.exponentialRampToValueAtTime(e.vol * 0.2, t + d + 0.01); });
      g.gain.setValueAtTime(e.vol * 0.8, t + 0.036);
      g.gain.exponentialRampToValueAtTime(0.0001, t + kind[2]);
    } else {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(e.vol, t + (e.drum === 'shaker' ? 0.015 : 0.002));
      g.gain.exponentialRampToValueAtTime(0.0001, t + kind[2]);
    }
    s.connect(f).connect(g);
    s.start(t, Math.random() * 0.3); s.stop(t + kind[2] + 0.02);
  }

  // The mix: everything goes through a gentle low-pass and a compressor; some instruments also feed an
  // echo (a filtered delay) for a sense of space.
  function makeBus(c, dest, bpm) {
    const input = c.createGain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    const tone = c.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 9000;
    input.connect(tone).connect(comp).connect(dest);
    const send = c.createGain(); send.gain.value = 1;
    const delay = c.createDelay(2); delay.delayTime.value = (60 / bpm) * 0.75; // a dotted 8th
    const fb = c.createGain(); fb.gain.value = 0.28;
    const dark = c.createBiquadFilter(); dark.type = 'lowpass'; dark.frequency.value = 2600;
    const wet = c.createGain(); wet.gain.value = 0.35;
    send.connect(delay).connect(dark).connect(fb).connect(delay);
    dark.connect(wet).connect(input);
    return { input, send };
  }
  function playStep(c, bus, tr, step, t) {
    const stepLen = 60 / tr.bpm / 4;
    const bar = Math.floor(step / 16), i = step % 16;
    const chord = tr.chords[bar % tr.chords.length];
    if (i % 4 === 2) t += stepLen * (tr.swing || 0); // swing: the off-beat 8ths come a little late
    for (const e of tr.parts(i, chord, bar)) {
      if (e.drum) { drum(c, bus.input, e, t); continue; }
      const out = VOICES[e.v](c, e, t, e.len * stepLen);
      const pan = c.createStereoPanner ? c.createStereoPanner() : null;
      if (pan) { pan.pan.value = out.pan; out.node.connect(pan).connect(bus.input); } else out.node.connect(bus.input);
      if (out.echo) { const s = c.createGain(); s.gain.value = out.echo; out.node.connect(s).connect(bus.send); }
    }
  }
  const loopLength = tr => 16 * tr.bars;

  // ----- live playback -----
  let ctx = null, out = null;
  let volume = 0.5, ducked = false, paused = false;
  let cur = null; // { name, tr, gain, bus, step, next }
  let timer = null;

  function level() { return paused ? 0 : volume * (ducked ? 0.2 : 1); }
  function applyLevel(fast) { if (out) out.gain.setTargetAtTime(level(), ctx.currentTime, fast ? 0.05 : 0.25); }

  function tick() {
    if (!cur || paused) return;
    const stepLen = 60 / cur.tr.bpm / 4;
    if (cur.next < ctx.currentTime) cur.next = ctx.currentTime + 0.05; // after a pause or a slow tab
    while (cur.next < ctx.currentTime + 0.15) {
      playStep(ctx, cur.bus, cur.tr, cur.step, cur.next);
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
      if (cur) { const old = cur.gain; old.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3); setTimeout(() => old.disconnect(), 2500); }
      cur = null;
      if (!name || !TRACKS[name]) return;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.setTargetAtTime(1, ctx.currentTime + 0.3, 0.4);
      g.connect(out);
      const tr = TRACKS[name];
      cur = { name, tr, gain: g, bus: makeBus(ctx, g, tr.bpm), step: 0, next: ctx.currentTime + 0.35 };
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
      const bus = makeBus(c, g, tr.bpm);
      for (let s = 0, t = 0.05; t < seconds - 1; s++, t += stepLen) playStep(c, bus, tr, s % loopLength(tr), t);
    },
  };
})();
