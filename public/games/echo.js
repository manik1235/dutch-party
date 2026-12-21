{
// Echo (minigames/echo.js): the TV says a word, and everyone spells it on their phone from a set of letters.
// Phase 'echo'. On the TV it's in the board's centre panel: who's spelling and who's done, never the letters.
const t = I18N.t;

const SPEAKER = size => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#ffd23f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>`;
function echoScreen(s) {
  const c = s.mini.echo || {};
  const head = `<h3>${esc(t('tv.word', { i: s.mini.i, n: s.mini.n }))}</h3>`;
  if (c.reveal) {
    const meaning = (c.reveal.meanings && c.reveal.meanings[I18N.lang]) || c.reveal.answer;
    const names = c.reveal.spelled.map(id => UI.player(id)).filter(Boolean).map(x => x.name);
    return `${head}<div class="word" lang="${esc(s.learning)}">${esc(c.reveal.word)}</div><h2>= ${esc(meaning)}</h2><p>${esc(names.length ? t('tv.spelledBy', { names: names.join(', ') }) : t('tv.nobodySpelled'))}</p>`;
  }
  const who = s.players.map(x => {
    const done = c.done && c.done[x.id];
    const n = ((c.built && c.built[x.id]) || []).filter(v => v != null).length;
    const dots = Array.from({ length: c.slots || 0 }, (_, i) => `<i class="${done ? 'ok' : i < n ? 'on' : ''}"></i>`).join('');
    return `<div class="who${done ? ' ok' : ''}">${face(x.animal, 64)}${esc(x.name)}<span class="edots" aria-hidden="true">${dots}</span>${done ? `<b class="eplace">${esc(I18N.ordinal(done.place))}</b>` : ''}</div>`;
  }).join('');
  return `${head}<button class="again" id="again" type="button" aria-label="${esc(t('tv.sayAgain'))}" title="${esc(t('tv.sayAgain'))}">${SPEAKER(110)}</button><h2>${esc(t('tv.echoListen'))}</h2><div class="count${s.mini.left <= 5 ? ' low' : ''}">${s.mini.left}</div><div class="row">${who}</div>`;
}

// The letter buttons are built once per word; taps only change which are used and what's in the slots.
function drawEcho() {
  const c = UI.st.mini.echo, p = UI.mine();
  const tiles = c.tiles[p.id];
  if (!tiles) return `<h2>${esc(t('ph.listenTv'))}</h2>`;
  const up = x => esc(x.toUpperCase());
  if (UI.fresh(c.id)) {
    UI.$('main').innerHTML = `<p class="ask">${esc(t('tv.word', { i: UI.st.mini.i, n: UI.st.mini.n }))} · ${esc(t('ph.echoSpell'))}</p>
      ${c.hints[p.id] ? `<p class="ehint">${esc(t('ph.echoHint', { meaning: c.hints[p.id] }))}</p>` : ''}
      <div class="eslots" id="eslots" aria-live="polite"></div>
      <div class="etiles">${tiles.map((x, i) => `<button class="etile" data-tile="${i}" lang="${esc(UI.st.learning)}">${up(x)}</button>`).join('')}</div>
      <button class="btn sec ehear" id="ehear" type="button">🔊 ${esc(t('ph.hearAgain'))}</button>
      <div class="eact"><button class="btn sec" id="eundo" type="button">⌫ ${esc(t('ph.echoUndo'))}</button><button class="btn sec" id="eclear" type="button">${esc(t('ph.echoClear'))}</button></div>
      <p class="xstat" id="estat" aria-live="polite"></p>`;
    UI.announce(t('ph.echoSpell'));
  }
  const built = c.built[p.id] || [];
  const done = c.done[p.id];
  const placed = built.filter(x => x != null).length;
  const full = placed === c.slots;
  // Slots are buttons: tap a placed letter to take it out; the next letter fills the first gap.
  UI.$('eslots').innerHTML = Array.from({ length: c.slots }, (_, i) => {
    const has = built[i] != null;
    return `<button type="button" class="eslot${done ? ' ok' : full ? ' bad' : ''}" data-slot="${i}"${has && !done ? '' : ' disabled'}${has ? ` aria-label="${esc(t('ph.echoRemove', { letter: tiles[built[i]].toUpperCase() }))}"` : ''}>${has ? up(tiles[built[i]]) : ''}</button>`;
  }).join('');
  document.querySelectorAll('#main [data-tile]').forEach(b => { b.disabled = !!done || built.includes(+b.dataset.tile); });
  UI.$('eundo').disabled = UI.$('eclear').disabled = !!done || !placed;
  UI.$('estat').textContent = done ? t('ph.echoRight', { place: I18N.ordinal(done.place) }) : full ? t('ph.echoNotQuite') : '';
}

Games.add({
  id: 'echo',
  phases: ['echo'],
  tv: {
    css: `
.edots{display:flex;gap:.5vmin;margin-top:.6vmin;min-height:1.6vmin}.edots i{width:1.4vmin;height:1.4vmin;border-radius:50%;border:.25vmin solid var(--line)}.edots i.on{background:var(--gold);border-color:var(--gold)}.edots i.ok{background:#22b573;border-color:#22b573}
.eplace{font-size:2.4vmin;color:#5ee08f}`,
    screen: echoScreen,
  },
  phone: {
    css: `
.ehint{color:var(--gold);font-weight:700;margin:4px 0}
.eslots{display:flex;justify-content:center;gap:6px;flex-wrap:wrap;margin:10px 0}
.eslot{width:42px;height:52px;padding:0;border-radius:10px;border:3px solid var(--line);display:grid;place-items:center;font-size:26px;font-weight:800;background:var(--bg2);color:var(--ink);touch-action:manipulation}
.eslot:disabled{opacity:1}
.eslot.ok{border-color:#5ee08f;color:#5ee08f}
.eslot.bad{border-color:#ff8b8f;animation:shake .4s}
.etiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:6px 0 12px}
.etile{min-height:64px;border-radius:14px;border:3px solid var(--line);background:var(--bg2);color:var(--ink);font-size:28px;font-weight:800;touch-action:manipulation}
.etile:disabled{opacity:.25}
.ehear{width:100%;margin-bottom:10px}
.eact{display:grid;grid-template-columns:1fr 1fr;gap:10px}
body.hc .etile,body.hc .eslot{border-color:#fff}`,
    // While spelling: the letters (drawEcho). After each word: what it was and what it means.
    draw(s, p) {
      if (s.mini.echo && !s.mini.echo.reveal) return drawEcho();
      return s.reveal ? `<h2>${esc(t('ph.wordQuote', { word: s.reveal.word }))}</h2><p>${esc(t('ph.means', { meaning: (s.reveal.meanings && s.reveal.meanings[p.speaks]) || s.reveal.answer }))}</p>` : '';
    },
    click(e, s) {
      const c = s.mini && s.mini.echo;
      if (!c) return;
      const tile = e.target.closest('[data-tile]');
      if (tile) return UI.sock.emit('p:tile', { id: c.id, i: +tile.dataset.tile });
      if (e.target.closest('#ehear')) return UI.sock.emit('p:again');
      const slot = e.target.closest('[data-slot]');
      if (slot) return UI.sock.emit('p:tile', { id: c.id, slot: +slot.dataset.slot });
      if (e.target.closest('#eundo')) return UI.sock.emit('p:tile', { id: c.id, undo: true });
      if (e.target.closest('#eclear')) return UI.sock.emit('p:tile', { id: c.id, clear: true });
    },
  },
});
}
