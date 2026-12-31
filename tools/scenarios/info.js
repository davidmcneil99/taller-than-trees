// Renderer statistics at a few places in the level, and the cost of a frame here (software GL, so only relative).
module.exports = async (page, { out, args }) => {
  const res = await page.evaluate(async () => {
    const g = window.__G, r = g.s3d.renderer, o = [];
    g.manual = true; g.state = 'play'; g.menus.close();
    const W = g.level.w * 32;
    for (const f of [0.03, 0.25, 0.5, 0.75, 0.95]) {
      const p = g.player; p.x = W * f; let ty = 0; const tx = Math.floor(p.x / 32); while (ty < g.level.h && g.level.get(tx, ty) !== 1) ty++; p.y = ty * 32; p.vy = 0;
      g.cam.x = p.x; g.cam.y = p.y - g.camLift; g.stepN(20); g.render();
      const t0 = performance.now(); for (let i = 0; i < 5; i++) g.render(); const ms = (performance.now() - t0) / 5;
      o.push({ at: f, calls: r.info.render.calls, tris: r.info.render.triangles, geos: r.info.memory.geometries, tex: r.info.memory.textures, ms: +ms.toFixed(1), enemies: g.enemies.length, lamps: g.s3d.lampList.length });
    }
    return o;
  });
  for (const r of res) console.log(JSON.stringify(r));
  await page.screenshot({ path: out });
};
