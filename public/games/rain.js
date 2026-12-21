{
// Woordregen (minigames/rain.js): words fall on the TV; catch the ones in your topic.
// The phone's big button sends on pointerdown (see drawRain), so there's no click handler.
const t = I18N.t;

// Each word falls from its own spot. Its position comes from its age on the game clock (sent with every
// update), so it carries on smoothly when the screen is redrawn, and stops when the game is paused.
let rainClock = { now: -1, at: 0 };
function rainScreen(s) {
  const c = s.mini.rain;
  if (!c) return `<div class="xwait"><h2>${esc(t('mini.rain.title'))}</h2></div>`;
  if (c.now !== rainClock.now) rainClock = { now: c.now, at: Date.now() };
  const now = c.now + (UI.st.paused ? 0 : Date.now() - rainClock.at);
  const drops = c.drops.map(d => {
    const age = Math.max(0, now - d.born) / 1000;
    const who = d.caught.map(id => { const p = UI.player(id); return p ? face(p.animal, 34) : ''; }).join('');
    return `<div class="drop${d.caught.length ? ' caught' : ''}" style="left:${d.x}%;animation-duration:${(c.fallMs / 1000).toFixed(2)}s;animation-delay:-${age.toFixed(2)}s" lang="${esc(s.learning)}">${esc(d.text)}${who ? `<span class="dwho">${who}</span>` : ''}</div>`;
  }).join('');
  const players = s.players.map(x => {
    const tp = c.topics[x.id];
    const last = c.last[x.id];
    const flash = last && UI.age(`rain:${x.id}:${last.at}`) < 900 ? (last.ok ? ' ok' : ' no') : '';
    return `<div class="rp${flash}">${face(x.animal, 48)}<div><b>${esc(x.name)}</b><small>${tp ? esc(t('topic.' + tp)) : ''}</small></div><span class="rscore">${s.mini.scores[x.id] || 0}</span></div>`;
  }).join('');
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('mini.label'))}</small><b>${esc(t('mini.rain.title'))}</b></div>
      <div class="xinfo"><span>${esc(t('tv.rainHint'))}</span></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${s.mini.left}</div>
    </div>
    <div class="sky">${drops}</div>
    <div class="rplayers">${players}</div>`;
}

let rainFlash = 0;
function drawRain() {
  const c = UI.st.mini.rain, p = UI.mine();
  const tp = c.topics[p.id];
  if (!tp) return `<h2>${esc(t('ph.listenTv'))}</h2>`;
  if (UI.fresh(c.id)) {
    UI.$('main').innerHTML = `<p class="ask">${esc(t('ph.rainTopic'))}</p><h2 class="rtopic">${esc(t('topic.' + tp))}</h2>
      <button class="rtap" id="rtap" type="button">${esc(t('ph.rainTap'))}</button>
      <p class="rfeed" id="rfeed" aria-live="polite"></p><p class="ask" id="rscore"></p>`;
    UI.announce(t('ph.rainTopic') + ' ' + t('topic.' + tp));
    // pointerdown, not click: in a fast game every millisecond counts.
    UI.$('rtap').addEventListener('pointerdown', e => { e.preventDefault(); if (!c.over) UI.sock.emit('p:tile', { id: c.id }); });
    UI.$('rtap').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); UI.sock.emit('p:tile', { id: c.id }); } });
  }
  const last = c.last[p.id];
  if (last && last.at !== rainFlash) {
    rainFlash = last.at;
    const f = UI.$('rfeed');
    f.textContent = last.ok ? '✓ ' + last.text + (last.meaning && last.meaning !== last.text ? ' = ' + last.meaning : '') : '✗ ' + t('ph.rainMiss');
    f.className = 'rfeed ' + (last.ok ? 'ok' : 'no');
    const b = UI.$('rtap'); b.classList.remove('ok', 'no'); void b.offsetWidth; b.classList.add(last.ok ? 'ok' : 'no');
  }
  UI.$('rtap').disabled = !!c.over;
  UI.$('rscore').textContent = t('ph.score', { n: UI.st.mini.scores[p.id] || 0 });
}

Games.add({
  id: 'rain',
  phases: ['rain'],
  tv: {
    css: `
.sky{flex:1;min-height:0;position:relative;overflow:hidden;border-radius:2.4vmin;background:linear-gradient(#26407a,#1a2c58 70%,#18284f)}
.sky::after{content:'';position:absolute;left:0;right:0;bottom:0;height:3vmin;background:linear-gradient(transparent,rgba(94,224,143,.25))}
.drop{position:absolute;top:0;transform:translate(-50%,-100%);padding:.8vmin 2vmin;border-radius:2vmin;background:#eef2ff;color:#1b1f3b;font-size:4.4vmin;font-weight:800;white-space:nowrap;box-shadow:0 .6vmin 0 rgba(0,0,0,.25);animation-name:fall;animation-timing-function:linear;animation-fill-mode:both}
@keyframes fall{from{top:0}to{top:calc(100% + 8vmin)}}
.drop.caught{background:#5ee08f}
.dwho{position:absolute;left:100%;top:50%;transform:translateY(-50%);margin-left:.6vmin;display:flex} /* beside the word, so the faces leave the screen with it */.dwho .face{width:4.6vmin;height:4.6vmin}
body.paused .drop{animation-play-state:paused}
.rplayers{display:flex;gap:2vmin;justify-content:center;flex-wrap:wrap}
.rp{display:flex;align-items:center;gap:1.2vmin;padding:.8vmin 1.6vmin;border-radius:2vmin;background:var(--bg2);border:2px solid var(--line);min-width:22vmin}
.rp b{display:block;font-size:2.6vmin}.rp small{display:block;font-size:2.4vmin;color:var(--gold);font-weight:700}
.rp .rscore{margin-left:auto;font-size:4vmin;font-weight:800}
.rp.ok{border-color:#5ee08f}.rp.no{border-color:#ff8b8f}`,
    full: true,
    screen: rainScreen,
  },
  phone: {
    css: `
.rtopic{font-size:40px;color:var(--gold);margin:4px 0 14px}
.rtap{width:100%;min-height:42vh;border-radius:28px;border:4px solid #7fb2ff;background:radial-gradient(circle at 50% 40%,#3b82f6,#1e3a8a);color:#fff;font-size:44px;font-weight:800;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.rtap:active{transform:scale(.97)}
.rtap.ok{animation:okflash .5s}.rtap.no{animation:noflash .5s}
#main .rfeed{font-size:24px;font-weight:800;min-height:1.4em;margin:10px 0 0}#main .rfeed.ok{color:#5ee08f}#main .rfeed.no{color:#ff8b8f}`,
    draw: s => (s.mini.rain ? drawRain() : ''),
  },
});
}
