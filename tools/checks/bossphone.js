// Fights the boss with a restless test player at this window size and records how the view moves each frame.
// --secs 40  --pace even|uneven|slow  --low 1 (stay badly hurt)  --csv file  --burst dir (frames around the worst jolt)
module.exports = async (page, { out, args }) => {
  const secs = +args.secs || 40, pace = args.pace || 'even', low = !!args.low;
  await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0;
    let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    window.__bb = { t: 0, atkT: 0, turnT: 0, jumpT: 1, dashT: 2, dir: 1, rnd };
    window.__bossFrame = (n, low) => {
      const g = window.__G, b = window.__bb, rnd = b.rnd;
      for (let i = 0; i < n; i++) {
        const p = g.player, inp = g.input, boss = g.boss;
        if (g.state !== 'play') { g.state = 'play'; }
        p.hp = low ? Math.max(1, p.maxHp * 0.16) : p.maxHp; if (p.dead) { p.dead = false; }
        if (boss && !boss.dead && boss.hp < boss.maxHp * 0.3) boss.hp = boss.maxHp * 0.3;
        inp.down.clear(); b.t += 1 / 120;
        b.atkT -= 1 / 120; b.turnT -= 1 / 120; b.jumpT -= 1 / 120; b.dashT -= 1 / 120;
        const tx = boss && !boss.dead ? boss.x : p.x + 200 * b.dir, d = tx - p.x, ad = Math.abs(d);
        if (b.turnT <= 0) { b.dir = rnd() < 0.3 ? -Math.sign(d || 1) : Math.sign(d || 1); b.turnT = 0.25 + rnd() * 0.9; }
        if (ad > 150 || b.dir !== Math.sign(d || 1)) inp.down.add(b.dir > 0 ? 'right' : 'left'); else if (p.facing !== Math.sign(d || 1)) inp.down.add(d > 0 ? 'right' : 'left');
        if (ad < 190 && b.atkT <= 0) { inp.inject('attack'); inp.attackHeld = false; b.atkT = rnd() < 0.3 ? 0.4 + rnd() * 0.2 : 0.12 + rnd() * 0.1; }
        if (b.jumpT <= 0) { inp.edges.jump = true; b.jumpT = rnd() < 0.4 ? 0.22 : 0.7 + rnd() * 1.6; }
        if (b.dashT <= 0) { inp.inject('dash', rnd() < 0.5 ? 1 : -1); b.dashT = 0.8 + rnd() * 1.8; }
        g.step(1 / 120); inp.consume();
      }
      g.render();
      const p = g.player, boss = g.boss, c3 = g.s3d.camera.position;
      return [+(window.__bb.t).toFixed(3), n, +g.cam.x.toFixed(2), +g.cam.y.toFixed(2), +g.fx.shakeX.toFixed(2), +g.fx.shakeY.toFixed(2), +g.fx.trauma.toFixed(3), +p.x.toFixed(1), +p.y.toFixed(1), boss ? +boss.x.toFixed(1) : 0, +(g.hitstop || 0).toFixed(3), +c3.x.toFixed(2), +c3.y.toFixed(2), g.quality, boss ? boss.state : '-', p.state];
    };
  });
  // wake the boss: walk up to it
  await page.evaluate(() => { const g = window.__G, p = g.player; const b = g.enemies.find((e) => e.isBoss); if (b) { p.x = b.x - 300; g.cam.x = p.x; } g.stepN(240); });
  let seed = 777; const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  const rows = [];
  const frames = pace === 'even' ? secs * 60 : secs * 45;
  for (let f = 0; f < frames; f++) {
    const n = pace === 'even' ? 2 : pace === 'slow' ? 4 : [1, 2, 2, 3, 3, 4][Math.floor(rnd() * 6)];
    rows.push(await page.evaluate(([n, low]) => window.__bossFrame(n, low), [n, low]));
    if (args.fdir && f >= (+args.from || 0) && f < (+args.from || 0) + (+args.count || 0)) await page.screenshot({ path: `${args.fdir}/f${String(f - (+args.from || 0)).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92 });
  }
  // ---- how the view moved
  const vx = rows.map((r) => r[2] + r[4]), vy = rows.map((r) => r[3] + r[5]);
  const stat = (v, ns) => {
    const d = []; for (let i = 1; i < v.length; i++) d.push(v[i] - v[i - 1]);
    const abs = d.map(Math.abs).sort((a, b) => a - b), q = (k) => +abs[Math.min(abs.length - 1, Math.floor(abs.length * k))].toFixed(2);
    let rev = 0, bigRev = 0, worst = 0, worstAt = 0;
    for (let i = 1; i < d.length; i++) { const m = Math.min(Math.abs(d[i]), Math.abs(d[i - 1])); if (d[i] * d[i - 1] < 0 && m > 1.2) { rev++; if (m > 4) bigRev++; if (m > worst) { worst = m; worstAt = i; } } }
    return { range: +(Math.max(...v) - Math.min(...v)).toFixed(1), median: q(0.5), p95: q(0.95), max: q(1), reversals: rev, bigReversals: bigRev, worst: +worst.toFixed(2), worstAt };
  };
  const sh = rows.map((r) => Math.hypot(r[4], r[5]));
  const o = { frames: rows.length, pace, low, x: stat(vx), y: stat(vy), camOnlyX: stat(rows.map((r) => r[2])), camOnlyY: stat(rows.map((r) => r[3])), shake: { max: +Math.max(...sh).toFixed(2), over2: +(sh.filter((s) => s > 2).length / sh.length).toFixed(3), over1: +(sh.filter((s) => s > 1).length / sh.length).toFixed(3) }, quality: rows[rows.length - 1][13], cam3dMatches: rows.every((r) => Math.abs(r[11] - (r[2] + r[4])) < 0.6) };
  console.log('BOSSPHONE ' + JSON.stringify(o));
  if (args.csv) require('fs').writeFileSync(args.csv, 't,n,cx,cy,sx,sy,trauma,px,py,bx,hitstop,c3x,c3y,q,boss,hero\n' + rows.map((r) => r.join(',')).join('\n'));
  await page.screenshot({ path: out });
};
