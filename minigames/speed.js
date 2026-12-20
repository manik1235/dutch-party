'use strict';
// Snel, snel! 30 seconds of questions, each player at their own level. Every right answer is a point.

module.exports = {
  id: 'speed',
  msg: 'msg.miniSpeed',
  roles: { prompt: 'setting', answers: 'setting', shared: false },
  music: 'mini',

  async run(g) {
    const { r, alive } = g;
    const end = g.clock() + 30000 / g.SPEED;
    r.phase = 'speed'; r.mini.left = 30; r.msg = g.M('msg.speedGo');
    g.push();
    const tick = setInterval(() => {
      if (r.paused) return;
      r.mini.left = Math.max(0, Math.ceil((end - g.clock()) / 1000));
      if (r.mini.left <= 5 && r.mini.left > 0) g.tv({ s: 'tick' });
      g.push();
    }, 1000);
    await Promise.all(g.players().map(async p => {
      while (alive() && r.players.includes(p) && g.clock() < end - 300) {
        const q = g.makeQuestion(p, { ctx: 'speed' });
        const left = (end - g.clock()) / 1000;
        if (left < q.time) { q.time = Math.max(1, left); q.capped = true; }
        const res = await g.ask(p, q);
        if (res.correct) { r.mini.scores[p.id] = (r.mini.scores[p.id] || 0) + 1; g.push(); }
        await g.sleep(p.sock ? 450 : 1000);
      }
    }));
    clearInterval(tick);
    if (!alive()) return null;
    g.tv({ s: 'whistle' });
    return { scores: r.mini.scores };
  },
};
