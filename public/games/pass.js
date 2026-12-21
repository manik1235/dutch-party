{
// The Gouden Klomp Pass: an easter egg for Aydan, who asked whether the game would get a season pass.
// A joke store screen after his first turn (see seasonPass() in server.js). Nothing can be bought.
const t = I18N.t;
let passAt = 0;
function passScreen(s) {
  const c = s.pass || {};
  const p = UI.player(c.pid);
  if (!passAt) passAt = Date.now();
  // A countdown that's always "about to end", as these offers are.
  const left = 9 - Math.floor((Date.now() - passAt) / 1000) % 10;
  setTimeout(() => { if (UI.st && UI.st.phase === 'pass') UI.render(); }, 1000);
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

Games.add({
  id: 'pass',
  phases: ['pass'],
  tv: {
    css: `
.pass{flex:1;position:relative;overflow:hidden;border-radius:2.4vmin;padding:3vmin 4vmin;display:grid;align-content:center;justify-items:center;gap:1.4vmin;text-align:center;background:radial-gradient(circle at 30% 20%,#ffe27a,#f5a700 40%,#b8336a 100%);color:#2a1200}
.pshine{position:absolute;inset:-50%;background:conic-gradient(from 0deg,transparent 0 10%,rgba(255,255,255,.25) 10% 15%,transparent 15% 35%,rgba(255,255,255,.25) 35% 40%,transparent 40% 60%,rgba(255,255,255,.25) 60% 65%,transparent 65% 85%,rgba(255,255,255,.25) 85% 90%,transparent 90%);animation:spin 18s linear infinite;pointer-events:none}
.pass>*{position:relative}
.pass h1{margin:0;font-size:6.4vmin;letter-spacing:.05em;text-shadow:0 .4vmin 0 #fff3}
.pbadge{display:inline-block;animation:dance 1s ease-in-out infinite}
.pfor{margin:0;font-size:2.8vmin;font-weight:800;text-transform:uppercase;letter-spacing:.2em}
.pprice{font-size:4.6vmin;font-weight:800}.pprice s{opacity:.6}.pprice b{font-size:7vmin;color:#fff;text-shadow:0 .5vmin 0 #8b1d4a}
.ptag{display:inline-block;background:#e53935;color:#fff;font-size:2.4vmin;padding:.4vmin 1.4vmin;border-radius:1vmin;transform:rotate(-6deg);animation:waypulse .5s infinite alternate}
.pperks{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:1vmin 3vmin;text-align:left;font-size:2.9vmin;font-weight:700}
.pperks li{background:rgba(255,255,255,.55);border-radius:1.2vmin;padding:.8vmin 1.4vmin;animation:plankpop .5s both}
.pends{margin:0;font-size:3vmin;font-weight:800;color:#7a0d2e}
.pwait{margin:0;font-size:2.4vmin;opacity:.8}
.pass.done h2{font-size:5vmin;margin:0}.pass.done p{font-size:3.2vmin;margin:0}.pass.done .pbadge{font-size:12vmin}
@media (prefers-reduced-motion:reduce){.pshine,.pbadge,.ptag{animation:none}}`,
    full: true,
    music: null, // not a minigame: quiet, so the joke lands
    screen: passScreen,
  },
  phone: {
    // Buttons for the player it's offered to; everyone else waits.
    draw(s, p) {
      const c = s.pass || {};
      if (c.result) return `<h2>${esc(t(c.result === 'buy' ? 'pass.declined' : 'pass.wise'))}</h2><p>${esc(t('pass.free'))}</p>`;
      const who = UI.player(c.pid);
      if (c.pid !== p.id) return `<h2>${esc(t('pass.considering', { name: who ? who.name : '' }))}</h2>`;
      return `<h2>🥇 ${esc(t('pass.title'))}</h2><p><s>€ 99,99</s> <b>€ 49,99</b></p>
        <button class="btn" data-pass="buy">${esc(t('pass.buy'))}</button><button class="btn sec" data-pass="no">${esc(t('pass.no'))}</button>`;
    },
    click(e) {
      const b = e.target.closest('[data-pass]');
      if (!b || b.disabled) return;
      document.querySelectorAll('[data-pass]').forEach(x => { x.disabled = true; });
      UI.sock.emit('p:pass', b.dataset.pass);
    },
  },
});
}
