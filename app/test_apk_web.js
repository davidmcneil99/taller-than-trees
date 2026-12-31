// Runs the game exactly as it is packed inside the APK, in a phone-sized Chromium, with the shell's rule applied:
// a request for https://appassets.androidplatform.net/ is answered from the APK's own files (same file types the
// shell declares), and every other request is refused and recorded. It cannot run the Android shell itself.
//   node app/test_apk_web.js [apk] [shots-dir]
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const apk = path.resolve(process.argv[2] || path.join(__dirname, 'build/TallerThanTrees.apk')), outDir = path.resolve(process.argv[3] || path.join(__dirname, 'build/test'));
const ORIGIN = 'https://appassets.androidplatform.net';
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', txt: 'text/plain' };
(async () => {
  fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
  const ex = path.join(outDir, 'apk'); fs.mkdirSync(ex);
  execFileSync('unzip', ['-q', apk, 'assets/*', '-d', ex]);
  const root = path.join(ex, 'assets');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36' });
  const page = await ctx.newPage();
  const served = [], refused = [], missing = [], errors = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(ORIGIN + '/')) {
      let p = new URL(url).pathname; if (p.length < 2) p = '/index.html';
      const f = path.join(root, p.slice(1));
      if (p.includes('..') || !f.startsWith(root) || !fs.existsSync(f)) { missing.push(p); return route.fulfill({ status: 404, body: '' }); }
      served.push(p);
      const ext = path.extname(f).slice(1).toLowerCase();
      return route.fulfill({ status: 200, contentType: TYPES[ext] || 'application/octet-stream', headers: { 'Cache-Control': 'no-cache' }, body: fs.readFileSync(f) });
    }
    refused.push(url); return route.fulfill({ status: 403, body: '' });
  });
  page.on('console', (m) => { if (m.type() === 'error' && !/GPU stall/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('uncaught: ' + String(e).slice(0, 300)));
  await page.goto(ORIGIN + '/index.html');
  await page.waitForFunction(() => window.__G && window.__G.ready, null, { timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  const fonts = await page.evaluate(() => ({ unbounded: document.fonts.check('800 20px "Unbounded"'), saira: document.fonts.check('700 16px "Saira Condensed"'), loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight) }));
  await page.screenshot({ path: path.join(outDir, '1_title.png') });
  // a thumb taps to begin, then plays a little: stick right, three strikes, a jump
  await page.touchscreen.tap(422, 200); await page.waitForTimeout(1200);
  const st1 = await page.evaluate(() => ({ state: window.__G.state, touch: window.__G.L.touch, deckH: window.__G.L.deckH, quality: window.__G.quality, viewH: window.__G.L.viewH }));
  await page.evaluate(() => { const g = window.__G; g.manual = true; const inp = g.input; for (let i = 0; i < 240; i++) { inp.down.clear(); inp.down.add('right'); if (i % 40 === 5) { inp.inject('attack'); inp.attackHeld = false; } if (i === 150) inp.edges.jump = true; g.stepN(1); } g.render(); });
  await page.screenshot({ path: path.join(outDir, '2_play.png') });
  // what the shell asks of the page when the app is put away and brought back, and on Back
  const shell = await page.evaluate(() => { const g = window.__G; g.manual = false; const o = {};
    (function(){try{var g=window.__G;if(g){g.pause();g.last=0;if(g.audio&&g.audio.sleep)g.audio.sleep();}}catch(e){o.err=String(e);}})(); o.afterSleep = g.menus.kind;
    (function(){try{var g=window.__G;if(g&&g.audio&&g.audio.wake)g.audio.wake();}catch(e){o.err=String(e);}})();
    g.resume(); (function(){try{var g=window.__G;if(g)g.pause();}catch(e){o.err=String(e);}})(); o.afterBack = g.menus.kind; return o; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, '3_paused.png') });
  // progress is kept: something is written to storage, and it is still there after the page is opened again
  const saved = await page.evaluate(() => { const g = window.__G; g.meta.seeds = 7; g.meta.bestScore = 1234; g.bank && 0; const keys = []; try { for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i)); } catch (e) { return { err: String(e) }; } return { keysBefore: keys.length }; });
  await page.evaluate(() => { const g = window.__G; g.toggleShake(); g.toggleShake(); g.toggleShake(); });
  await page.reload(); await page.waitForFunction(() => window.__G && window.__G.ready, null, { timeout: 60000 });
  const kept = await page.evaluate(() => ({ seeds: window.__G.meta.seeds, best: window.__G.meta.bestScore, keys: localStorage.length }));
  // the app's own copy of the progress: with a stand-in for the shell's two calls, a save survives even when the
  // page's storage is wiped before the page is opened again
  const page2 = await ctx.newPage();
  await page2.route('**/*', (route) => { const url = route.request().url(); if (!url.startsWith(ORIGIN + '/')) return route.fulfill({ status: 403, body: '' }); let p = new URL(url).pathname; if (p.length < 2) p = '/index.html'; const f = path.join(root, p.slice(1)); if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: '' }); return route.fulfill({ status: 200, contentType: TYPES[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', body: fs.readFileSync(f) }); });
  page2.on('pageerror', (e) => errors.push('uncaught (2): ' + String(e).slice(0, 300)));
  await page2.addInitScript(() => { window.__asked = []; window.Shell = { load: () => sessionStorage.getItem('shell.meta'), save: (s) => sessionStorage.setItem('shell.meta', s), maxRate: () => 120, rate: (f) => { window.__asked.push(f); } }; });
  await page2.goto(ORIGIN + '/index.html'); await page2.waitForFunction(() => window.__G && window.__G.ready, null, { timeout: 60000 });
  await page2.evaluate(() => { const g = window.__G; g.meta.seeds = 41; g.meta.tech = { sweep: 1 }; g.toggleShake(); localStorage.clear(); });
  await page2.reload(); await page2.waitForFunction(() => window.__G && window.__G.ready, null, { timeout: 60000 });
  const mirror = await page2.evaluate(() => ({ seeds: window.__G.meta.seeds, sweep: !!window.__G.meta.tech.sweep, shake: window.__G.meta.shake, pageStorageRefilled: localStorage.length }));
  // the panel's pace: a phone starts steady (the shell is asked for 60), the pause menu offers the other, and the choice is kept
  const rate = await page2.evaluate(() => { const g = window.__G, o = { askedAtStart: window.__asked.slice(), fullAtStart: g.fullRate(), panelHz: g.fastHz() }; g.manual = true; g.begin(); g.stepN(30); g.pause(); g.render(); return o; });
  await page2.screenshot({ path: path.join(outDir, '4_pause_frame_rate.png') });
  const rate2 = await page2.evaluate(() => { const g = window.__G; g.toggleRate(); g.render(); return { askedAfterToggle: window.__asked.slice(), full: g.fullRate(), saved: g.meta.rate }; });
  await page2.reload(); await page2.waitForFunction(() => window.__G && window.__G.ready, null, { timeout: 60000 });
  const rate3 = await page2.evaluate(() => ({ fullAfterReopen: window.__G.fullRate(), askedAfterReopen: window.__asked.slice() }));
  Object.assign(rate, rate2, rate3);
  const res = { fonts, afterTap: st1, shell, storage: { ...saved, afterReopen: kept }, shellCopy: mirror, frameRate: rate, served: served.length, distinctFiles: new Set(served).size, missing, refused, errors };
  console.log(JSON.stringify(res, null, 1));
  await browser.close();
  process.exit(errors.length || refused.length || missing.length ? 1 : 0);
})().catch((e) => { console.error('TEST FAILED TO RUN', e); process.exit(2); });
