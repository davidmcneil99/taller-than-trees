module.exports = async (page, { out }) => {
  const r = await page.evaluate(() => { const g = window.__G; g.manual = true; const o = []; for (let i = 0; i < 3; i++) { g.run.depth = i; const t0 = performance.now(); g.loadLevel(); const t1 = performance.now(); g.render(); const t2 = performance.now(); o.push({ biome: g.level.biome, build: Math.round(t1 - t0), firstFrame: Math.round(t2 - t1), w: g.level.w }); } return o; });
  console.log(JSON.stringify(r));
  await page.screenshot({ path: out });
};
