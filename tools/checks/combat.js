// Launch height in the open, and a turned-back shot flying home at a drifting drone.
module.exports = async (page) => {
  const r = await page.evaluate(() => {
    const g = window.__G; g.manual = true; if (g.state === 'title') g.begin(); g.stepN(30); g.hud.toast = null;
    const p = g.player, inp = g.input, E = window.__ENEMY, o = {};
    const clear = () => { g.enemies.forEach((e) => { e.dead = true; }); g.stepN(3); g.projectiles.length = 0; };
    // find open sky: a column on the first street with nothing solid for 12 tiles above the ground
    const L = g.level; let tx = Math.floor(p.x / 32) + 3;
    for (; tx < L.w - 4; tx++) { const gy = Math.floor(p.y / 32); let free = true; for (let k = 1; k <= 12; k++) if (L.get(tx, gy - k) !== 0) { free = false; break; } if (free && L.get(tx, gy) !== 0) break; }
    clear(); p.x = tx * 32 - 60; g.stepN(20);
    const hy = new E.hyena(g, tx * 32 + 16, p.y); g.enemies.push(hy); hy.cool = 99;
    const y0 = hy.y; let top = y0, t = 0, air = 0;
    hy.react({ tag: 'launch', kx: 40, ky: -780, dmg: 0 }, 1);
    while (t < 200) { g.stepN(2); t++; top = Math.min(top, hy.y); if (hy.state === 'launched') air = t; else break; }
    o.launch = { rise: Math.round(y0 - top), airFrames: air, tiles: +((y0 - top) / 32).toFixed(1) };
    // with two blows in the air
    const hy2 = new E.hyena(g, tx * 32 + 16, p.y); g.enemies.push(hy2); hy2.cool = 99; hy.dead = true;
    let top2 = hy2.y, air2 = 0; t = 0; hy2.react({ tag: 'launch', kx: 40, ky: -780, dmg: 0 }, 1);
    while (t < 300) { g.stepN(2); t++; top2 = Math.min(top2, hy2.y); if (t === 26 || t === 52) hy2.react({ tag: 'light', kx: 60, ky: -20, dmg: 0 }, 1); if (hy2.state === 'launched') air2 = t; else break; }
    o.juggle = { rise: Math.round(y0 - top2), airFrames: air2, n: hy2.juggle };
    // ---- the shot: a drone 300 px off, drifting; the shot is turned back by hand at the giraffe
    clear(); g.stepN(10);
    const dr = new E.drone(g, p.x + 300, p.y); g.enemies.push(dr);
    const res = [];
    for (const [tag, useSrc] of [['aimed', true], ['straight', false]]) {
      dr.hp = dr.maxHp; dr.dead = false; if (!g.enemies.includes(dr)) g.enemies.push(dr);
      const pr = g.spawnProjectile(dr.x - 20, dr.cy, -430, 120, 9, { src: dr });
      for (let i = 0; i < 18; i++) g.stepN(2);
      if (!useSrc) pr.src = null;
      g.turnBack(pr, useSrc ? 1.4 : 0.9);
      const a0 = Math.atan2(pr.vy, pr.vx) * 180 / Math.PI; let hit = false, n = 0;
      while (n < 120 && !pr.dead) { g.stepN(2); n++; if (dr.hp < dr.maxHp || dr.dead) { hit = true; break; } }
      res.push([tag, Math.round(a0), hit, n, Math.round(dr.hp)]);
    }
    o.rebound = res;
    return o;
  });
  console.log(JSON.stringify(r));
};
