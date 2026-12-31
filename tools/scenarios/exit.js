module.exports = async (page, { out }) => {
  const r = await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0;
    const p = g.player, ex = g.level.exit; const log = [];
    p.x = ex.x - 200; p.y = ex.y; g.enemies.length = 0;
    g.input.down.add('right');
    for (let i = 0; i < 120 * 4; i++) { if (Math.abs(p.x - ex.x) < 20) g.input.down.clear(); g.stepN(1); if (i % 30 === 0) log.push(`${(i/120).toFixed(2)} x-ex=${(p.x - ex.x) | 0} y-ey=${(p.y - ex.y) | 0} gr=${p.grounded} st=${g.state} exitT=${g.exitT.toFixed(2)} depth=${g.run.depth} fade=${g.fade.toFixed(2)}`); }
    return log;
  });
  console.log(r.join('\n'));
};
