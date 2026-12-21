{
// Listening game (minigames/listen.js): the TV says a word; everyone picks its meaning on their phone.
// The questions themselves are the shared question screen on the phones; this is what's around them.
const t = I18N.t;
const SPEAKER = size => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#ffd23f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>`;

Games.add({
  id: 'listen',
  phases: ['listen'],
  tv: {
    // In the board's centre panel. The speaker (#again) says the word again (handled by tv.js).
    screen(s) {
      const head = `<h3>${esc(t('tv.word', { i: s.mini.i, n: s.mini.n }))}</h3>`;
      if (s.reveal) {
        const r = s.reveal;
        const meaning = (r.meanings && r.meanings[I18N.lang]) || r.answer;
        return `${head}<div class="word">${esc(r.word)}</div><h2>= ${esc(meaning)}</h2><p>${esc(r.fastest ? t('tv.fastest', { name: r.fastest }) : t('tv.nobody'))}</p>`;
      }
      return `${head}<button class="again" id="again" type="button" aria-label="${esc(t('tv.sayAgain'))}" title="${esc(t('tv.sayAgain'))}">${SPEAKER(120)}</button><h2>${esc(t('tv.listening'))}</h2><div class="row">${s.players.map(x => `<div class="who${x.answered ? ' ok' : ''}">${face(x.animal, 64)}${esc(x.name)}</div>`).join('')}</div>`;
    },
  },
  phone: {
    // Between questions: the word, and its meaning in this player's own language when the word has it.
    draw(s, p) {
      return s.reveal ? `<h2>${esc(t('ph.wordQuote', { word: s.reveal.word }))}</h2><p>${esc(t('ph.means', { meaning: (s.reveal.meanings && s.reveal.meanings[p.speaks]) || s.reveal.answer }))}</p>` : `<h2>${esc(t('ph.listenTv'))}</h2>`;
    },
  },
});
}
