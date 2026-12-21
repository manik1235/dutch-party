{
// Koken (minigames/koken.js): the team cooks Dutch recipes from the ingredients on their phones. Phase 'cook'.
const t = I18N.t;

// The recipe on the left, in the learning language only: an ingredient's picture appears once it's in
// the pot. The pot on the right: whatever a player taps drops in (or bounces off, if it's wrong).
let cookEvent = 0, cookUntil = 0, cookAt = 0;
function cookScreen(s) {
  const c = s.mini.cook;
  if (!c || !c.dish) return `<div class="xwait"><h2>${esc(t('mini.koken.title'))}</h2></div>`;
  const ev = c.event || {};
  if (ev.at !== cookEvent) { cookEvent = ev.at; cookAt = Date.now(); cookUntil = Date.now() + 2600; setTimeout(() => { if (UI.st && UI.st.phase === 'cook') UI.render(); }, 2700); }
  const recent = Date.now() < cookUntil;
  const ago = `animation-delay:-${((Date.now() - cookAt) / 1000).toFixed(2)}s`;
  const who = id => { const p = UI.player(id); return p ? face(p.animal, 40) : ''; };
  const lines = c.lines.map(l => {
    const done = l.got >= l.need;
    const dots = l.need > 1 ? `<span class="kdots" aria-hidden="true">${Array.from({ length: l.need }, (_, i) => `<i class="${i < l.got ? 'on' : ''}"></i>`).join('')}</span>` : '';
    return `<li class="${done ? 'done' : ''}"><span class="kimg" aria-hidden="true">${done ? l.img : ''}</span><span>${esc(l.text)}</span>${dots}${done ? '<b class="tick" aria-hidden="true">✓</b>' : ''}</li>`;
  }).join('');
  // The pot: what's in it floats in the soup; the latest drops in from above, or bounces off.
  const soup = c.pot.slice(-8).map((img, i) => `<span style="left:${12 + (i * 37) % 70}%;animation-delay:-${(i * 0.7).toFixed(1)}s">${img}</span>`).join('');
  let fly = '';
  if (recent && ev.type === 'in') fly = `<div class="kfly in" style="${ago}">${ev.img}<span class="kby">${who(ev.by)}</span></div>`;
  if (recent && ev.type === 'wrong') fly = `<div class="kfly out" style="${ago}">${ev.img}<span class="kby">${who(ev.by)}</span></div><div class="kpuff" style="${ago}">💨</div>`;
  const burnt = recent && ev.type === 'burnt';
  const ready = recent && ev.type === 'done';
  const pips = Array.from({ length: c.maxMess }, (_, i) => `<span class="pip${i < c.maxMess - c.mess ? ' on' : ''}" aria-hidden="true"></span>`).join('');
  let status;
  if (ready) status = `<p class="xstat ok">${esc(t('tv.dishDone', { dish: ev.name }))}</p>`;
  else if (burnt) status = `<p class="xstat bad">${esc(t('tv.burnt'))}</p>`;
  else if (recent && ev.type === 'wrong') status = `<p class="xstat bad" role="alert">${esc(t(ev.enough ? 'tv.tooMuch' : 'tv.mess'))}</p>`;
  else if (ev.type === 'time') status = `<p class="xstat bad">${esc(t('tv.cookTime'))}</p>`;
  else status = `<p class="xstat">${esc(t('ph.cookLook'))}</p>`;
  // The dish in the TV's language only once it's done (or burnt): before that it gives ingredients away.
  const trans = (c.dish.names && (c.dish.names[I18N.lang] || c.dish.names.en)) || '';
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('tv.recipe'))}</small><b class="${UI.clueSize(c.dish.name)}" lang="${esc(s.learning)}">${esc(c.dish.name)}</b>${(ready || burnt) && trans && trans !== c.dish.name ? `<small class="ktrans">= ${esc(trans)}</small>` : ''}</div>
      <div class="xinfo"><div class="xpips">${pips}<span>${esc(t('tv.messes', { n: c.maxMess - c.mess }))}</span></div>
        <div class="kserved">🍽️ ${esc(t('tv.dishes', { n: c.dishes }))}</div></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${s.mini.left}</div>
    </div>
    <div class="kitchen">
      <ul class="krecipe" lang="${esc(s.learning)}">${lines}</ul>
      <div class="kstove">
        ${fly}
        <div class="kpot${burnt ? ' burnt' : ''}${ready ? ' ready' : ''}" style="${burnt || ready ? ago : ''}">
          <div class="ksteam" aria-hidden="true"><i></i><i></i><i></i></div>
          <div class="ksoup">${soup}</div>
          ${ready ? `<div class="kdish" style="${ago}">${c.dish.img}</div>` : ''}${burnt ? `<div class="kdish" style="${ago}">🔥</div>` : ''}
        </div>
      </div>
    </div>
    <div class="xfoot">${status}</div>`;
}

// Recipe lines: shrink a whole line (word, dots and tick) until it fits on the card.
function fitLines(root) {
  root.querySelectorAll('.krecipe li').forEach(li => {
    li.style.fontSize = '';
    let size = parseFloat(getComputedStyle(li).fontSize);
    while (li.scrollWidth > li.clientWidth + 1 && size > 12) { size *= 0.92; li.style.fontSize = size + 'px'; }
  });
}

// Pictures only from level 3; levels 1 and 2 also see the name in their own language.
let cookFlash = 0;
function drawKitchen() {
  const c = UI.st.mini.cook, p = UI.mine();
  const hand = (c && c.hands[p.id]) || [];
  const named = p.level <= 2;
  const key = c && c.deal + ':' + named;
  if (UI.fresh(key)) {
    UI.$('main').innerHTML = `<p class="ask">${esc(t('ph.cookLook'))}</p>
      <div class="hand">${hand.map((x, i) => { const name = x.names[p.speaks] || x.names.en || ''; return `<button class="ing" data-ing="${i}" aria-label="${esc(name)}"><span aria-hidden="true">${x.img}</span>${named ? `<small>${esc(name)}</small>` : ''}</button>`; }).join('')}</div>
      <p class="xstat" id="kstat" aria-live="polite"></p>`;
  }
  // A flash on the button you just tapped: green into the pot, red for a mess.
  const ev = c && c.event;
  if (ev && ev.by === p.id && ev.at !== cookFlash && (ev.type === 'in' || ev.type === 'wrong')) {
    cookFlash = ev.at;
    const b = [...document.querySelectorAll('#main [data-ing]')].find(x => x.querySelector('span').textContent === ev.img);
    if (b) { b.classList.remove('ok', 'no'); void b.offsetWidth; b.classList.add(ev.type === 'in' ? 'ok' : 'no'); }
  }
  const busy = ev && (ev.type === 'done' || ev.type === 'burnt') && Date.now() - ev.at < 2500;
  document.querySelectorAll('#main [data-ing]').forEach(b => { b.disabled = !!busy; });
  UI.$('kstat').textContent = !ev ? '' : ev.type === 'done' ? t('tv.dishDone', { dish: ev.name }) : ev.type === 'burnt' ? t('tv.burnt') : ev.type === 'wrong' && ev.by === p.id ? t(ev.enough ? 'tv.tooMuch' : 'tv.mess') : '';
}

Games.add({
  id: 'koken',
  phases: ['cook'],
  tv: {
    css: `
.kitchen{flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;gap:3vmin}
.krecipe{list-style:none;margin:0;padding:2.4vmin 3vmin;border-radius:2vmin;background:#fff8e7;color:#3a2a12;display:flex;flex-direction:column;justify-content:center;gap:1.6vmin;box-shadow:0 1vmin 0 #d8c7a2;transform:rotate(-1deg)}
.krecipe li{display:flex;align-items:center;gap:1.6vmin;font-size:5.4vmin;font-weight:800;white-space:nowrap;min-width:0;overflow:hidden}
.krecipe li .fit{flex:0 0 auto}
.krecipe .kimg{flex:0 0 6vmin;height:6vmin;display:grid;place-items:center;border-radius:1.2vmin;border:.4vmin dashed #d8c7a2;font-size:4.4vmin}
.krecipe li.done{color:#2e8b57}.krecipe li.done .kimg{border-color:transparent;animation:plankpop .5s both}
.kdots{display:flex;gap:.6vmin}.kdots i{width:2vmin;height:2vmin;border-radius:50%;border:.35vmin solid #b49a68}.kdots i.on{background:#2e8b57;border-color:#2e8b57}
.tick{margin-left:auto;font-size:4vmin}
.ktrans{display:block;margin-top:.4vmin}
.kserved{font-weight:800;color:var(--ink);font-size:2.6vmin}
.kstove{position:relative;display:flex;align-items:flex-end;justify-content:center;padding-bottom:2vmin}
.kpot{position:relative;width:80%;height:52%;border-radius:1.4vmin 1.4vmin 14vmin 14vmin;background:linear-gradient(#5d6b80,#39434f);box-shadow:inset 0 -2vmin 3vmin rgba(0,0,0,.35),0 2vmin 0 #1c2230}
.kpot::before,.kpot::after{content:'';position:absolute;top:22%;width:7vmin;height:3vmin;border-radius:2vmin;background:#39434f}
.kpot::before{left:-5vmin}.kpot::after{right:-5vmin}
.ksoup{position:absolute;left:4%;right:4%;top:-1.6vmin;height:5vmin;border-radius:50%;background:radial-gradient(ellipse,#f1a34a,#c9732a);overflow:visible}
.ksoup span{position:absolute;top:-1vmin;font-size:5vmin;animation:soup 2.4s ease-in-out infinite}
@keyframes soup{0%,100%{transform:translateY(0) rotate(-8deg)}50%{transform:translateY(-.8vmin) rotate(8deg)}}
.ksteam{position:absolute;left:0;right:0;top:-14vmin;height:12vmin;display:flex;justify-content:center;gap:5vmin;pointer-events:none}
.ksteam i{width:2.4vmin;height:10vmin;border-radius:2vmin;background:linear-gradient(transparent,rgba(255,255,255,.35));animation:steam 2.6s ease-in-out infinite}
.ksteam i:nth-child(2){animation-delay:-.9s}.ksteam i:nth-child(3){animation-delay:-1.7s}
@keyframes steam{0%{transform:translateY(2vmin) scaleY(.6);opacity:0}50%{opacity:1}100%{transform:translateY(-3vmin) scaleY(1.1);opacity:0}}
.kpot.burnt{background:linear-gradient(#2a2a2a,#111);animation:wobble .25s 6}
.kpot.burnt .ksoup{background:radial-gradient(ellipse,#3b2a1a,#1a120a)}
.kfly{position:absolute;left:50%;top:0;font-size:12vmin;z-index:3;transform:translateX(-50%)}
.kfly .kby{position:absolute;right:-5vmin;top:0}.kfly .kby .face{width:5vmin;height:5vmin}
.kfly.in{animation:drop .9s ease-in both}
@keyframes drop{0%{top:-4%;opacity:0;transform:translateX(-50%) scale(1.2)}15%{opacity:1}85%{top:46%;opacity:1;transform:translateX(-50%) scale(.8)}100%{top:52%;opacity:0;transform:translateX(-50%) scale(.5)}}
.kfly.out{animation:bounce 1.4s ease-out both}
@keyframes bounce{0%{top:-4%;opacity:0}20%{opacity:1}45%{top:36%;transform:translateX(-50%) rotate(0)}75%{top:10%;transform:translateX(60%) rotate(160deg);opacity:1}100%{top:30%;transform:translateX(140%) rotate(300deg);opacity:0}}
.kpuff{position:absolute;left:55%;top:34%;font-size:10vmin;animation:puff 1.4s ease-out both;z-index:2}
@keyframes puff{0%,30%{opacity:0;transform:scale(.4)}50%{opacity:1}100%{opacity:0;transform:scale(1.6) translateY(-4vmin)}}
.kdish{position:absolute;left:50%;top:-16vmin;font-size:16vmin;transform:translateX(-50%);animation:serve 2.6s ease-out both;z-index:3}
@keyframes serve{0%{transform:translateX(-50%) translateY(8vmin) scale(.3);opacity:0}25%{transform:translateX(-50%) scale(1.15);opacity:1}40%,100%{transform:translateX(-50%) scale(1)}}
@media (prefers-reduced-motion:reduce){.ksoup span,.ksteam i,.kpot.burnt{animation:none!important}}`,
    full: true,
    screen: cookScreen,
    after: root => fitLines(root),
  },
  phone: {
    css: `
.hand{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:8px 0}
.hand .ing{min-height:118px;border-radius:20px;border:3px solid var(--line);background:var(--bg2);display:grid;justify-items:center;align-content:center;gap:4px;touch-action:manipulation;color:var(--ink)}
.hand .ing span{font-size:58px;line-height:1}
.hand .ing small{font-size:17px;font-weight:700;color:var(--soft)}
.hand .ing:active{transform:scale(.95)}
.hand .ing.ok{animation:okflash .6s}
.hand .ing.no{animation:noflash .6s}
body.hc .hand .ing{border-color:#fff}`,
    draw: () => drawKitchen(),
    click(e, s) {
      const b = e.target.closest('[data-ing]');
      if (b && s.mini.cook) UI.sock.emit('p:tile', { id: s.mini.cook.deal, i: +b.dataset.ing });
    },
  },
});
}
