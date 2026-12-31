module.exports = async (page, { out }) => {
  await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null;
    const p = g.player, lvl = g.level; g.enemies.length = 0; g.props.length = 0; g.level.signs = null;
    p.x = lvl.start.x - 60; p.y = lvl.start.y; p.facing = 1;
    const kinds = ['hyena', 'drone', 'warden', 'tusker', 'scarab'];
    kinds.forEach((k, i) => { const e = new window.__ENEMY[k](g, p.x + 150 + i * 120, p.y); e.facing = -1; e.update = function () { this.age += 1 / 120; }; if (k === 'drone') e.y = p.y - 110; if (k === 'tusker') e.tele = 0; g.enemies.push(e); });
    g.cam.x = p.x + 330; g.cam.y = p.y - g.camLift; g.updateCam = () => {};
    g.stepN(30); g.render();
  });
  await page.screenshot({ path: out, clip: { x: 120, y: 440, width: 1040, height: 300 } });
};
