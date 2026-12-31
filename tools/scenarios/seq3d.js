// Back-to-back frames of a fight, for checking motion: --frames 12 --every 4 (simulation steps of 1/120 s between frames) --lead 20
module.exports = async (page, { out, args }) => {
  const base = out.replace(/\.png$/, ''), frames = +args.frames || 12, every = +args.every || 4;
  await page.evaluate((lead) => {
    const g = window.__G, p = g.player; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null;
    g.stepN(40);
    const en = g.enemies.filter((e) => !e.flying && e.x > p.x).sort((a, b) => a.x - b.x)[0];
    if (en) { p.x = en.x - 110; p.y = en.y; g.cam.x = p.x + 60; g.cam.y = p.y - g.camLift; en.facing = -1; }
    p.takeHit = () => false;
    g.stepN(30);
    g.input.inject('attack'); g.input.attackHeld = false; g.stepN(18); g.input.inject('attack'); g.input.attackHeld = false; g.stepN(lead);
  }, +args.lead || 6);
  for (let i = 0; i < frames; i++) {
    await page.evaluate((n) => { const g = window.__G; g.stepN(n); g.render(); }, every);
    await page.screenshot({ path: `${base}_${String(i).padStart(2, '0')}.png` });
  }
};
