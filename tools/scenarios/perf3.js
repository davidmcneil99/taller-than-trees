// Cost of drawing the enemies with and without their rim light (relative numbers; software raster).
module.exports = async (page) => {
  const r = await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0;
    const p = g.player; g.enemies.length = 0;
    const kinds = ['hyena', 'hyena', 'warden', 'tusker', 'scarab', 'drone'];
    kinds.forEach((k, i) => { const e = new window.__ENEMY[k](g, p.x + 120 + i * 90, p.y); if (k === 'drone') e.y = p.y - 110; e.update = function () { this.age += 1 / 120; }; g.enemies.push(e); });
    for (let i = 0; i < 20; i++) { g.stepN(2); g.render(); }
    const ctx = g.ctx, L = g.L, k = L.scale * L.dpr, vx = g.cam.x - L.viewW / 2, vy = g.cam.y - L.viewH / 2;
    const flush = () => ctx.getImageData(0, 0, 1, 1);
    const run = (rimOn) => {
      const N = 30; flush(); const a = performance.now();
      for (let i = 0; i < N; i++) {
        ctx.save(); ctx.setTransform(k, 0, 0, k, -Math.round(vx * k), -Math.round(vy * k));
        for (const en of g.enemies) en.draw(ctx);
        ctx.shadowColor = 'transparent'; ctx.restore(); flush();
      }
      return +((performance.now() - a) / N).toFixed(2);
    };
    return { canvas: g.canvas.width + 'x' + g.canvas.height, withRim: run(true), noRim: run(false), withRim2: run(true), noRim2: run(false) };
  });
  console.log(JSON.stringify(r));
};
