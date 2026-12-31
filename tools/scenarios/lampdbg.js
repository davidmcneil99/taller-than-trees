module.exports = async (page, { out }) => {
  const r = await page.evaluate(() => { const g = window.__G, s = g.s3d; g.manual = true; g.stepN(5); g.render();
    const orig = s.aim.bind(s);
    s.aim = (a, b, c) => { orig(a, b, c); for (const p of s.lamps) p.intensity *= 40; };
    g.render();
    return { progs: s.renderer.info.programs.length, I: s.lamps[0].intensity, hasFn: typeof s.lamps[0].isPointLight, parent: !!s.lamps[0].parent, layers: s.lamps[0].layers.mask }; });
  console.log(JSON.stringify(r));
  await page.screenshot({ path: out });
};
