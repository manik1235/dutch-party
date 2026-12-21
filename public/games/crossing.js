{
// The team crossings: the tile floor (minigames/floor.js) and the sentence bridge (minigames/bridge.js),
// both built on minigames/crossing.js. Phase 'tiles'.
const t = I18N.t;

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


function crossingScreen(s) {
  const c = s.mini.cross;
  if (!c || !c.item) return `<div class="xwait"><h2>${esc(t('mini.' + s.mini.type + '.title'))}</h2></div>`;
  const words = c.kind === 'words';
  const show = v => esc(words ? v : v.toUpperCase());
  const ev = c.event || {};
  if (ev.at !== lastEvent) { lastEvent = ev.at; eventUntil = Date.now() + 2600; setTimeout(() => { if (UI.st && UI.st.phase === 'tiles') UI.render(); }, 2700); }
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
      <div class="xclue"><small>${esc(t('tv.clue'))}</small><b class="${UI.clueSize(clue)}">${esc(clue)}</b></div>
      <div class="xinfo"><div class="xisls">${isl}<span>${esc(t('tv.islandOf', { i: Math.min(c.reached + 1, c.islands), n: c.islands }))}</span></div>
        <div class="xpips">${pips}<span>${esc(t('tv.chances', { n: c.chances }))}</span></div></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${s.mini.left}</div>
    </div>
    <div class="xpond" style="--wave:-${since(0, 6)}s">${pond}</div>
    <div class="xbridge"><div class="bank${here < 0 ? shaky : ''}">${here < 0 && !party ? team : ''}</div>${planks.join('')}<div class="bank far${c.reached >= c.islands || (!party && c.reached + 1 >= c.islands) ? ' shore' : ''}${party ? ' party' : ''}">${party ? team + (party === 'shore' ? '<div class="confetti" aria-hidden="true">🎉</div>' : '') : ''}</div></div>
    <div class="xfoot">${status}${caution}</div>
    <svg class="xlines" aria-hidden="true"></svg>`;
}

// After each redraw: fit the text, start the reeling in, and keep the fishing lines on their pieces.
let lineLoop = 0;
function afterCrossing() {
  const root = UI.$('stage');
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
  const c = UI.st && UI.st.mini && UI.st.mini.cross;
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
  const root = UI.$('stage');
  const svg = root.querySelector('.xlines');
  const c = UI.st && UI.st.phase === 'tiles' && UI.st.mini && UI.st.mini.cross;
  if (!svg || !c || root.hidden) return;
  const box = svg.getBoundingClientRect();
  const lines = [];
  for (const [pid, i] of Object.entries(c.picks)) {
    const who = root.querySelector(`.angler[data-pid="${pid}"]`);
    const piece = root.querySelector(`.piece[data-i="${i}"]`);
    const p = UI.st.players.find(x => x.id === pid);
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

// Pick the piece you think comes next; tap it again to change your mind. When everyone has picked the
// same one, it drops into the bridge on the TV.
function drawCrossing() {
  const c = UI.st.mini.cross;
  const p = UI.mine();
  if (!c || !c.item || !c.pieces.length) return `<h2>${esc(t('ph.waitTiles'))}</h2>`;
  const words = c.kind === 'words';
  const show = v => esc(words ? v : v.toUpperCase());
  // The buttons are built once per step (and when a piece sinks), so they don't jump while tapping.
  const key = c.stepId + ':' + c.pieces.map(x => x.sunk ? 1 : 0).join('');
  if (UI.fresh(key)) {
    UI.$('main').innerHTML = `<p class="ask">${esc(t('tv.clue'))}</p><div class="prompt sm" id="tclue"></div><div class="tslots" id="tslots"></div>
      <p class="danger" id="tdanger" role="alert"></p>
      <p class="ask">${esc(t(words ? 'tv.pickWord' : 'tv.pickLetter'))}</p>
      <div class="pieces${words ? ' w' : ''}">${c.pieces.filter(x => !x.sunk).map(x => `<button class="piece" data-piece="${x.i}"><b>${show(x.label)}</b><span class="pk"></span></button>`).join('')}</div>
      <p class="xstat" id="tstat" aria-live="polite"></p>`;
    UI.announce(t(words ? 'tv.pickWord' : 'tv.pickLetter'));
  }
  UI.$('tclue').textContent = (c.item.clues && c.item.clues[p.speaks]) || c.item.clue;
  UI.$('tslots').innerHTML = Array.from({ length: c.item.slots }, (_, i) => `<span>${c.item.filled[i] != null ? show(c.item.filled[i]) : '·'}</span>`).join(words ? ' ' : '');
  UI.$('tdanger').textContent = c.chances < c.maxChances ? '⚠ ' + t('tv.careful', { n: c.chances }) : '';
  // Who picked what: faces on each piece, and this player's pick highlighted.
  document.querySelectorAll('#main [data-piece]').forEach(b => {
    const i = +b.dataset.piece;
    const who = Object.keys(c.picks).filter(id => c.picks[id] === i).map(id => UI.st.players.find(x => x.id === id)).filter(Boolean);
    b.querySelector('.pk').innerHTML = who.map(x => face(x.animal, 30)).join('');
    b.setAttribute('aria-pressed', c.picks[p.id] === i);
    b.disabled = !!c.landing;
  });
  const waiting = UI.st.players.filter(x => x.on && c.picks[x.id] == null).map(x => x.name);
  UI.$('tstat').textContent = c.agreeing || c.landing ? t('tv.agree')
    : c.picks[p.id] != null ? (waiting.length ? t('tv.waitingFor', { names: waiting.join(', ') }) : t('ph.yourPick'))
      : '';
}

Games.add({
  id: 'crossing',
  phases: ['tiles'],
  tv: {
    css: `
/* The team crossing: pieces float down a river towards a bridge built along the bottom. */
.xisls,.xpips{display:flex;align-items:center;gap:.8vmin}
.xisls span:last-child,.xpips span:last-child{margin-left:1vmin}
.isl{width:2.6vmin;height:2.6vmin;border-radius:50%;background:var(--line)}
.isl.on{background:#3bbf6a}.isl.cur{box-shadow:0 0 0 .4vmin var(--gold)}
.xpond{flex:1;min-height:0;position:relative;border-radius:2.4vmin 2.4vmin 0 0;background:radial-gradient(ellipse at 30% 30%,#2a74c4,#1a56a0 70%)}
.xpond::before{content:'';position:absolute;inset:0;border-radius:inherit;background:repeating-radial-gradient(ellipse at 50% 120%,transparent 0 3vmin,rgba(255,255,255,.05) 3vmin 3.4vmin);background-size:100% 100%;animation:wave 6s linear infinite;animation-delay:var(--wave)}
@keyframes wave{0%,100%{opacity:.6}50%{opacity:1}}
.piece{position:absolute;transform:translate(-50%,-50%);max-width:30%;padding:1.4vmin 2.6vmin;border-radius:1.6vmin;background:linear-gradient(#d9a066,#b97a43);color:#2a1606;box-shadow:0 .8vmin 0 #7a4d27,0 1.6vmin 1.4vmin rgba(0,0,0,.3);animation:bob 3.2s ease-in-out infinite;white-space:nowrap;text-align:center}
.piece b{display:block;font-size:6.4vmin;line-height:1.1;font-weight:800}
.piece.picked{box-shadow:0 .8vmin 0 #7a4d27,0 0 0 .5vmin rgba(255,255,255,.75)}
@keyframes bob{0%,100%{transform:translate(-50%,-50%) rotate(-1.5deg)}50%{transform:translate(-50%,calc(-50% - 1vmin)) rotate(1.5deg)}}
.piece.going{z-index:2;animation:reel 1.8s ease-in both}
@keyframes reel{0%{transform:translate(-50%,-50%)}100%{transform:translate(calc(-50% + var(--dx,0px)),calc(-50% + var(--dy,0px))) scale(.8)}}
.xlines{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:3}
.xbridge{display:flex;align-items:stretch;gap:.8vmin;min-height:17vmin;padding:1vmin;border-radius:0 0 2.4vmin 2.4vmin;background:#164f93}
.bank{flex:0 0 auto;min-width:12vmin;padding:0 1vmin;border-radius:1.6vmin;background:linear-gradient(#4caf6a,#3a8f55);display:flex;align-items:center;justify-content:center;position:relative}
.bank.far{background:linear-gradient(#3a8f55,#2e7346);opacity:.75}.bank.far.shore{opacity:1;box-shadow:inset 0 0 0 .5vmin var(--gold)}
.plank{flex:1 1 0;min-width:0;position:relative;display:grid;place-items:center;border-radius:1vmin;font-weight:800;font-size:5vmin;text-align:center;white-space:nowrap;line-height:1.05;padding:0 .4vmin}
.plank.new{animation:plankpop .5s both}
@keyframes plankpop{0%{transform:translateY(-1.4vmin) scale(1.08)}100%{transform:none}}
.plank.crack{border-color:#ff5e7a;background:rgba(255,94,122,.25);animation:wobble .25s 4}
.angler{display:inline-block}.angler.off{opacity:.4}
.plank.on{background:linear-gradient(#d9a066,#b97a43);color:#2a1606;box-shadow:inset 0 -.6vmin 0 rgba(0,0,0,.2)}
.plank.gap{border:.4vmin dashed rgba(255,255,255,.3);color:rgba(255,255,255,.5)}
.plank.gap.now{border-color:var(--gold);color:var(--gold)}
.xteam{display:flex;justify-content:center;gap:1vmin;white-space:nowrap;z-index:2;max-width:100%}
.plank.here{display:flex;flex-direction:column;justify-content:space-between;align-items:center;padding:.8vmin .4vmin .6vmin}
.plank.here .fit{font-size:3.6vmin}
.xteam .face{width:6.4vmin;height:6.4vmin;filter:drop-shadow(0 .4vmin .3vmin rgba(0,0,0,.5))}
.shaky{animation:wobble .5s infinite;outline:.5vmin dashed #ffb020;outline-offset:.2vmin}
.shaky2{animation:wobble .25s infinite;outline:.6vmin dashed #ff5e7a;outline-offset:.2vmin}
.caution{font-size:3vmin;font-weight:800;color:#ffb020}
@media (prefers-reduced-motion:reduce){.piece:not(.going),.xpond::before,.plank.new{animation:none!important}}
.xteam.dance .angler{display:inline-block;animation:dance .7s ease-in-out infinite}
.bank.far.party{opacity:1;box-shadow:inset 0 0 0 .5vmin var(--gold);flex-direction:column;justify-content:center;position:relative}
.confetti{position:absolute;top:-7vmin;font-size:7vmin;animation:confetti 1s ease-in-out infinite alternate}
@keyframes confetti{from{transform:rotate(-15deg) scale(.9)}to{transform:rotate(15deg) scale(1.1)}}
@media (prefers-reduced-motion:reduce){.xteam.dance .angler,.confetti{animation:none!important}}`,
    full: true,
    screen: crossingScreen,
    after: () => afterCrossing(),
  },
  phone: {
    css: `
.prompt.sm{font-size:30px}
.tslots{font-size:28px;font-weight:800;letter-spacing:.08em;color:var(--ink);min-height:1.3em;word-break:break-word}
.pieces{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.pieces .piece{min-height:84px;border-radius:16px;border:3px solid #7a4d27;background:linear-gradient(#d9a066,#b97a43);color:#2a1606;display:grid;justify-items:center;align-content:center;gap:4px;padding:6px;touch-action:manipulation}
.pieces .piece b{font-size:34px;line-height:1;overflow-wrap:anywhere}
.pieces.w .piece b{font-size:22px}
.pieces .piece .pk{display:flex;gap:2px;min-height:30px}
.pieces .piece[aria-pressed=true]{outline:4px solid var(--gold);outline-offset:2px}
.pieces .piece:disabled{opacity:.8}
.danger{color:#ffb020;font-weight:800;min-height:1.4em;margin:0}
body.hc .pieces .piece{border-color:#fff}`,
    draw: () => drawCrossing(),
    // Tap a piece to pick it; tap it again to change your mind.
    click(e, s) {
      const b = e.target.closest('[data-piece]');
      if (b && s.mini && s.mini.cross) UI.sock.emit('p:tile', { id: s.mini.cross.stepId, i: +b.dataset.piece });
    },
  },
});
}
