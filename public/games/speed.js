{
// Speed round (minigames/speed.js): as many right answers as you can before the time runs out.
// The questions are the shared question screen on the phones; the TV shows everyone's score as bars.
const t = I18N.t;

Games.add({
  id: 'speed',
  phases: ['speed'],
  tv: {
    css: `
.bars{width:80%;display:grid;gap:1vmin}
.bar{display:grid;grid-template-columns:5vmin minmax(0,1fr) 5vmin;align-items:center;gap:1.4vmin;font-size:2.6vmin}
.bar span{height:3vmin;border-radius:1.5vmin;background:var(--line);overflow:hidden}
.bar span i{display:block;height:100%;transition:width .3s}`,
    screen(s) {
      const max = Math.max(5, ...Object.values(s.mini.scores));
      return `<h3>${esc(t('mini.speed.title'))}</h3><div class="word">${s.mini.left}</div><div class="bars">${s.players.map(x => `<div class="bar">${face(x.animal, 40)}<span><i style="width:${(s.mini.scores[x.id] || 0) / max * 100}%;background:${ANIMALS[x.animal].color}"></i></span><b>${s.mini.scores[x.id] || 0}</b></div>`).join('')}</div>`;
    },
  },
  phone: {
    draw(s, p) {
      return `<h2>${esc(t('ph.left', { n: s.mini.left }))}</h2><p>${esc(t('ph.score', { n: s.mini.scores[p.id] || 0 }))}</p>`;
    },
  },
});
}
