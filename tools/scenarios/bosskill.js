// Kill the boss and grab frames of the collapse: --at "40,90,150,230" (steps after the killing blow)
module.exports = async (page, { out, args }) => {
  const base = out.replace(/\.png$/, ''), at = (args.at || '30,90,160,240').split(',').map(Number);
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null; g.stepN(60); const b = g.boss; const p = g.player; p.x = b.x - 170; p.takeHit = () => false; g.cam.x = (p.x + b.x) / 2; g.stepN(120); b.hp = 1; b.hurt ? 0 : 0; });
  await page.evaluate(() => { const g = window.__G, b = g.boss; b.hp = 1; g.damageEnemy(b, { dmg: 50, kx: 10, ky: 0, stop: 0.01, shake: 0.1, tag: 'heavy' }, 1, b.x, b.cy, false); g.stepN(2); });
  let last = 0, i = 0;
  for (const t of at) { await page.evaluate((n) => { const g = window.__G; g.stepN(n); g.render(); }, t - last); last = t; await page.screenshot({ path: `${base}_${i++}.png` }); }
  console.log(await page.evaluate(() => { const g = window.__G; return 'state ' + g.state + ' boss ' + (g.boss ? g.boss.state : 'gone') + ' parts ' + g.fx.parts.filter((p) => p.type === 4).length + ' errors ' + (g.errors || 0); }));
};
