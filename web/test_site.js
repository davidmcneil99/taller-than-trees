// Checks the built website (docs/) the way a phone will meet it: served from a sub-folder as GitHub Pages serves
// it, opened on a phone-sized touch screen, stored on the device, then opened again with the network cut off.
// Also opens it on an upright phone, where the game should turn itself sideways.
//   node web/test_site.js [shots-dir]          (needs Playwright; build first with python3 web/build_site.py)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const docs = path.join(__dirname, '..', 'docs'), outDir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'shots', 'site-test'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8' };
const BASE = '/taller-than-trees/';
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const asked = [];
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); asked.push(p);
    if (!p.startsWith(BASE)) { res.writeHead(404); return res.end(); }
    p = p.slice(BASE.length) || 'index.html'; if (p.endsWith('/')) p += 'index.html';
    const f = path.join(docs, p);
    if (!f.startsWith(docs) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); res.end(fs.readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = 'http://localhost:' + server.address().port, url = origin + BASE;
  const browser = await chromium.launch();
  const errors = [], outside = [];
  const open = async (viewport) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'allow', userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 7 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
    ctx.on('request', (r) => { if (!r.url().startsWith(origin) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) outside.push(r.url()); });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/GPU stall/.test(m.text())) errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push('uncaught: ' + String(e).slice(0, 300)));
    return { ctx, page };
  };
  const ready = (page) => page.waitForFunction(() => window.__G && window.__G.ready, null, { timeout: 90000 });
  const res = {};

  // ---- a phone held sideways: first visit, stored copy, then no network at all
  const a = await open({ width: 892, height: 412 });
  await a.page.goto(url); await ready(a.page);
  res.worker = await a.page.evaluate(async () => { const reg = await navigator.serviceWorker.ready; const keys = await caches.keys(); const c = await caches.open(keys[0]); return { scope: new URL(reg.scope).pathname, active: !!reg.active, caches: keys.length, stored: (await c.keys()).length }; });
  res.expectedStored = JSON.parse(fs.readFileSync(path.join(docs, 'sw.js'), 'utf8').match(/const FILES = (\[[\s\S]*?\]);/)[1]).length;
  await a.page.evaluate(() => document.fonts.ready);
  res.fonts = await a.page.evaluate(() => [document.fonts.check('800 20px "Unbounded"'), document.fonts.check('700 16px "Saira Condensed"')]);
  res.head = await a.page.evaluate(() => ({ title: document.title, manifest: document.querySelector('link[rel=manifest]').href, ogImage: document.querySelector('meta[property="og:image"]').content, ogUrl: document.querySelector('meta[property="og:url"]').content, appleIcon: document.querySelector('link[rel=apple-touch-icon]').href }));
  for (const f of ['manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'og.jpg']) { const r = await a.page.request.get(url + f); if (r.status() !== 200) errors.push('missing ' + f + ' ' + r.status()); }
  res.manifest = await (await a.page.request.get(url + 'manifest.webmanifest')).json().then((m) => ({ name: m.name, display: m.display, orientation: m.orientation, start: m.start_url, icons: m.icons.length }));
  await a.page.screenshot({ path: path.join(outDir, '1_first_visit.png') });
  await a.page.evaluate(() => { const g = window.__G; g.meta.seeds = 23; g.toggleShake(); });
  await a.ctx.setOffline(true);
  const before = asked.length;
  await a.page.reload(); await ready(a.page);
  await a.page.touchscreen.tap(450, 200); await a.page.waitForTimeout(1500);
  res.offline = await a.page.evaluate(() => ({ state: window.__G.state, progressKept: window.__G.meta.seeds === 23, touchLayout: window.__G.L.touch, deck: window.__G.L.deckH > 0 }));
  res.offline.requestsThatReachedTheServer = asked.length - before;
  await a.page.screenshot({ path: path.join(outDir, '2_offline_play.png') });
  await a.ctx.close();

  // ---- a phone held upright (rotation locked): the game turns itself sideways and a tap still begins it
  const b = await open({ width: 412, height: 892 });
  await b.page.goto(url); await ready(b.page);
  res.upright = await b.page.evaluate(() => ({ sideways: window.__G.sideways, picture: [window.__G.L.w, window.__G.L.h], notice: window.__G.L.portrait }));
  await b.page.screenshot({ path: path.join(outDir, '3_upright_title.png') });
  await b.page.touchscreen.tap(200, 450); await b.page.waitForTimeout(1500);
  res.upright.afterTap = await b.page.evaluate(() => window.__G.state);
  await b.page.screenshot({ path: path.join(outDir, '4_upright_play.png') });
  await b.ctx.close();

  res.outsideRequests = outside; res.errors = errors;
  console.log(JSON.stringify(res, null, 1));
  await browser.close(); server.close();
  const ok = !errors.length && !outside.length && res.worker.active && res.worker.stored === res.expectedStored && res.offline.state === 'play' && res.offline.progressKept && res.offline.requestsThatReachedTheServer === 0 && res.upright.sideways && res.upright.afterTap === 'play' && res.fonts.every(Boolean);
  console.log(ok ? 'SITE TEST PASS' : 'SITE TEST FAIL'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('TEST FAILED TO RUN', e); process.exit(2); });
