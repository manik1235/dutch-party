{
// Lingo (minigames/lingo.js): two teams take turns guessing a 5-letter word, like the TV quiz.
// The typist's keys are sent on pointerdown (see drawLingo), so there's no click handler.
const t = I18N.t;

// Rows flip in once (the flip is timed from when the row first appeared, so a redraw doesn't replay it).
const lingoSeen = {};
function lingoScreen(s) {
  const c = s.mini.lingo;
  if (!c || !c.word) return `<div class="xwait"><h2>${esc(t('mini.lingo.title'))}</h2></div>`;
  const up = x => esc(String(x).toUpperCase());
  const teamOf = id => c.teams.find(tm => tm.id === id);
  const rows = [];
  for (let i = 0; i < 6; i++) {
    const row = c.rows[i];
    let cells;
    if (row) {
      const key = s.mini.i + ':' + i;
      if (!lingoSeen[key]) lingoSeen[key] = Date.now();
      const ago = (Date.now() - lingoSeen[key]) / 1000;
      cells = row.tokens.map((x, j) => `<span class="lc ${row.marks[j]}" style="animation-delay:${(j * 0.15 - ago).toFixed(2)}s">${up(x)}</span>`).join('');
      rows.push(`<div class="lrow" style="--team:${teamOf(row.team).colour}">${cells}</div>`);
    } else if (i === c.rows.length && c.turn) {
      const d = c.draft || [];
      cells = Array.from({ length: 5 }, (_, j) => `<span class="lc draft${j === 0 && d[0] === c.word.first ? ' first' : ''}">${d[j] ? up(d[j]) : ''}</span>`).join('');
      rows.push(`<div class="lrow now" style="--team:${teamOf(c.turn).colour}">${cells}</div>`);
    } else {
      rows.push(`<div class="lrow">${Array.from({ length: 5 }, () => '<span class="lc"></span>').join('')}</div>`);
    }
  }
  const scores = c.teams.map(tm => `<div class="lteam${c.turn === tm.id ? ' on' : ''}" style="--team:${tm.colour}"><b>${tm.emblem} ${esc(tm.name)}</b><span>${tm.score}</span><div class="lmem">${tm.members.map(id => { const p = UI.player(id); return p ? `<span class="${c.typer === id ? 'typing' : ''}">${face(p.animal, 34)}</span>` : ''; }).join('')}</div></div>`).join('');
  const clue = c.word.clues[I18N.lang] || c.word.clues.en || '';
  const typer = c.typer && UI.player(c.typer);
  // The answer: as a row of green tiles when the grid is full (or nobody got it), then what it means.
  const answer = c.reveal && !c.reveal.solvedBy ? `<span class="lans">${c.reveal.tokens.map(x => `<span class="lc g">${up(x)}</span>`).join('')}</span>` : '';
  const status = c.reveal ? `<p class="xstat ok lrev" lang="${esc(s.learning)}">${answer || up(c.reveal.word)} = ${esc(clue)}</p>`
    : typer ? `<p class="xstat">${esc(t('tv.lingoTyping', { name: typer.name, team: teamOf(c.turn).name }))}</p>` : '';
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('tv.clue'))} · ${esc(t('tv.word', { i: s.mini.i, n: s.mini.n }))}</small><b>${esc(clue)}</b></div>
      <div class="xinfo"><span>${esc(t('tv.lingoHint'))}</span></div>
      <div class="count${s.mini.left <= 10 ? ' low' : ''}">${c.turn ? s.mini.left : ''}</div>
    </div>
    <div class="lingo"><div class="lgrid">${rows.join('')}</div><div class="lteams">${scores}</div></div>
    <div class="xfoot">${status}</div>`;
}

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
function drawLingo() {
  const c = UI.st.mini.lingo, p = UI.mine();
  const side = c.teams.find(tm => tm.members.includes(p.id));
  const up = x => esc(String(x).toUpperCase());
  const typing = c.typer === p.id && c.turnId;
  const key = (c.turnId || 'idle') + ':' + typing + ':' + c.rows.length + ':' + (c.reveal ? 1 : 0);
  if (UI.fresh(key)) {
    const clue = c.word.clues[p.speaks] || c.word.clues.en || '';
    const kb = typing ? `<div class="kb">${KEYS.map((row, i) => `<div class="kbr">${i === 2 ? '<button class="kk wide" data-key="enter" type="button">⏎</button>' : ''}${row.split('').map(k => `<button class="kk" data-key="${k}" type="button">${k.toUpperCase()}</button>`).join('')}${i === 1 ? '<button class="kk" data-key="ij" type="button">IJ</button>' : ''}${i === 2 ? '<button class="kk wide" data-key="back" type="button">⌫</button>' : ''}</div>`).join('')}</div>` : '';
    const team = c.teams.find(tm => tm.id === c.turn);
    const typer = c.typer && UI.st.players.find(x => x.id === c.typer);
    const say = c.reveal ? '' : typing ? t('ph.lingoYouType') : typer && side && c.turn === side.id ? t('ph.lingoHelp', { name: typer.name }) : team ? t('ph.lingoOther', { team: team.name }) : '';
    UI.$('main').innerHTML = `${side ? `<p class="myteam" style="--team:${side.colour}">${esc(side.emblem + ' ' + side.name)}</p>` : ''}
      <p class="ask">${esc(t('tv.clue'))}: <b>${esc(clue)}</b></p>
      <div class="lg" id="lg"></div><p class="xstat" id="lsay">${esc(say)}</p>${kb}`;
    if (typing) {
      UI.$('main').querySelectorAll('[data-key]').forEach(b => b.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (UI.st.mini.lingo.turnId) UI.sock.emit('p:tile', { id: UI.st.mini.lingo.turnId, key: b.dataset.key });
      }));
      UI.announce(t('ph.lingoYouType'));
    }
  }
  // The board: earlier rows with their colours, then the row being typed.
  const rows = c.rows.map(r => `<div class="lgr">${r.tokens.map((x, j) => `<span class="${r.marks[j]}">${up(x)}</span>`).join('')}</div>`);
  if (c.reveal) rows.push(`<div class="lgr">${c.reveal.tokens.map(x => `<span class="g">${up(x)}</span>`).join('')}</div>`);
  else if (c.turn) rows.push(`<div class="lgr now">${Array.from({ length: 5 }, (_, j) => `<span>${c.draft[j] ? up(c.draft[j]) : ''}</span>`).join('')}</div>`);
  UI.$('lg').innerHTML = rows.join('');
  // The keyboard shows what's known about each letter.
  UI.$('main').querySelectorAll('.kk[data-key]').forEach(b => { const m = c.known[b.dataset.key]; b.className = 'kk' + (b.classList.contains('wide') ? ' wide' : '') + (m ? ' ' + m : ''); });
  const enter = UI.$('main').querySelector('[data-key="enter"]');
  if (enter) enter.disabled = (c.draft || []).length !== 5;
}

Games.add({
  id: 'lingo',
  phases: ['lingo'],
  tv: {
    css: `
.lingo{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;gap:4vmin}
.lgrid{display:grid;gap:1vmin}
.lrow{display:grid;grid-template-columns:repeat(5,8.6vmin);gap:1vmin;padding-left:1vmin;border-left:.8vmin solid transparent}
.lrow[style]{border-left-color:var(--team)}
.lc{height:8.6vmin;display:grid;place-items:center;border-radius:1vmin;border:.35vmin solid var(--line);background:var(--bg2);font-size:5vmin;font-weight:800;color:var(--ink)}
.lc.g{background:#22a55a;border-color:#22a55a;color:#fff;animation:lflip .5s both}
.lc.y{background:#e9b500;border-color:#e9b500;color:#1b1200;border-radius:50%;animation:lflip .5s both}
.lc.x{background:#3a4366;border-color:#3a4366;color:#c7cde6;animation:lflip .5s both}
.lc.draft{border-color:var(--team)}.lc.first{color:var(--soft)}
.lrev{display:flex;align-items:center;justify-content:center;gap:1.4vmin}
.lans{display:inline-flex;gap:.6vmin}.lans .lc{width:6vmin;height:6vmin;font-size:3.6vmin;animation:plankpop .5s both}
@keyframes lflip{0%{transform:rotateX(90deg)}100%{transform:none}}
.lteams{display:grid;gap:2vmin}
.lteam{border:.4vmin solid var(--team);border-radius:2vmin;padding:1.4vmin 2vmin;display:grid;grid-template-columns:1fr auto;align-items:center;gap:.6vmin 2vmin;min-width:28vmin;opacity:.7}
.lteam.on{opacity:1;box-shadow:0 0 0 .5vmin var(--team)}
.lteam b{color:var(--team);font-size:3vmin}.lteam>span{font-size:5vmin;font-weight:800}
.lmem{grid-column:1/-1;display:flex;gap:.6vmin}.lmem .face{width:5vmin;height:5vmin}
.lmem .typing{animation:dance .7s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.lc{animation:none!important}.lmem .typing{animation:none}}`,
    full: true,
    screen: lingoScreen,
  },
  phone: {
    css: `
.lg{display:grid;gap:5px;justify-content:center;margin:8px 0}
.lgr{display:grid;grid-template-columns:repeat(5,44px);gap:5px}
.lgr span{height:44px;display:grid;place-items:center;border-radius:8px;border:2px solid var(--line);background:var(--bg2);font-size:22px;font-weight:800}
.lgr span.g{background:#22a55a;border-color:#22a55a;color:#fff}.lgr span.y{background:#e9b500;border-color:#e9b500;color:#1b1200;border-radius:50%}.lgr span.x{background:#3a4366;border-color:#3a4366;color:#c7cde6}
.lgr.now span{border-color:var(--gold)}
.kb{display:grid;gap:6px;margin-top:10px}
.kbr{display:flex;justify-content:center;gap:4px}
.kk{flex:1 1 0;max-width:36px;height:50px;padding:0;border-radius:8px;border:0;background:#3b4675;color:#fff;font-size:17px;font-weight:800;touch-action:manipulation}
.kk.wide{max-width:56px;flex-grow:1.6}
.kk.g{background:#22a55a}.kk.y{background:#e9b500;color:#1b1200}.kk.x{background:#1c2340;color:#6b7393}
.kk:disabled{opacity:.4}`,
    draw: s => (s.mini.lingo && s.mini.lingo.word ? drawLingo() : ''),
  },
});
}
