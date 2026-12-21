{
// Verstoppertje (minigames/hide.js): one player hides in a scene, the others guess where, with hints in Dutch.
const t = I18N.t;

// The scene is a place: a room (wall, window, wooden floor) or a garden (sky, grass, fence), with the
// four things standing in it, each with its Dutch name. Only the latest guess shows, as a tag over the
// thing that was guessed (the seeker's face and the place word, orange when warm), so everyone sees
// what was tried; it moves on with the next guess. The full warm/cold list is on the phones. When the
// hider is found (or the round ends), their face appears in the spot itself.
const HINT_KEYS = { thing: 'tv.hideThing', prep: 'tv.hidePrep', cold: 'tv.hideCold', none: 'tv.hideNone', found: 'tv.hideFoundHint' };
const HINT_NL = { thing: 'Warm! Goed voorwerp.', prep: 'Warm! Goed woordje.', cold: 'Koud!', none: '…', found: 'Gevonden!' };
// Where the four things stand: x across the scene, y where they touch the floor (both %), size in vmin.
// Further back (higher up) is a little smaller.
const SPOTS = [{ x: 17, y: 70, s: 21 }, { x: 40, y: 86, s: 19 }, { x: 62, y: 66, s: 20 }, { x: 84, y: 84, s: 18 }];
// The TV redraws every second (for the timer), so the latest-guess tag only pops in on the draw where
// that guess is new; after that it stays still.
let shownGuess = '';
function hideScene(c) {
  const hider = UI.player(c.hider);
  const at = c.reveal ? c.spots[c.reveal.spot] : null;
  const last = [...c.tries].reverse().find(tr => tr.spot != null);
  const lastSpot = last && !c.reveal ? c.spots[last.spot] : null;
  const guessKey = lastSpot ? `${c.hider}|${c.tries.length}|${last.by}|${last.spot}` : '';
  const isNew = guessKey !== shownGuess;
  shownGuess = guessKey;
  const things = c.things.map((th, k) => {
    const pos = SPOTS[k % SPOTS.length];
    const who = lastSpot && lastSpot.thing === th.id && UI.player(last.by);
    const tried = who ? `<span class="htag ${last.hint}${isNew ? ' pop' : ''}" lang="nl">${face(who.animal, 30)}${esc(lastSpot.prep)}</span>` : '';
    const here = at && at.thing === th.id && hider ? `<span class="hface at-${at.prep}">${face(hider.animal, 60)}</span>` : '';
    return `<div class="hobj${pos.x > 70 ? ' right' : ''}" style="left:${pos.x}%;top:${pos.y}%;--s:${pos.s}vmin"><span class="hemo">${th.img}</span>${here}${tried}<b class="hname" lang="nl">${esc(th.nl)}</b></div>`;
  }).join('');
  const deco = c.scene === 'out'
    ? '<span class="hdeco sun">☀️</span><span class="hdeco cloud">☁️</span><span class="hdeco fence"></span>'
    : '<span class="hdeco window"></span><span class="hdeco lamp">💡</span><span class="hdeco pic">🖼️</span>';
  return `<div class="hscene ${c.scene === 'out' ? 'out' : 'in'}${c.stage === 'hiding' ? ' dark' : ''}">${deco}${things}</div>`;
}

function hideScreen(s) {
  const c = s.mini.hide;
  if (!c || !c.hider) return `<div class="xwait"><h2>${esc(t('mini.hide.title'))}</h2></div>`;
  const hider = UI.player(c.hider), seeker = c.seeker && UI.player(c.seeker);
  const at = c.reveal ? c.spots[c.reveal.spot] : null;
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
    ${hideScene(c)}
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
.hscene{position:relative;flex:1;min-height:0;border-radius:3vmin;overflow:hidden;transition:filter .6s}
.hscene.in{background:linear-gradient(#e9d8b4 0 58%,#c7a57a 58% 59.5%,#a8784a 59.5%);background-image:repeating-linear-gradient(90deg,rgba(0,0,0,.05) 0 2px,transparent 2px 5vmin),linear-gradient(#e9d8b4 0 58%,#c7a57a 58% 59.5%,#a8784a 59.5%)}
.hscene.in::after{content:"";position:absolute;left:0;right:0;top:59.5%;bottom:0;background:repeating-linear-gradient(90deg,transparent 0 11vmin,rgba(0,0,0,.12) 11vmin 11.3vmin)}
.hscene.out{background:linear-gradient(#8fd0f5 0 52%,#6cbf5a 52%)}
.hscene.dark{filter:brightness(.45)}
.hdeco{position:absolute;pointer-events:none}
.hdeco.window{left:42%;top:8%;width:16%;height:30%;border:1vmin solid #fff;border-radius:1vmin;background:linear-gradient(#9fd6ff,#d9f1ff);box-shadow:inset 0 0 0 .4vmin #fff}
.hdeco.window::before{content:"";position:absolute;left:50%;top:0;bottom:0;width:.6vmin;background:#fff;transform:translateX(-50%)}
.hdeco.lamp{left:70%;top:0;font-size:5vmin}.hdeco.pic{left:12%;top:16%;font-size:7vmin}
.hdeco.sun{right:7%;top:6%;font-size:8vmin}.hdeco.cloud{left:22%;top:9%;font-size:7vmin;opacity:.9}
.hdeco.fence{left:0;right:0;top:40%;height:12%;background:repeating-linear-gradient(90deg,#f4ecd8 0 2vmin,transparent 2vmin 5vmin),linear-gradient(transparent 30%,#f4ecd8 30% 40%,transparent 40% 70%,#f4ecd8 70% 80%,transparent 80%)}
.hobj{position:absolute;width:var(--s);height:var(--s);transform:translate(-50%,-100%);display:grid;place-items:center}
.hemo{font-size:var(--s);line-height:1;position:relative;z-index:2}
.hname{position:absolute;top:100%;left:50%;transform:translate(-50%,.6vmin);white-space:nowrap;font-size:2.6vmin;font-weight:800;color:#2a1600;background:#fff7e6;padding:.1vmin 1.2vmin;border-radius:1vmin;z-index:5}
/* A spot around a thing, as a tag (a try) or the hider's face (the reveal). */
.htag,.hface{position:absolute;z-index:4}
/* The latest guess: over the thing (the floor and the name are below it). */
.htag{left:50%;top:0;transform:translate(-50%,-115%);display:inline-flex;align-items:center;gap:.6vmin;padding:.4vmin 1.6vmin .4vmin .5vmin;border-radius:999px;font-size:3vmin;font-weight:800;white-space:nowrap;background:#1b1f3b;color:#fff;border:.35vmin solid #888}
.htag.pop{animation:tagpop .35s ease-out}
@keyframes tagpop{from{transform:translate(-50%,-115%) scale(.4);opacity:0}}
.htag.thing,.htag.prep{border-color:#ffa94d;color:#ffd08a}
.htag.found{border-color:#5ee08f;color:#5ee08f}
.at-onder{left:50%;top:82%;transform:translate(-50%,0)}
.at-op{left:50%;top:22%;transform:translate(-50%,-100%)}
.at-in{left:50%;top:45%;transform:translate(-50%,-50%)}
.at-achter{left:88%;top:8%;transform:translate(-50%,-50%)}
.at-naast{left:100%;top:55%;transform:translate(10%,-50%)}
.at-voor{left:12%;top:78%;transform:translate(-50%,-50%);z-index:6}
.hface.at-achter{z-index:1}
/* Near the right edge, "naast" goes on the left, so it stays in the scene. */
.hobj.right .hface.at-naast{left:0;transform:translate(-110%,-50%)}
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
