// The few words beside the score: points lost to a fall, and the bonus for the boss. Also the name screen's Enter key.
module.exports = async (page, { out, args }) => {
  const shot = async (tag) => { await page.evaluate((t) => { if (t) window.__G.input.touchMode = true; window.__G.render(); }, !!args.touchlook); await page.screenshot({ path: out.replace(/\.png$/, `_${tag}.png`) }); };
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.meta.name = ''; g.begin(); g.stepN(60); g.hud.toast = null; g.addScore(3120); const p = g.player; p.invuln = 0; p.hp = 1; p.takeHit(50, 1, {}); g.stepN(70); });
  await shot('fall_note');
  await page.evaluate(() => { const g = window.__G; g.stepN(300); g.restart(false); g.stepN(20); g.run.depth = 2; g.loadLevel(); g.stepN(40); g.hud.toast = null; const b = g.boss; g.addScore(1480); b.hp = 1; g.damageEnemy(b, { dmg: 50, kx: 10, ky: 0, stop: 0.01, shake: 0.1, tag: 'heavy' }, 1, b.x, b.cy, false); let n = 0; while (g.state !== 'won' && n++ < 900) g.stepN(1); g.stepN(70); });
  await shot('boss_note');
  // the name screen: type, move to CANCEL with the arrow keys, press Enter: it must cancel, not save
  await page.evaluate(() => { const g = window.__G; g.stepN(900); g.menus.go('name'); g.stepN(40); });
  for (const k of ['z', 'e', 'd']) await page.keyboard.press(k);
  await page.evaluate(() => window.__G.stepN(5));
  const before = await page.evaluate(() => ({ text: window.__G.menus.data.text, sel: window.__G.menus.sel, items: window.__G.menus.items.length }));
  // select CANCEL (the last item) by navigation: simulate what the arrow keys do, then Enter
  await page.evaluate(() => { const g = window.__G, m = g.menus; m.sel = m.items.length - 1; m.data.nav = true; });
  await page.keyboard.press('Enter');
  const afterCancel = await page.evaluate(() => { const g = window.__G; g.stepN(5); return { kind: g.menus.kind, name: g.meta.name }; });
  // again: type and press Enter straight away: saved
  await page.evaluate(() => { const g = window.__G; g.menus.go('name'); g.stepN(40); });
  for (const k of ['z', 'e', 'd']) await page.keyboard.press(k);
  await page.keyboard.press('Enter');
  const afterEnter = await page.evaluate(() => { const g = window.__G; g.stepN(5); return { kind: g.menus.kind, name: g.meta.name }; });
  // real arrow keys move the selection over the drawn keys
  await page.evaluate(() => { const g = window.__G; g.menus.go('name'); g.stepN(40); });
  const sel0 = await page.evaluate(() => window.__G.menus.sel);
  await page.keyboard.down('ArrowLeft'); await page.evaluate(() => window.__G.stepN(3)); await page.keyboard.up('ArrowLeft'); await page.evaluate(() => window.__G.stepN(3));
  const sel1 = await page.evaluate(() => ({ sel: window.__G.menus.sel, nav: !!window.__G.menus.data.nav }));
  console.log('NOTES ' + JSON.stringify({ before, afterCancel, afterEnter, sel0, sel1 }));
};
