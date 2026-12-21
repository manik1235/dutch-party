{
// Teken het (minigames/draw.js): one player draws a word on their phone, live on the TV; the others guess it.
const t = I18N.t;

// The strokes arrive as "ink" events and are kept here, so the drawing survives the screen being redrawn.
// Points are 0-1000 in both directions (the board is square).
const Ink = (() => {
  let strokes = [];
  function paint() {
    const cv = document.getElementById('inkcv');
    if (!cv) return;
    const box = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(box.width * dpr)) { cv.width = Math.round(box.width * dpr); cv.height = Math.round(box.height * dpr); }
    const g = cv.getContext('2d'), sc = cv.width / 1000;
    g.clearRect(0, 0, cv.width, cv.height);
    g.lineCap = g.lineJoin = 'round';
    for (const k of strokes) {
      if (!k.pts.length) continue;
      g.strokeStyle = k.c; g.lineWidth = k.w * sc;
      g.beginPath();
      g.moveTo(k.pts[0][0] * sc, k.pts[0][1] * sc);
      if (k.pts.length === 1) g.lineTo(k.pts[0][0] * sc + 0.1, k.pts[0][1] * sc);
      for (const [x, y] of k.pts.slice(1)) g.lineTo(x * sc, y * sc);
      g.stroke();
    }
  }
  return {
    apply(o) {
      if (o.clear) strokes = [];
      else if (o.undo) strokes.pop();
      else if (o.s != null && Array.isArray(o.pts)) {
        let k = strokes.find(x => x.id === o.s);
        if (!k) { k = { id: o.s, c: String(o.c || '#1b1f3b').slice(0, 9), w: Math.min(60, Math.max(2, +o.w || 8)), pts: [] }; strokes.push(k); }
        k.pts.push(...o.pts.filter(p => Array.isArray(p) && p.length === 2).slice(0, 200));
      }
      paint();
    },
    paint,
  };
})();
function drawScreen(s) {
  const c = s.mini.draw;
  if (!c || !c.id) return `<div class="xwait"><h2>${esc(t('mini.draw.title'))}</h2></div>`;
  const drawer = UI.player(c.drawer);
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
      <div class="dside"><p class="dask">${esc(t('tv.drawWhich'))}</p><ol class="dopts">${opts}</ol><div class="dguess">${who}</div></div>
    </div>`;
}

const PENS = ['#1b1f3b', '#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8d6e63'];
let pen = { c: PENS[0], w: 10 };
function drawDraw() {
  const c = UI.st.mini.draw, p = UI.mine();
  const me2 = p.id === c.drawer;
  const key = c.id + ':' + (me2 ? 'draw' : 'guess') + ':' + (c.reveal ? 'rv' : '') + ':' + (c.guesses[p.id] ? 'g' : '');
  if (!UI.fresh(key)) return;
  const side = c.teams.find(tm => tm.members.includes(p.id));
  const head = side ? `<p class="myteam" style="--team:${side.colour}">${esc(side.emblem + ' ' + side.name)}</p>` : '';
  if (c.reveal) {
    const mine2 = c.guesses[p.id];
    const res = me2 ? '' : mine2 ? (mine2.right ? `<p class="dres ok">✓ ${esc(t('ph.drawRight'))}</p>` : `<p class="dres no">✗ ${esc(t('ph.drawWrong'))}</p>`) : '';
    UI.$('main').innerHTML = `${head}<div class="dbig">${c.reveal.img}</div><h2 lang="${esc(UI.st.learning)}">${esc(c.reveal.text)}</h2><p>= ${esc(c.reveal.meanings[p.speaks] || c.reveal.meaning)}</p>${res}`;
    return;
  }
  if (!me2) {
    const drawer = UI.st.players.find(x => x.id === c.drawer);
    if (c.guesses[p.id]) { UI.$('main').innerHTML = `${head}<h2>${esc(t('ph.drawSent'))}</h2><p>${esc(t('ph.drawWait'))}</p>`; return; }
    UI.$('main').innerHTML = `${head}<p class="ask">${esc(t('ph.drawGuess', { name: drawer ? drawer.name : '' }))}</p>
      <div class="opts">${c.options.map((o, i) => `<button class="opt" data-guess="${i}" lang="${esc(UI.st.learning)}">${esc(o)}</button>`).join('')}</div>`;
    return;
  }
  // The drawer: the word, a square canvas, and the pens.
  const w = c.word || {};
  UI.$('main').innerHTML = `<div class="dword"><span>${w.img || ''}</span><div><small>${esc(t('ph.drawThis'))}</small><b lang="${esc(UI.st.learning)}">${esc(w.text || '')}</b><small>= ${esc((w.meanings || {})[p.speaks] || (w.meanings || {}).en || '')}</small></div></div>
    <canvas id="pad" aria-label="${esc(t('ph.drawThis'))}"></canvas>
    <div class="pens">${PENS.map(col => `<button class="penc${col === pen.c ? ' on' : ''}" data-pen="${col}" style="background:${col}" aria-label="${col}"></button>`).join('')}
      <button class="penw${pen.w === 10 ? ' on' : ''}" data-w="10" aria-label="thin">●</button><button class="penw big${pen.w === 26 ? ' on' : ''}" data-w="26" aria-label="thick">●</button></div>
    <div class="eact"><button class="btn sec" id="dundo" type="button">↶ ${esc(t('ph.drawUndo'))}</button><button class="btn sec" id="dclear" type="button">${esc(t('ph.drawClear'))}</button></div>`;
  startPad(c.id);
}
// The drawing pad: strokes go to the TV in small pieces (about 20 a second), in 0-1000 coordinates.
function startPad(id) {
  const cv = UI.$('pad'), dpr = window.devicePixelRatio || 1;
  const size = cv.getBoundingClientRect().width;
  cv.width = cv.height = Math.round(size * dpr);
  const g = cv.getContext('2d');
  g.lineCap = g.lineJoin = 'round';
  let stroke = null, sid = 0, buf = [], last = null;
  const send = ink => UI.sock.emit('p:tile', { id, ink });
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
  UI.$('main').querySelectorAll('[data-pen]').forEach(b => b.onclick = () => { pen.c = b.dataset.pen; UI.$('main').querySelectorAll('[data-pen]').forEach(x => x.classList.toggle('on', x === b)); });
  UI.$('main').querySelectorAll('[data-w]').forEach(b => b.onclick = () => { pen.w = +b.dataset.w; UI.$('main').querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', x === b)); });
  UI.$('dundo').onclick = () => { if (strokes.length) { strokes.pop(); redraw(); send({ undo: true }); } };
  UI.$('dclear').onclick = () => { strokes.length = 0; redraw(); send({ clear: true }); };
}

Games.add({
  id: 'draw',
  phases: ['draw'],
  tv: {
    css: `
.drawarea{flex:1;min-height:0;display:grid;grid-template-columns:auto 1fr;gap:3vmin;align-items:center}
.paper{position:relative;height:100%;max-height:60vmin;aspect-ratio:1;background:#fffdf7;border-radius:2vmin;box-shadow:0 1vmin 0 #d8c7a2;overflow:hidden}
#inkcv{width:100%;height:100%;display:block}
.dreveal{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:.6vmin;background:rgba(255,253,247,.88);color:#1b1f3b;animation:plankpop .5s both}
.dreveal span{font-size:16vmin;line-height:1}.dreveal b{font-size:7vmin}.dreveal small{font-size:3.6vmin;color:#555}
.dside{display:grid;gap:1.6vmin;align-content:center}
.dask{margin:0;color:var(--soft);font-size:2.6vmin;font-weight:700}
.dopts{list-style:none;margin:0;padding:0;display:grid;gap:1vmin}
.dopts li{display:flex;gap:1.4vmin;align-items:center;font-size:3.8vmin;font-weight:800;background:var(--bg2);border:2px solid var(--line);border-radius:1.4vmin;padding:.8vmin 1.6vmin}
.dopts li b{color:var(--gold)}.dopts li.right{border-color:#5ee08f;background:#1f5a3a}
.dguess{display:flex;flex-wrap:wrap;gap:1vmin}
.dg{display:flex;align-items:center;gap:.6vmin;border:2px solid var(--team);border-radius:1.4vmin;padding:.4vmin 1vmin;font-size:2.2vmin}
.dg .face{width:4vmin;height:4vmin}.dg b{font-size:2.6vmin}.dg.ok{background:#1f5a3a}
.dteams{display:grid;gap:.6vmin}
.dteam{display:flex;justify-content:space-between;gap:2vmin;border-left:.6vmin solid var(--team);padding-left:1vmin;font-size:2.4vmin}
.dteam b{color:var(--team)}.dteam span{font-weight:800}`,
    full: true,
    screen: drawScreen,
    after: () => Ink.paint(),
    // The drawer's strokes arrive as 'tv' events, kept out of the shared state.
    onTv: o => { if (o.ink) Ink.apply(o.ink); },
  },
  phone: {
    css: `
.dword{display:flex;align-items:center;gap:12px;justify-content:center;margin:4px 0 8px}
.dword span{font-size:44px}.dword div{display:grid;text-align:left}.dword b{font-size:28px;color:var(--gold)}.dword small{color:var(--soft);font-size:14px}
#pad{width:100%;max-width:420px;aspect-ratio:1;background:#fffdf7;border-radius:16px;touch-action:none;display:block;margin:0 auto}
.pens{display:flex;justify-content:center;gap:8px;margin:10px 0;flex-wrap:wrap}
.penc{width:34px;height:34px;border-radius:50%;border:3px solid transparent}.penc.on{border-color:#fff;box-shadow:0 0 0 2px var(--gold)}
.penw{width:40px;height:34px;border-radius:10px;border:2px solid var(--line);background:var(--bg2);color:var(--ink);font-size:10px}.penw.big{font-size:22px}.penw.on{border-color:var(--gold)}
.dbig{font-size:84px}
#main .dres{font-size:22px;font-weight:800}#main .dres.ok{color:#5ee08f}#main .dres.no{color:#ff8b8f}`,
    draw: s => (s.mini.draw && s.mini.draw.id ? drawDraw() : ''),
    // A guess: one per drawing.
    click(e, s) {
      const b = e.target.closest('[data-guess]');
      if (!b || !s.mini.draw || !s.mini.draw.id) return;
      document.querySelectorAll('[data-guess]').forEach(x => { x.disabled = true; });
      UI.sock.emit('p:tile', { id: s.mini.draw.id, guess: +b.dataset.guess });
    },
  },
});
}
