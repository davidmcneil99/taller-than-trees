// The hero backed against each arena wall with the boss close: is everything still on screen?
module.exports = async (page, { out }) => {
  const base = out.replace(/\.png$/, '');
  for (const side of ['left', 'right']) {
    const info = await page.evaluate((side) => {
      const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null;
      const p = g.player, b = g.boss, W = g.level.pxW;
      p.takeHit = () => false;
      p.x = side === 'left' ? 150 : W - 150; p.facing = side === 'left' ? -1 : 1;
      b.x = side === 'left' ? 330 : W - 330; b.set('stalk'); b.cool = 9;
      g.input.down.clear(); g.input.down.add(side);
      g.stepN(240); g.input.down.clear(); g.stepN(30); g.render();
      const L = g.L, vx = g.cam.x - L.viewW / 2;
      return { side, px: Math.round(p.x), screenX: Math.round((p.x - vx) * L.scale), viewW: Math.round(L.viewW), camX: Math.round(g.cam.x), bossDx: Math.round(b.x - p.x) };
    }, side);
    console.log(JSON.stringify(info));
    await page.screenshot({ path: `${base}_${side}.png` });
  }
};
