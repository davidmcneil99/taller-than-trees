module.exports = async (page, { out }) => {
  const r = await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0; g.hud.toast = null;
    const p = g.player, b = g.boss; const log = [];
    if (!b) return ['no boss'];
    p.x = b.x - 500; let last = '';
    for (let i = 0; i < 120 * 14; i++) {
      p.hp = p.maxHp;
      g.stepN(1);
      if (b.state !== last) { log.push(`${(i / 120).toFixed(2)} ${b.state} bx=${b.x | 0} by=${b.y | 0} dx=${(b.x - p.x) | 0} vx=${b.vx | 0} gr=${b.grounded} hp=${b.hp}`); last = b.state; }
    }
    return log;
  });
  console.log(r.join('\n'));
  await page.evaluate(() => window.__G.render());
  await page.screenshot({ path: out });
};
