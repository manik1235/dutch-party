{
// Duels (the ⚔ space, duel() in lib/game.js): the player whose space it is against another, picked at
// random. Both get the same word (the TV says it) and pick its meaning on their phone; the fastest right
// answer takes coins from the other. The questions are the shared question screen on the two phones.
// The board stays in view: this is the centre panel. The TV's lines are in Dutch, with their meaning.
const t = I18N.t;
// (No meaning when the TV is in Dutch itself.)
const nl = (dutch, meaning) => `<h2 class="dnl" lang="nl">${esc(dutch)}</h2>${I18N.lang === 'nl' ? '' : `<p class="dmean">= ${esc(meaning)}</p>`}`;

function duelScreen(s) {
  const d = s.duel;
  if (!d) return '';
  const a = UI.player(d.a), b = UI.player(d.b);
  if (!a || !b) return '';
  const res = d.result;
  const side = (x, id) => {
    const won = res && res.winner === id, lost = res && res.winner && res.winner !== id;
    const tick = d.asking && x.answered ? '<i class="dtick" aria-hidden="true">✓</i>' : '';
    return `<div class="dfighter${won ? ' won' : ''}${lost ? ' lost' : ''}">${face(x.animal, res ? 60 : 96)}${tick}<b>${esc(x.name)}</b>${res ? `<small>${esc(t(res.right[id] ? 'tv.duelRight' : 'tv.duelWrong'))}</small>` : ''}</div>`;
  };
  const vs = `<div class="dvs">${side(a, d.a)}<span class="dsword" aria-hidden="true">⚔</span>${side(b, d.b)}</div>`;
  if (res) {
    const w = res.winner && UI.player(res.winner), other = w && (w.id === d.a ? b : a);
    return `<h3>${esc(t('tv.duelTitle'))}</h3>${vs}
      ${w ? nl(w.name + ' wint!', t('tv.duelWins', { name: w.name })) : nl('Niemand wint.', t('tv.duelNobody'))}
      <p class="dword"><span lang="${esc(d.learning)}">${esc(d.word)}</span> = <b>${esc(res.answer)}</b></p>
      ${w && res.coins ? `<p class="dcoins">${esc(t('tv.duelTook', { name: w.name, other: other.name, n: res.coins }))}</p>` : ''}`;
  }
  if (d.asking) return `<h3>${esc(t('tv.duelTitle'))}</h3>${vs}<div class="word" lang="${esc(d.learning)}">${esc(d.word)}</div><p>${esc(t('tv.duelPick'))}</p>`;
  return `<h3>${esc(t('tv.duelTitle'))}</h3>${vs}${nl('Duel! ' + a.name + ' tegen ' + b.name + '!', t('tv.duelVs', { a: a.name, b: b.name }))}`;
}

Games.add({
  id: 'duel',
  phases: ['duel'],
  tv: {
    css: `
.dvs{display:flex;align-items:center;justify-content:center;gap:3vmin;margin:.6vmin 0}
.dfighter{position:relative;display:grid;justify-items:center;gap:.4vmin;transition:transform .4s,opacity .4s}
.dfighter b{font-size:2.8vmin}.dfighter small{font-size:2vmin;color:var(--soft)}
.dfighter.won{transform:scale(1.15)}.dfighter.won b{color:var(--gold)}
.dfighter.lost{opacity:.5}
.dtick{position:absolute;top:0;right:0;background:#5ee08f;color:#0b1a3a;border-radius:50%;width:3.6vmin;height:3.6vmin;display:grid;place-items:center;font-style:normal;font-weight:900}
.dsword{font-size:6vmin}
.dnl{margin:.6vmin 0 0}.dmean{color:var(--soft);margin:0}
.dword{font-size:3.4vmin;margin:.8vmin 0}.dcoins{color:var(--gold);font-size:3vmin;font-weight:800;margin:0}
@media (prefers-reduced-motion: reduce){.dfighter{transition:none}}`,
    music: 'board', // a board moment, not a minigame
    screen: duelScreen,
  },
  phone: {
    // The two duellists get the question screen while answering; this is before and after, and what
    // everyone else sees.
    draw(s, p) {
      const d = s.duel;
      if (!d) return '';
      const a = UI.player(d.a), b = UI.player(d.b);
      const mine = p.id === d.a || p.id === d.b;
      const other = p.id === d.a ? b : a;
      const res = d.result;
      if (res) {
        const meaning = res.meanings[p.id] || res.answer;
        const head = !res.winner ? t('ph.duelNobody') : res.winner === p.id ? t('ph.duelWon', { n: res.coins }) : mine ? t('ph.duelLost', { name: other ? other.name : '' }) : t('ph.duelOther', { name: (UI.player(res.winner) || {}).name || '' });
        return `<h2>${esc(head)}</h2><p><span lang="${esc(d.learning)}">${esc(d.word)}</span> = <b>${esc(meaning)}</b></p>`;
      }
      if (mine) return `<div class="dice">⚔</div><h2>${esc(t('ph.duelYou', { name: other ? other.name : '' }))}</h2><p>${esc(t('ph.duelReady'))}</p>`;
      return `<div class="dice">⚔</div><h2>${esc(t('ph.duelWatch', { a: a ? a.name : '', b: b ? b.name : '' }))}</h2>`;
    },
  },
});
}
