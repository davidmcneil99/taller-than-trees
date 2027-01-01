// A phone held upright: the game should turn itself sideways, and thumbs should land where the picture shows things.
module.exports = async (page, { out }) => {
  const shot = async (tag) => { await page.evaluate(() => window.__G.render()); await page.screenshot({ path: out.replace(/\.png$/, `_${tag}.png`) }); };
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
  const o = {};
  o.start = await page.evaluate(() => { const g = window.__G, st = document.getElementById('stage'); return { sideways: g.sideways, w: g.L.w, h: g.L.h, portraitNotice: g.L.portrait, touch: g.L.touch, transform: st.style.transform, win: [innerWidth, innerHeight] }; });
  await shot('title');
  const VW = o.start.win[0];
  const S = (gx, gy) => [VW - gy, gx]; // picture point -> screen point, for a picture turned a quarter turn clockwise
  // a tap anywhere begins
  await touch('touchStart', [S(450, 150)]); await touch('touchEnd', []); await page.waitForTimeout(100);
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.stepN(60); g.hud.toast = null; });
  o.afterTap = await page.evaluate(() => window.__G.state);
  await shot('play');
  // left thumb: push the stick right (the picture's right is the screen's down), then flick it up (the screen's right)
  const H = o.start.h;
  await touch('touchStart', [S(120, H - 60)]); await touch('touchMove', [S(175, H - 60)]);
  o.stickRight = await page.evaluate(() => { const g = window.__G; g.input.poll(); return { nx: +g.input.stick.nx.toFixed(2), ny: +g.input.stick.ny.toFixed(2), moveX: g.input.moveX }; });
  await touch('touchMove', [S(120, H - 60)]); await touch('touchMove', [S(125, H - 125)]);
  o.flickUp = await page.evaluate(() => { const g = window.__G; return { ny: +g.input.stick.ny.toFixed(2), jumpEdge: !!g.input.edges.jump }; });
  await touch('touchEnd', []);
  await page.evaluate(() => { const g = window.__G; g.input.consume(); g.stepN(5); });
  // right thumb: a tap on the picture's right half strikes
  await touch('touchStart', [S(700, 200)]);
  o.strike = await page.evaluate(() => { const g = window.__G; return { attackEdge: !!g.input.edges.attack, held: g.input.attackHeld }; });
  await touch('touchEnd', []);
  await page.evaluate(() => { const g = window.__G; g.input.consume(); g.stepN(30); g.render(); });
  // the pause button, top right of the picture
  const pb = await page.evaluate(() => { const g = window.__G; g.render(); const r = g.regions[0]; return r ? [r.x + r.w / 2, r.y + r.h / 2] : null; });
  if (pb) { await touch('touchStart', [S(pb[0], pb[1])]); await touch('touchEnd', []); await page.evaluate(() => { const g = window.__G; g.stepN(3); g.render(); }); }
  o.pauseTapped = await page.evaluate(() => window.__G.menus.kind);
  await shot('paused');
  // the phone is turned and the browser follows: the picture goes back to filling the window the usual way
  await page.setViewportSize({ width: o.start.win[1], height: o.start.win[0] }); await page.waitForTimeout(300);
  o.turned = await page.evaluate(() => { const g = window.__G, st = document.getElementById('stage'); g.render(); return { sideways: g.sideways, w: g.L.w, h: g.L.h, transform: st.style.transform, width: st.style.width }; });
  await shot('landscape');
  console.log('SIDE ' + JSON.stringify(o));
};
