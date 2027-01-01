// The pause menu with every setting (a fast screen, and a browser that can go full screen), the question asked before
// abandoning, and the title as an iPhone shows it.
module.exports = async (page, { out, args }) => {
  const shot = async (tag) => { await page.evaluate((t) => { if (t) window.__G.input.touchMode = true; window.__G.render(); }, !!args.touchlook); await page.screenshot({ path: out.replace(/\.png$/, `_${tag}.png`) }); };
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.stepN(120); });
  if (args.iphone) { await page.evaluate(() => { const g = window.__G; g.apple = true; g.meta.best = 1; g.meta.seeds = 11; g.meta.bestScore = 6940; g.stepN(120); }); await shot('iphone_title'); return; }
  await shot('title');
  await page.evaluate(() => { const g = window.__G; g.fastHz = () => 120; g.fullOk = true; g.begin(); g.stepN(60); g.hud.toast = null; g.run.banked = [{ k: 'clay', pts: 5380 }]; g.run.score = 5380; g.addScore(1240); g.pause(); g.stepN(30); });
  await shot('pause6');
  const log = {};
  log.items = await page.evaluate(() => window.__G.menus.items.map((it) => [Math.round(it.x), Math.round(it.y), Math.round(it.w), Math.round(it.h)]));
  // ABANDON RUN asks first
  await page.evaluate(() => { const g = window.__G, m = g.menus; g.render(); const it = m.items[m.items.length - 1]; g.pointerDown(it.x + it.w / 2, it.y + it.h / 2); g.stepN(2); });
  log.asked = await page.evaluate(() => ({ confirm: !!window.__G.menus.data.confirm, state: window.__G.state }));
  await page.evaluate(() => window.__G.stepN(60));
  await shot('abandon_ask');
  // an answer given at once is ignored; Esc takes the question back without resuming
  log.tooSoon = await page.evaluate(() => { const g = window.__G, m = g.menus; m.data.confirmT = 0; g.render(); m.items[1].fn(); return { state: g.state, menu: m.kind }; });
  await page.keyboard.press('Escape');
  log.afterEsc = await page.evaluate(() => { const g = window.__G; g.stepN(3); return { confirm: !!g.menus.data.confirm, menu: g.menus.kind, state: g.state }; });
  // a tap outside the panel takes it back too; KEEP PLAYING as well; ABANDON after a moment ends the run
  log.outside = await page.evaluate(() => { const g = window.__G, m = g.menus; g.render(); const it = m.items[m.items.length - 1]; g.pointerDown(it.x + it.w / 2, it.y + it.h / 2); g.stepN(60); g.render(); g.pointerDown(8, 8); g.stepN(2); return { confirm: !!m.data.confirm, menu: m.kind }; });
  log.abandon = await page.evaluate(() => { const g = window.__G, m = g.menus; g.render(); const it = m.items[m.items.length - 1]; g.pointerDown(it.x + it.w / 2, it.y + it.h / 2); g.stepN(60); g.render(); const run = g.run; m.items[1].fn(); g.stepN(3); return { state: g.state, menu: m.kind, how: run.result && run.result.how, total: run.result && run.result.total }; });
  console.log('PAUSE ' + JSON.stringify(log));
};
