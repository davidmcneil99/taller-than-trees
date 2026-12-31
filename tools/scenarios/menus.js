module.exports = async (page, { out, args }) => {
  const base = out.replace(/\.png$/, '');
  const snap = async (name, fn) => { await page.evaluate(fn); await page.evaluate(() => { const g = window.__G; g.stepN(90); g.render(); }); await page.screenshot({ path: `${base}_${name}.png` }); };
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null; g.run.cowries = 87; g.run.seeds = 5; g.stepN(30); });
  await snap('pause', () => window.__G.pause());
  await snap('pick', () => { const g = window.__G; g.resume(); g.menus.show('pick'); });
  await snap('rest', () => { const g = window.__G; g.resume(); g.openRest(); });
  await snap('dead', () => { const g = window.__G; g.menus.close(); g.meta.seeds = 40; g.run.kills = 23; g.run.time = 312; g.run.bestCombo = 14; g.menus.selInit = false; g.menus.show('dead', { win: false }); });
};
