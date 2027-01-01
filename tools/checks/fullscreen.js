// Full screen on a phone's browser: asked for when a finger lifts from TAP TO BEGIN, kept as a setting in the pause
// menu, re-asked on resume. Driven by real touches, in a phone-sized Chromium.
//   node tools/checks/fullscreen.js [address of the built site's page] [folder for pictures]
//   (serve the project first: node tools/serve.js 8133; build the site first: python3 web/build_site.py)
const { chromium } = require('playwright');
(async () => {
  const base = process.argv[2] || 'http://localhost:8133/docs/index.html', shots = process.argv[3] || 'shots', res = {}, errors = [];
  require('fs').mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch();
  const mk = async (opts, query = '?seed=7&mute=1&q=0') => { const ctx = await browser.newContext(opts); const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(String(e).slice(0, 200))); page.on('console', (m) => { if (m.type() === 'error' && !/GPU stall|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); }); await page.goto(base + query); await page.waitForFunction(() => window.__G && window.__G.ready, null, { timeout: 90000 }); await page.waitForTimeout(600); return { ctx, page }; };
  const full = (page, want) => page.waitForFunction((want) => !!document.fullscreenElement === want, want, { timeout: 12000 }).catch(() => {});
  // a real phone counts a touch as a press only when the finger lifts; this browser counts it at once, so make it behave like the phone
  const likeAPhone = (page) => page.evaluate(() => { window.__act = false; Object.defineProperty(navigator, 'userActivation', { get: () => ({ isActive: window.__act }) }); window.addEventListener('pointerdown', () => { window.__act = false; }, true); window.addEventListener('pointerup', () => { window.__act = true; }, true); window.__asks = []; const el = document.documentElement, rq = el.requestFullscreen.bind(el); el.requestFullscreen = (o) => { window.__asks.push(window.__lastEv); return rq(o); }; for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click']) window.addEventListener(ev, () => { window.__lastEv = ev; }, true); });
  const st = (page) => page.evaluate(() => { const g = window.__G; return { full: !!document.fullscreenElement, state: g.state, menu: g.menus.kind, can: g.canFull(), set: g.fullSet(), meta: g.meta.full, wanted: !!g.fullWanted, vw: innerWidth, vh: innerHeight, sideways: !!g.sideways }; });
  const item = (page, i) => page.evaluate((i) => { const g = window.__G, m = g.menus, it = m.items[i < 0 ? m.items.length + i : i]; const x = it.x + it.w / 2, y = it.y + it.h / 2; return g.sideways ? [innerWidth - y, x] : [x, y]; }, i);
  const labelIndex = (page, word) => page.evaluate((word) => { const g = window.__G; const labels = []; const orig = g.menus.button; g.menus.button = function (ctx, x, y, w, h, label, fn, o) { labels.push(label); return orig.call(this, ctx, x, y, w, h, label, fn, o); }; g.render(); g.menus.button = orig; return [labels.findIndex((l) => l.startsWith(word)), labels]; }, word);

  // ---- a phone held sideways (Pixel-sized), in a browser tab
  const phone = { viewport: { width: 892, height: 412 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 7 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' };
  let { ctx, page } = await mk(phone);
  await likeAPhone(page);
  res.before = await st(page);
  await page.touchscreen.tap(300, 270); await full(page, true);
  res.afterBegin = await st(page); res.askedAt = await page.evaluate(() => window.__asks);
  // pause (the button at the top right), and read the menu
  await page.evaluate(() => window.__G.pause()); await page.waitForTimeout(300);
  let [fi, labels] = await labelIndex(page, 'FULL SCREEN');
  res.pauseLabels = labels.filter((l) => /^[A-Z]/.test(l)).slice(0, 7);
  await page.screenshot({ path: shots + '/full_pause.png' });
  // turn it off there
  await page.touchscreen.tap(...await item(page, fi)); await full(page, false);
  res.afterOff = await st(page);
  [fi, labels] = await labelIndex(page, 'FULL SCREEN'); res.labelOff = labels[fi];
  // resume: it stays off, as set
  await page.touchscreen.tap(...await item(page, 0)); await page.waitForTimeout(2500);
  res.resumeOff = await st(page);
  // on again from the pause menu
  await page.evaluate(() => window.__G.pause()); await page.waitForTimeout(300);
  [fi] = await labelIndex(page, 'FULL SCREEN');
  await page.touchscreen.tap(...await item(page, fi)); await full(page, true);
  res.afterOn = await st(page);
  [fi, labels] = await labelIndex(page, 'FULL SCREEN'); res.labelOn = labels[fi];
  // the screen is lost (as when switching apps) and the game is resumed: it asks again
  await page.evaluate(() => document.exitFullscreen()); await full(page, false);
  res.lost = await st(page);
  await page.touchscreen.tap(...await item(page, 0)); await full(page, true);
  res.resumeOn = await st(page);
  // and the setting is remembered at the next visit
  await page.reload(); await page.waitForFunction(() => window.__G && window.__G.ready, null, { timeout: 90000 }); await page.waitForTimeout(500);
  res.nextVisit = await st(page);
  await page.touchscreen.tap(300, 270); await full(page, true);
  res.nextVisitBegin = await st(page);
  await ctx.close();

  // ---- held upright (the game draws sideways): the same tap
  ({ ctx, page } = await mk({ ...phone, viewport: { width: 412, height: 892 } }));
  await likeAPhone(page);
  await page.touchscreen.tap(200, 450); await full(page, true);
  res.upright = await st(page);
  await ctx.close();

  // ---- a PC: nothing is asked unless it is switched on
  ({ ctx, page } = await mk({ viewport: { width: 1280, height: 720 } }));
  await page.mouse.click(240, 430); await page.waitForTimeout(2500);
  res.pc = await st(page);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  [fi, labels] = await labelIndex(page, 'FULL SCREEN'); res.pcLabel = labels[fi];
  await page.mouse.click(...await item(page, fi)); await full(page, true);
  res.pcOn = await st(page);
  await ctx.close();

  // ---- opened from a home screen icon (it already has the screen), and an iPhone: never asked, no setting shown
  ({ ctx, page } = await mk({ ...phone, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }));
  await page.touchscreen.tap(300, 270); await page.waitForTimeout(2500);
  res.iphone = await st(page);
  await ctx.close();
  console.log(JSON.stringify(res, null, 1)); console.log('errors', JSON.stringify(errors));
  const ok = !errors.length && !res.before.full && res.afterBegin.full && res.afterBegin.state === 'play' && res.askedAt.join() === 'pointerup' && !res.afterOff.full && res.afterOff.meta === 0 && !res.resumeOff.full && res.afterOn.full && res.afterOn.meta === 1 && !res.lost.full && res.resumeOn.full && res.nextVisitBegin.full && res.upright.full && !res.pc.full && res.pcOn.full && !res.iphone.full && !res.iphone.can;
  console.log(ok ? 'FULL SCREEN TEST PASS' : 'FULL SCREEN TEST FAIL');
  await browser.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('TEST FAILED TO RUN', e); process.exit(2); });
