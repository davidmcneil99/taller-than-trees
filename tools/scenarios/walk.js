module.exports = async (page, { out, args }) => {
  const r = await page.evaluate(([tx]) => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0; g.hud.toast = null; g.enemies.length = 0;
    const p = g.player, lvl = g.level; const log = [];
    p.x = tx * 32 + 16; let ty = 0; while (ty < lvl.h && lvl.get(tx, ty) === 0) ty++; p.y = ty * 32;
    g.input.down.add('right');
    for (let i = 0; i < 120 * 6; i++) { if (i > 250 && p.grounded) { g.input.down.add('up'); g.input.edges.jump = true; } g.stepN(1); if (i % 40 === 0) log.push(`${(i/120).toFixed(2)} x=${p.x.toFixed(1)} y=${p.y.toFixed(1)} vx=${p.vx | 0} vy=${p.vy | 0} gr=${p.grounded} st=${p.state} wall=${p.hitWall} wet=${p.inWater}`); }
    return log;
  }, [+args.tx]);
  console.log(r.join('\n'));
};
