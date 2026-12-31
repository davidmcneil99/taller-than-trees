// Look-dev: the hero close up in a few poses. Usage: --script tools/scenarios/hero.js --pose idle|walk|strike|sweep|turn|left --n frames
module.exports = async (page, { out, args }) => {
  const pose = args.pose || 'idle';
  await page.evaluate(() => { const g = window.__G; g.manual = true; });
  const step = (n) => page.evaluate((k) => { const g = window.__G; g.stepN(k); g.render(); }, n);
  const key = (k, down) => page.evaluate(([kk, d]) => { window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: kk, key: kk })); }, [k, down]);
  const tap = async () => { await key('KeyJ', true); await step(4); await key('KeyJ', false); };
  await step(60);
  if (pose === 'walk') { await key('KeyD', true); await step(+args.n || 70); }
  if (pose === 'strike') { await tap(); await step(+args.n || 22); }
  if (pose === 'sweep') { await tap(); await step(60); await tap(); await step(+args.n || 30); }
  if (pose === 'turn') { await key('KeyA', true); await step(+args.n || 6); }
  if (pose === 'left') { await key('KeyA', true); await step(40); await key('KeyA', false); await step(30); }
  await page.evaluate(() => { window.__G.render(); });
  await page.screenshot({ path: out });
};
