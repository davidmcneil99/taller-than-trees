module.exports = async (page, { out }) => {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p[0], y: p[1], id: p[2], radiusX: 8, radiusY: 8, force: 1 })) });
  const wait = (ms) => page.waitForTimeout(ms);
  await page.evaluate(() => { const g = window.__G; g.begin(); g.enemies.length = 0; window.__ev = []; const c = g.canvas; for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) c.addEventListener(t, (e) => window.__ev.push(`${t}:${e.pointerId}:${e.clientX | 0},${e.clientY | 0}@${performance.now() | 0} t0=${g.input.atk.t0 | 0} sw=${g.input.atk.swiped} act=${g.input.atk.active} id=${g.input.atk.id} type=${e.pointerType}`)); const orig = g.player.startDash.bind(g.player); g.player.startDash = (d) => { window.__ev.push('DASH ' + d); orig(d); }; });
  await wait(400);
  await touch('touchStart', [[690, 330, 3]]); await wait(20); await touch('touchMove', [[720, 330, 3]]); await wait(20); await touch('touchMove', [[760, 332, 3]]); await wait(60);
  const a = await page.evaluate(() => ({ ev: window.__ev, atk: window.__G.input.atk, ps: window.__G.player.state, cd: window.__G.player.dashCd, buf: window.__G.player.dashBuf }));
  await touch('touchEnd', []); await wait(300);
  console.log(JSON.stringify(a));
};
