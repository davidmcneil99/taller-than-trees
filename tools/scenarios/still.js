// One still frame after settling: --tx tileX to teleport the player near a tile column, --steps n
module.exports = async (page, { out, args }) => {
  await page.evaluate(([tx, steps, clear]) => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0; g.hud.toast = null;
    const p = g.player, lvl = g.level;
    if (clear) g.enemies.length = 0;
    if (tx) { p.x = tx * 32 + 16; let ty = 0; while (ty < lvl.h && lvl.get(tx, ty) === 0) ty++; p.y = ty * 32; g.cam.x = p.x; g.cam.y = p.y - g.camLift; }
    g.stepN(steps || 30); g.render();
  }, [+args.tx || 0, +args.steps || 30, !!args.clear]);
  await page.screenshot({ path: out });
};
