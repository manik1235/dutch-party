{
// Fietsrace (minigames/race.js): two teams race bikes along a canal; right answers pedal.
const t = I18N.t;

// A bike drawn in SVG (so it always faces the finish), with the team's riders above it.
const BIKE = c => `<svg class="bike" viewBox="0 0 64 40" aria-hidden="true"><g fill="none" stroke="#1b1f3b" stroke-width="3"><circle class="wheel" cx="13" cy="27" r="10"/><circle class="wheel" cx="51" cy="27" r="10"/></g><g fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M13 27 L26 12 L44 12 L51 27 M26 12 L32 27 L44 12 M32 27 L13 27"/><path d="M24 7 h8 M44 12 l-2 -6 h6"/></g></svg>`;
// The canal between the lanes, with a duck and a boat drifting along. The screen is redrawn on every
// update, which would restart their drift each time (they'd jump back), so each one's place in its
// drift comes from the clock instead.
const drift = secs => `animation-delay:-${((Date.now() / 1000) % secs).toFixed(2)}s`;
const canal = () => `<div class="canal" aria-hidden="true"><span style="${drift(30)}">🦆</span><span style="${drift(45)}">⛵</span></div>`;

// The bikes slide to each new place. The screen is rebuilt on every update, which would make a new
// bike appear at its new place at once, so: note where each bike is on screen just before the rebuild
// (part-way through a slide, perhaps), and in after() start the new one there and let it slide on.
let wasAt = {};
function noteBikes() {
  wasAt = {};
  document.querySelectorAll('#stage .rider[data-team]').forEach(el => {
    const road = el.parentElement.getBoundingClientRect(), me = el.getBoundingClientRect();
    if (road.width) wasAt[el.dataset.team] = ((me.left + me.width / 2 - road.left) / road.width) * 100;
  });
}
function slideBikes(root) {
  root.querySelectorAll('.rider[data-team]').forEach(el => {
    const from = wasAt[el.dataset.team], to = el.style.left;
    if (from == null || Math.abs(from - parseFloat(to)) < 0.1) return;
    el.style.transition = 'none';
    el.style.left = from.toFixed(2) + '%';
    void el.offsetWidth; // apply that position before sliding on
    el.style.transition = '';
    el.style.left = to;
  });
}

function raceScreen(s) {
  noteBikes();
  const c = s.mini.race;
  if (!c) return `<div class="xwait"><h2>${esc(t('mini.race.title'))}</h2></div>`;
  const lanes = c.teams.map(tm => {
    const riders = tm.members.map(id => { const p = UI.player(id); return p ? face(p.animal, 44) : ''; }).join('');
    const wob = c.wobble[tm.id] && UI.age(`wobble:${tm.id}:${c.wobble[tm.id]}`) < 900 ? ' wobble' : '';
    const won = c.winner === tm.id ? ' won' : '';
    return `<div class="lane-r" style="--team:${tm.colour}">
        <div class="lname"><b>${tm.emblem} ${esc(tm.name)}</b><span>${Math.round(tm.pos)}%</span></div>
        <div class="road"><div class="rider${wob}${won}" data-team="${esc(tm.id)}" style="left:${(3 + tm.pos * 0.86).toFixed(1)}%"><div class="riders">${riders}</div>${BIKE(tm.colour)}</div><div class="finish" aria-hidden="true"></div></div>
      </div>`;
  }).join(canal());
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

// Your team at the top, then a question; a right answer pedals, a wrong one wobbles for a moment.
function drawRace() {
  const c = UI.st.mini.race, p = UI.mine();
  const side = c.teams.find(tm => tm.members.includes(p.id));
  if (!side) return `<h2>${esc(t('ph.listenTv'))}</h2>`;
  const q = c.q[p.id];
  const key = c.winner ? 'end' : q ? q.id : 'wait';
  if (UI.fresh(key)) {
    const head = `<p class="myteam" style="--team:${side.colour}">${esc(side.emblem + ' ' + side.name)} · ${Math.round(side.pos)}%</p>`;
    let body;
    if (c.winner) {
      const w = c.teams.find(tm => tm.id === c.winner);
      body = `<h2>${esc(w ? t('msg.raceWins', { team: w.name }) : t('msg.raceTie'))}</h2>`;
    } else if (q) {
      body = `<p class="ask">${esc(t('ph.racePedal'))}</p><div class="prompt" lang="${esc(q.from)}">${esc(q.prompt)}</div>
        <div class="opts">${q.options.map((o, i) => `<button class="opt" data-race="${i}" lang="${esc(q.to)}">${esc(o)}</button>`).join('')}</div>`;
    } else {
      const last = c.last[p.id];
      body = `<h2 class="wobbly">${esc(t('ph.raceWobble'))}</h2>${last && last.answer ? `<p>${esc(t('ph.raceWas', { answer: last.answer }))}</p>` : ''}`;
    }
    UI.$('main').innerHTML = head + `<div id="rbody">${body}</div>`;
  }
  const h = UI.$('main').querySelector('.myteam');
  if (h) h.textContent = side.emblem + ' ' + side.name + ' · ' + Math.round(side.pos) + '%';
}

Games.add({
  id: 'race',
  phases: ['race'],
  tv: {
    css: `
.track{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:1.4vmin;border-radius:2.4vmin;padding:2vmin;background:linear-gradient(#cfe8c8,#b9dcae)}
.lane-r{display:grid;gap:.6vmin}
.lname{display:flex;justify-content:space-between;align-items:baseline;color:#1b1f3b}
.lname b{font-size:3.2vmin;color:var(--team)}.lname span{font-size:2.8vmin;font-weight:800}
.road{position:relative;height:19vmin;border-radius:1.6vmin;background:repeating-linear-gradient(90deg,#8a8f99 0 4vmin,#7d828c 4vmin 8vmin);box-shadow:inset 0 -.8vmin 0 rgba(0,0,0,.15);border-top:.5vmin solid var(--team)}
.finish{position:absolute;right:2%;top:0;bottom:0;width:2.2vmin;background:repeating-conic-gradient(#fff 0 25%,#111 0 50%) 0 0/2.2vmin 2.2vmin}
.rider{position:absolute;bottom:.6vmin;width:17vmin;transform:translateX(-50%);transition:left .45s ease-out;display:grid;justify-items:center}
.riders{display:flex;margin-bottom:-3vmin;z-index:1}.riders .face{width:7vmin;height:7vmin;margin:0 -.8vmin}
.bike{width:16vmin;height:10vmin}
.rider .wheel{transform-box:fill-box;transform-origin:center;stroke-dasharray:6 3;animation:spin .6s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.rider.wobble{animation:bwobble .3s 3}
@keyframes bwobble{25%{transform:translateX(-50%) rotate(-8deg)}75%{transform:translateX(-50%) rotate(8deg)}}
.rider.won .riders{animation:dance .7s ease-in-out infinite}
.canal{height:4.6vmin;border-radius:1vmin;background:linear-gradient(#3b82c8,#2563a6);position:relative;overflow:hidden}
.canal span{position:absolute;top:.4vmin;font-size:3.2vmin;animation:drift 30s linear infinite;transform:scaleX(-1)}
.canal span:last-child{animation-duration:45s}
@media (prefers-reduced-motion:reduce){.rider .wheel,.canal span,.rider.won .riders{animation:none}}`,
    full: true,
    screen: raceScreen,
    after: root => slideBikes(root),
  },
  phone: {
    css: `
#main .wobbly{color:#ffb020;animation:shake .4s 3}`,
    draw: s => (s.mini.race ? drawRace() : ''),
    click(e, s) {
      const b = e.target.closest('[data-race]');
      const q = b && s.mini.race && s.mini.race.q[UI.mine().id];
      if (!q) return;
      document.querySelectorAll('[data-race]').forEach(x => { x.disabled = true; });
      UI.sock.emit('p:tile', { id: q.id, i: +b.dataset.race });
    },
  },
});
}
