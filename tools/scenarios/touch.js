// Drive the real touch pipeline through the DevTools protocol: two fingers, stick + strike pad.
module.exports = async (page, { out }) => {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p[0], y: p[1], id: p[2], radiusX: 8, radiusY: 8, force: 1 })) });
  const st = () => page.evaluate(() => { const g = window.__G, p = g.player; return { state: g.state, menu: g.menus.kind, x: Math.round(p.x), vx: Math.round(p.vx), vy: Math.round(p.vy), gr: p.grounded, ps: p.state, move: p.move && p.move.id, touch: g.input.touchMode, deck: g.L.deckH, stick: [g.input.stick.nx.toFixed(2), g.input.stick.ny.toFixed(2)], beads: g.hud.beads.length }; });
  const log = [];
  const wait = (ms) => page.waitForTimeout(ms);
  log.push(['title', await st()]);
  // tap BEGIN (centre of the button)
  const btn = await page.evaluate(() => { const g = window.__G; const r = g.regions[1] || g.regions[0]; return r ? [r.x + r.w / 2, r.y + r.h / 2] : null; }); // (0 is the whole screen, 1 the BEGIN button)
  await touch('touchStart', [[btn[0], btn[1], 9]]); await touch('touchEnd', []); await wait(300);
  log.push(['after begin', await st()]);
  await page.evaluate(() => { const g = window.__G; g.enemies.length = 0; });
  // left thumb down and push right
  await touch('touchStart', [[120, 330, 1]]); await wait(50);
  await touch('touchMove', [[150, 330, 1]]); await touch('touchMove', [[176, 330, 1]]); await wait(400);
  log.push(['stick right', await st()]);
  // right thumb taps while the left is still held (then both lift)
  await touch('touchStart', [[176, 330, 1], [700, 330, 2]]); await wait(50);
  log.push(['tap+move', await st()]);
  await touch('touchEnd', []); await wait(600);
  // three quick taps on their own
  for (let i = 0; i < 3; i++) { await touch('touchStart', [[700, 330, 2]]); await wait(40); await touch('touchEnd', []); await wait(110); }
  log.push(['three taps', await st()]);
  await wait(900);
  // tap, wait for the glint, tap = pause branch (sweep)
  await touch('touchStart', [[700, 330, 2]]); await wait(40); await touch('touchEnd', []); await wait(430);
  await touch('touchStart', [[700, 330, 2]]); await wait(40); await touch('touchEnd', []); await wait(60);
  log.push(['tap-pause-tap', await st()]);
  await wait(900);
  // swipe right on the strike side = dash
  await touch('touchStart', [[690, 330, 3]]); await wait(16); await touch('touchMove', [[720, 330, 3]]); await touch('touchMove', [[760, 332, 3]]); await wait(40);
  log.push(['swipe', await st()]);
  await touch('touchEnd', []); await wait(500);
  // flick the stick up = jump
  await touch('touchStart', [[120, 330, 1]]); await wait(30); await touch('touchMove', [[124, 300, 1]]); await touch('touchMove', [[128, 270, 1]]); await wait(140);
  log.push(['flick up', await st()]);
  await touch('touchEnd', []); await wait(900);
  // hold the strike pad = charge, release = lunge
  await touch('touchStart', [[700, 330, 4]]); await wait(750);
  log.push(['hold', await st()]);
  await touch('touchEnd', []); await wait(70);
  log.push(['release', await st()]);
  await wait(500);
  // pause button and drink button regions exist
  log.push(['errors', await page.evaluate(() => ({ errors: window.__G.errors || 0, regions: window.__G.regions.length }))]);
  await page.screenshot({ path: out });
  for (const [k, v] of log) console.log(k.padEnd(12), JSON.stringify(v));
};
