{
// Vervoeg! (minigames/conj.js): one verb at a time; each player conjugates it for their own person, and
// gets the reason right away. The TV shows the table: who has which person while answering, then every
// form with its rule, and how the stem is spelled.
const t = I18N.t;
const msg = m => esc(I18N.msg(m));
// The verb's meaning, unless the screen is in Dutch (then it would just repeat the verb).
const meaning = (verb, lang) => (lang === 'nl' ? '' : verb.en);

function conjScreen(s) {
  const c = s.mini.conj;
  if (!c || !c.verb) return `<div class="xwait"><h2>${esc(t('mini.conj.title'))}</h2></div>`;
  const mean = meaning(c.verb, I18N.lang);
  const rows = c.rows.map(row => {
    const faces = row.who.map(id => {
      const p = UI.player(id), a = c.answers[id];
      if (!p) return '';
      const mark = !a ? '' : !c.reveal ? '<i class="cmk">✓</i>' : `<i class="cmk ${a.right ? 'ok' : 'bad'}">${a.right ? '✓' : '✗'}</i>`;
      const done = c.reveal && c.ready && c.ready[id] ? ' rdy' : '';
      return `<span class="cface${done}">${face(p.animal, 40)}${mark}</span>`;
    }).join('');
    const form = c.reveal ? `<b lang="nl">${esc(row.form)}</b>` : '<b class="blank">___</b>';
    return `<div class="crow${c.reveal ? ' shown' : ''}"><span class="cpron" lang="nl">${esc(row.pron)}</span>${form}<span class="cwho">${faces}</span><span class="crule">${c.reveal ? esc(t(row.col)) : ''}</span></div>`;
  }).join('');
  const stem = c.reveal && c.stemWhy.length ? `<div class="cstem">${c.stemWhy.map(m => `<p>${msg(m)}</p>`).join('')}</div>` : '';
  // While everyone reads: how many have tapped Ready.
  const present = s.players.filter(x => x.on && c.q[x.id]).length;
  const readyN = Object.keys(c.ready || {}).length;
  const wait = c.reveal ? `<p class="xstat">${esc(t('tv.conjReady', { n: readyN, total: present }))}</p>` : '';
  return `<div class="xhead">
      <div class="xclue"><small>${esc(t('mini.conj.title'))} · ${s.mini.i} / ${s.mini.n}</small><b lang="nl">${esc(c.verb.inf)}${mean ? ` <small class="cmean">= ${esc(mean)}</small>` : ''}</b></div>
      <div class="xinfo"></div>
      <div class="count${s.mini.left <= 5 ? ' low' : ''}">${c.reveal ? '' : s.mini.left}</div>
    </div>
    <div class="ctable">${rows}${stem}</div>
    <div class="xfoot">${wait}</div>`;
}

// The phone: my person and the options; then right or wrong, and why.
function drawConj(s, p) {
  const c = s.mini.conj;
  const q = c.q[p.id], a = c.answers[p.id];
  const ready = !!(c.ready && c.ready[p.id]);
  if (!UI.fresh([c.id, a ? 1 : 0, c.reveal ? 1 : 0, ready ? 1 : 0].join(':'))) return;
  // Once the table is up: a Ready button, so everyone can read it at their own pace.
  const readyBtn = c.reveal ? (ready ? `<p class="hint">${esc(t('ph.conjWaitReady'))}</p>` : `<button class="btn" id="cready" type="button">${esc(t('ph.ready'))}</button>`) : '';
  let html;
  if (a) {
    const row = c.rows[q.row];
    html = `<h2 class="${a.right ? 'cok' : 'cbad'}">${esc(a.right ? t('ph.conjRight') : t('ph.conjWrong', { form: a.form }))}</h2>
      <p class="cform" lang="nl">${esc(row.pron)} <b>${esc(a.form)}</b></p>
      <div class="cwhy">${a.why.map(m => `<p>${msg(m)}</p>`).join('')}</div>
      ${c.reveal ? readyBtn : `<p class="hint">${esc(t('ph.conjWait'))}</p>`}`;
  } else if (q && !c.reveal) {
    const pron = c.rows[q.row].pron;
    // Beginners also see what the person and the verb mean.
    const help = p.level <= 2 && p.speaks !== 'nl';
    html = `<p class="ask">${esc(t('ph.conjAsk'))}</p>
      <div class="cq" lang="nl"><b>${esc(pron)}</b> ___ <span>(${esc(c.verb.inf)})</span></div>
      ${help ? `<p class="hint">${esc(t('conj.pron.' + pron))} · ${esc(c.verb.inf)} = ${esc(c.verb.en)}</p>` : ''}
      <div class="opts${q.options.length <= 4 ? ' two' : ''}">${q.options.map((o, i) => `<button class="opt" data-copt="${i}" lang="nl">${esc(o)}</button>`).join('')}</div>`;
  } else html = `<h2>${esc(t(c.reveal ? 'ph.conjWatch' : 'ph.conjWait'))}</h2>${readyBtn}`;
  UI.$('main').innerHTML = html;
  if (a) UI.announce((a.right ? t('ph.conjRight') : t('ph.conjWrong', { form: a.form })) + ' ' + a.why.map(m => I18N.msg(m)).join(' '));
}

Games.add({
  id: 'conj',
  phases: ['conj'],
  tv: {
    css: `
.ctable{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:.6vmin;padding:0 4vmin}
.crow{display:grid;grid-template-columns:16vmin 26vmin 1fr 34vmin;align-items:center;gap:2vmin;padding:.3vmin 2vmin;border-radius:1.6vmin;background:rgba(0,0,0,.22);border:.3vmin solid var(--line)}
.cpron{font-size:4vmin;font-weight:800;color:var(--soft)}
.crow b{font-size:4.6vmin;color:var(--gold)}.crow b.blank{color:var(--line)}
.crow.shown b{animation:cpop .4s ease-out}
@keyframes cpop{from{transform:scale(.6);opacity:0}}
.cwho{display:flex;gap:1vmin}
.cface{position:relative;display:inline-block}
.cmk{position:absolute;right:-.6vmin;bottom:-.4vmin;width:2.8vmin;height:2.8vmin;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:900;font-size:1.8vmin;background:var(--soft);color:#0b1a3a}
.cmk.ok{background:#5ee08f}.cmk.bad{background:#ff8b8f}
.cface.rdy{opacity:.45} /* read the table and tapped Ready */
.crule{font-size:2.8vmin;color:var(--soft);font-weight:700}
.cstem{margin-top:1vmin;padding:1.2vmin 2vmin;border-radius:1.6vmin;background:rgba(255,210,63,.1);border:.3vmin solid var(--gold)}
.cstem p{margin:.2vmin 0;font-size:2.8vmin}
.cmean{font-size:.6em;color:var(--soft);font-weight:700}
@media (prefers-reduced-motion:reduce){.crow.shown b{animation:none}}`,
    full: true,
    screen: conjScreen,
  },
  phone: {
    css: `
.cq{font-size:34px;font-weight:800;margin:6px 0 10px}.cq span{color:var(--soft);font-size:22px}
.cok{color:#5ee08f}.cbad{color:#ff8b8f}
.cform{font-size:28px;margin:4px 0}.cform b{color:var(--gold)}
.cwhy{text-align:left;background:var(--bg2);border:2px solid var(--line);border-radius:14px;padding:10px 14px;margin:8px 0;display:grid;gap:6px}
.cwhy p{margin:0;font-size:17px;line-height:1.35}`,
    draw: (s, p) => (s.mini.conj && s.mini.conj.verb ? drawConj(s, p) : ''),
    click(e, s) {
      const c = s.mini.conj;
      if (e.target.closest('#cready') && c && c.id) { e.target.closest('#cready').disabled = true; UI.sock.emit('p:tile', { id: c.id, ready: true }); return; }
      const b = e.target.closest('[data-copt]');
      if (!b || !c || !c.id) return;
      document.querySelectorAll('[data-copt]').forEach(x => { x.disabled = true; });
      UI.sock.emit('p:tile', { id: c.id, i: +b.dataset.copt });
    },
  },
});
}
