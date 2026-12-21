{
// Verstoppertje (minigames/hide.js): one player hides in a scene, the others guess where, with hints in Dutch.
const t = I18N.t;

// Each thing has its place words beside it. Tried spots turn warm (orange) or cold (grey) with the
// seeker's face; when the hider is found (or the round ends) their face appears in the spot itself:
// under the bed, behind the tree, in the box…
const HINT_KEYS = { thing: 'tv.hideThing', prep: 'tv.hidePrep', cold: 'tv.hideCold', none: 'tv.hideNone', found: 'tv.hideFoundHint' };
const HINT_NL = { thing: 'Warm! Goed voorwerp.', prep: 'Warm! Goed woordje.', cold: 'Koud!', none: '…', found: 'Gevonden!' };
function hideScreen(s) {
  const c = s.mini.hide;
  if (!c || !c.hider) return `<div class="xwait"><h2>${esc(t('mini.hide.title'))}</h2></div>`;
  const hider = UI.player(c.hider), seeker = c.seeker && UI.player(c.seeker);
  const at = c.reveal ? c.spots[c.reveal.spot] : null;
  const triedAt = {};
  c.tries.forEach(tr => { if (tr.spot != null) triedAt[tr.spot] = tr; });
  const things = c.things.map(th => {
    const chips = c.spots.filter(sp => sp.thing === th.id).map(sp => {
      const tr = triedAt[sp.i], hit = at && at.i === sp.i;
      const who = tr && UI.player(tr.by);
      return `<span class="hchip${tr ? ' ' + tr.hint : ''}${hit ? ' hit' : ''}" lang="nl">${who ? face(who.animal, 26) : ''}${esc(sp.prep)}</span>`;
    }).join('');
    const here = at && at.thing === th.id && hider ? `<span class="hface p-${at.prep}">${face(hider.animal, 64)}</span>` : '';
    return `<div class="hthing"><div class="himg">${here}<span class="hemo">${th.img}</span></div><b lang="nl">${esc(th.nl)}</b><div class="hchips">${chips}</div></div>`;
  }).join('');
  const dots = Array.from({ length: 4 }, (_, i) => { const tr = c.tries[i]; return `<i class="hdot${tr ? ' ' + tr.hint : ''}"></i>`; }).join('');
  const head = c.stage === 'hiding' ? t('tv.hideHiding', { name: hider ? hider.name : '' })
    : c.stage === 'reveal' ? t(c.found ? 'tv.hideFoundHead' : 'tv.hideSafeHead', { name: hider ? hider.name : '' })
    : t('tv.hideWhere', { name: hider ? hider.name : '' });
  // The last try and its hint, in Dutch with the meaning.
  const last = c.tries[c.tries.length - 1];
  let foot = '';
  if (c.stage === 'reveal' && at) foot = `<p class="xstat ok" lang="nl">${esc((hider ? hider.name : '') + ' zit ' + at.nl + '!')} <small>= ${esc(at.en)}</small></p>`;
  else if (last && c.stage === 'hint') {
    const sp = last.spot != null ? c.spots[last.spot] : null, who = UI.player(last.by);
    foot = `<p class="xstat hint ${last.hint}">${who ? face(who.animal, 34) : ''} <span lang="nl">${sp ? esc(sp.nl) + ' → ' : ''}${esc(HINT_NL[last.hint])}</span> <small>${esc(t(HINT_KEYS[last.hint]))}</small></p>`;
  } else if (seeker) foot = `<p class="xstat">${face(seeker.animal, 34)} ${esc(t('tv.hideLooking', { name: seeker.name }))}</p>`;
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('mini.hide.title'))} · ${esc(t('tv.hideRound', { i: s.mini.i, n: s.mini.n }))}</small><b>${hider ? face(hider.animal, 40) : ''} ${esc(head)}</b></div>
      <div class="xinfo"><span>${esc(t('tv.hideTries'))}</span><span class="hdots">${dots}</span></div>
      <div class="count${s.mini.left <= 5 ? ' low' : ''}">${c.stage === 'hiding' || c.stage === 'seeking' ? s.mini.left : ''}</div>
    </div>
    <div class="hscene${c.stage === 'hiding' ? ' dark' : ''}">${things}</div>
    <div class="xfoot">${foot}</div>`;
}

// Spots are grouped by thing. At levels 1 and 2 each button also shows what the phrase means.
function drawHide() {
  const c = UI.st.mini.hide, p = UI.mine();
  const hiding = c.stage === 'hiding' && c.hider === p.id;
  const seeking = c.stage === 'seeking' && c.seeker === p.id;
  const key = [c.id, c.stage, hiding, seeking, c.tries.length, c.reveal ? 1 : 0].join(':');
  if (!UI.fresh(key)) return;
  const hider = UI.player(c.hider), seeker = c.seeker && UI.player(c.seeker);
  const help = p.level <= 2 && p.speaks !== UI.st.learning;
  const tried = {};
  c.tries.forEach(tr => { if (tr.spot != null) tried[tr.spot] = tr.hint; });
  const myspot = c.mine && c.mine.for === p.id ? c.spots[c.mine.spot] : null;
  const grid = active => c.things.map(th => `<div class="hgrp"><p class="hth"><span>${th.img}</span><b lang="nl">${esc(th.nl)}</b>${help ? `<small>${esc(th.en)}</small>` : ''}</p><div class="hbtns">${
    c.spots.filter(sp => sp.thing === th.id).map(sp => {
      const h = tried[sp.i], mineHere = myspot && myspot.i === sp.i;
      return `<button class="hb${h ? ' ' + h : ''}${mineHere ? ' me' : ''}" data-spot="${sp.i}" type="button"${active && !h ? '' : ' disabled'}><b lang="nl">${esc(sp.prep)}</b>${help ? `<small>${esc(sp.en.split(' the ')[0])}</small>` : ''}</button>`;
    }).join('')}</div></div>`).join('');
  let top;
  if (c.stage === 'reveal') {
    const at = c.spots[c.reveal.spot];
    top = `<h2 lang="nl">${esc((hider ? hider.name : '') + ' zit ' + at.nl + '!')}</h2><p>= ${esc(at.en)}</p>`;
  } else if (hiding) top = `<h2>${esc(t('ph.hideChoose'))}</h2>`;
  else if (c.stage === 'hiding') top = `<h2>${esc(t('ph.hideWaitHide', { name: hider ? hider.name : '' }))}</h2><p>${esc(t('ph.hideNoPeek'))}</p>`;
  else if (myspot) top = `<p class="ask">${esc(t('ph.hideYouAt'))}</p><h2 lang="nl">${esc(myspot.nl)}</h2><p>${esc(t('ph.hideStill', { name: seeker ? seeker.name : '' }))}</p>`;
  else if (seeking) top = `<h2>${esc(t('ph.hidePick', { name: hider ? hider.name : '' }))}</h2><p>${esc(t('ph.hideTriesLeft', { n: 4 - c.tries.length }))}</p>`;
  else top = `<h2>${esc(t('ph.hideLooking', { name: seeker ? seeker.name : '' }))}</h2>`;
  // Everyone sees the spots, except while someone else is hiding (nothing to see yet).
  const showGrid = c.stage !== 'hiding' || hiding;
  UI.$('main').innerHTML = `${top}${showGrid ? `<div class="hgrid">${grid(hiding || seeking)}</div>` : ''}`;
  if (hiding || seeking) UI.announce(hiding ? t('ph.hideChoose') : t('ph.hidePick', { name: hider ? hider.name : '' }));
}

Games.add({
  id: 'hide',
  phases: ['hide'],
  tv: {
    css: `
.hscene{flex:1;min-height:0;display:grid;grid-template-columns:repeat(4,1fr);gap:3vmin;align-items:center;padding:2vmin 3vmin;border-radius:3vmin;background:linear-gradient(#2c3466 0 62%,#3d6b3a 62%);transition:filter .6s}
.hscene.dark{filter:brightness(.45)}
.hthing{display:flex;flex-direction:column;align-items:center;gap:1.4vmin;text-align:center}
.himg{position:relative;width:24vmin;height:24vmin;display:grid;place-items:center}
.hemo{font-size:19vmin;line-height:1;position:relative;z-index:2}
.hthing>b{font-size:3.6vmin}
.hchips{display:flex;flex-wrap:wrap;justify-content:center;gap:1vmin}
.hchip{display:inline-flex;align-items:center;gap:.6vmin;padding:.6vmin 1.6vmin;border-radius:999px;border:.4vmin solid var(--line);font-size:2.8vmin;font-weight:800;background:rgba(0,0,0,.25)}
.hchip.thing,.hchip.prep{border-color:#ffa94d;color:#ffd08a}
.hchip.cold{opacity:.45;text-decoration:line-through}
.hchip.found,.hchip.hit{border-color:#5ee08f;color:#5ee08f;background:rgba(94,224,143,.15)}
.hface{position:absolute;z-index:3;animation:hpop .5s cubic-bezier(.3,1.6,.5,1)}
.hface.p-onder{bottom:-4vmin}.hface.p-op{top:-5vmin}.hface.p-in{top:30%;opacity:.95}
.hface.p-achter{z-index:1;top:0;right:-1vmin;transform:scale(.8)}.hface.p-naast{right:-7vmin;bottom:1vmin}.hface.p-voor{z-index:4;bottom:-3vmin;left:-2vmin;transform:scale(1.15)}
@keyframes hpop{from{transform:scale(0)}}
.hdots{display:inline-flex;gap:1vmin;margin-left:1.4vmin}.hdot{width:2.6vmin;height:2.6vmin;border-radius:50%;border:.4vmin solid var(--soft)}
.hdot.thing,.hdot.prep{background:#ffa94d;border-color:#ffa94d}.hdot.cold,.hdot.none{background:#666;border-color:#666}.hdot.found{background:#5ee08f;border-color:#5ee08f}
.xstat.hint{display:flex;align-items:center;gap:1.4vmin}.xstat.hint.thing,.xstat.hint.prep{color:#ffb35c}.xstat.hint small,.xstat small{font-size:.75em;color:var(--soft);font-weight:600}`,
    full: true,
    screen: hideScreen,
  },
  phone: {
    css: `
.hgrid{display:grid;gap:10px;margin-top:8px}
.hgrp{border:2px solid var(--line);border-radius:16px;padding:8px;background:var(--bg2)}
.hth{display:flex;align-items:center;gap:8px;margin:0 0 6px;font-size:18px}.hth span{font-size:28px}.hth small{color:var(--soft)}
.hbtns{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.hb{min-height:54px;border-radius:12px;border:2px solid var(--line);background:var(--bg);font-size:19px;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1}
.hb small{font-size:12px;color:var(--soft)}
.hb.thing,.hb.prep{border-color:#ffa94d;color:#ffb35c}.hb.cold{opacity:.4;text-decoration:line-through}.hb.found,.hb.me{border-color:#5ee08f;color:#5ee08f}
.hb:disabled{cursor:default}`,
    draw: s => (s.mini.hide && s.mini.hide.hider ? drawHide() : ''),
    click(e, s) {
      const b = e.target.closest('[data-spot]');
      if (!b || !s.mini.hide || !s.mini.hide.id) return;
      document.querySelectorAll('[data-spot]').forEach(x => { x.disabled = true; });
      UI.sock.emit('p:tile', { id: s.mini.hide.id, spot: +b.dataset.spot });
    },
  },
});
}
