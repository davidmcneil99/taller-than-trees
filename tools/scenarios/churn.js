// Does the chunk cache keep repainting while nothing moves? Real-time loop, counts chunk paints per second.
module.exports = async (page, { args }) => {
  await page.evaluate(() => {
    const g = window.__G; g.state = 'play'; g.menus.close(); g.fade = 0; g.enemies.length = 0;
    const art = g.art, orig = art.render.bind(art); window.__paints = 0;
    art.render = (c, r, layer) => { window.__paints++; return orig(c, r, layer); };
    const ll = g.loadLevel.bind(g); // keep counting if the level is rebuilt
  });
  const out = [];
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(1000);
    out.push(await page.evaluate(() => { const g = window.__G; const v = { paints: window.__paints, cache: g.art.cache.size, quality: g.quality, scale: +g.art.scale.toFixed(2) }; window.__paints = 0; return v; }));
  }
  console.log(out.map((o) => JSON.stringify(o)).join('\n'));
};
