// Drive the game deterministically and capture a few frames.
module.exports = async (page, { out, args }) => {
  const base = out.replace(/\.png$/, '');
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0; g.fadeDir = -1; });
  const step = (n) => page.evaluate((n) => { window.__G.stepN(n); window.__G.render(); }, n);
  const key = (code, down) => page.evaluate(([code, down]) => { window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code })); }, [code, down]);
  await step(60);
  await page.screenshot({ path: base + '_0.png' });
  await key('KeyD', true); await step(90); await page.screenshot({ path: base + '_1.png' });
  await key('KeyD', false);
  await key('KeyJ', true); await key('KeyJ', false); await step(10); await page.screenshot({ path: base + '_2.png' });
  await step(120);
  const info = await page.evaluate(() => { const g = window.__G, p = g.player; return { x: p.x, y: p.y, state: p.state, hp: p.hp, enemies: g.enemies.length, w: g.level.w, segs: g.level.segments.map((s) => s.kind).join(',') }; });
  console.log(JSON.stringify(info));
};
