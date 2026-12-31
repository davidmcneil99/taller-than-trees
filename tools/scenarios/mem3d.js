// Walk through districts and watch what the renderer holds: geometries, textures, programs.
module.exports = async (page, { out, args }) => {
  const res = await page.evaluate(async (n) => {
    const g = window.__G, r = g.s3d.renderer, o = [];
    g.manual = true; g.state = 'play'; g.menus.close();
    const snap = (tag) => o.push({ tag, biome: g.level.biome, geos: r.info.memory.geometries, tex: r.info.memory.textures, progs: r.info.programs.length, kids: g.s3d.actors.children.length + g.s3d.world.children.length + g.s3d.scene.children.length, js: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1 });
    g.stepN(30); g.render(); snap('start');
    for (let i = 0; i < n; i++) {
      // show every machine once so their models exist, then move on to the next district
      for (const f of [0.2, 0.5, 0.8]) { g.cam.x = g.level.w * 32 * f; g.player.x = g.cam.x; g.stepN(3); g.render(); }
      g.run.depth++; g.loadLevel(); g.stepN(20); g.render(); snap('district ' + (i + 1));
    }
    return o;
  }, +args.n || 8);
  for (const r of res) console.log(JSON.stringify(r));
  await page.screenshot({ path: out });
};
