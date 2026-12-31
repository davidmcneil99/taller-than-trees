// The exit gate: stand a little short of it and look.
module.exports = async (page, { out }) => {
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0; g.hud.toast = null; const p = g.player, ex = g.level.exit; p.x = ex.x - 150; p.y = ex.y; g.enemies.length = 0; g.cam.x = ex.x - 60; g.cam.y = p.y - g.camLift; g.stepN(40); g.render(); });
  await page.screenshot({ path: out });
};
