// Back-to-back frames of walking, turning and a strike, close up: --frames 16 --every 3 --what walk|turn|strike
module.exports = async (page, { out, args }) => {
  const base = out.replace(/\.png$/, ''), frames = +args.frames || 16, every = +args.every || 3, what = args.what || 'walk';
  const key = (k, down) => page.evaluate(([kk, d]) => { window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: kk, key: kk })); }, [k, down]);
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null; g.enemies.length = 0; g.stepN(40); });
  if (what === 'walk') { await key('KeyD', true); await page.evaluate(() => window.__G.stepN(50)); }
  if (what === 'turn') { await key('KeyD', true); await page.evaluate(() => window.__G.stepN(40)); await key('KeyD', false); await key('KeyA', true); }
  if (what === 'strike') { await key('KeyJ', true); await page.evaluate(() => window.__G.stepN(4)); await key('KeyJ', false); }
  for (let i = 0; i < frames; i++) {
    await page.evaluate((n) => { const g = window.__G; g.stepN(n); g.render(); }, every);
    await page.screenshot({ path: `${base}_${String(i).padStart(2, '0')}.png` });
  }
};
