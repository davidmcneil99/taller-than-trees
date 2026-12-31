// The dash and its afterimages; a hurt flash; the glint. --what dash|glint
module.exports = async (page, { out, args }) => {
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.stepN(40); });
  const key = (k, down) => page.evaluate(([kk, d]) => { window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: kk, key: kk })); }, [k, down]);
  const step = (n) => page.evaluate((k) => { const g = window.__G; g.stepN(k); g.render(); }, n);
  if ((args.what || 'dash') === 'dash') { await key('KeyD', true); await step(30); await key('KeyK', true); await step(10); }
  else { await key('KeyJ', true); await step(4); await key('KeyJ', false); await step(+args.n || 40); }
  const st = await page.evaluate(() => { const p = window.__G.player; return p.state + ' glint ' + p.rig.glint.toFixed(2); });
  console.log(st);
  await page.screenshot({ path: out });
};
