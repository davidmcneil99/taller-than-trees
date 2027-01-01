// A phone that already holds the game opens it after a new version has been put up: the old copy shows first, the new
// one is stored in the background, and (if the player is still on the title) the page shows the new one by itself, once.
//   node tools/checks/update.js [the built site's folder]          (build it first: python3 web/build_site.py)
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const docs = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'docs')), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain' };
(async () => {
  let version = 1; // what the server hands out: version 2 has a different sw.js and a marked index.html
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/' || p.endsWith('/')) p += 'index.html';
    const f = path.join(docs, p); if (!f.startsWith(docs) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    let body = fs.readFileSync(f);
    if (version === 2 && p === '/sw.js') body = Buffer.from(String(body).replace(/const VERSION = '([^']+)'/, "const VERSION = '$1-two'"));
    if (version === 2 && p === '/index.html') body = Buffer.from(String(body).replace('<body', '<body data-v="2"'));
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://localhost:' + server.address().port + '/';
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 892, height: 412 }, serviceWorkers: 'allow' }); const page = await ctx.newPage();
  let loads = 0; page.on('load', () => loads++);
  const ready = () => page.waitForFunction(() => window.__G && window.__G.ready, null, { timeout: 90000 });
  const res = {};
  // first ever visit: stored, and no reload of its own
  await page.goto(url); await ready(); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(6000);
  res.firstVisit = { loads, v: await page.evaluate(() => document.body.dataset.v || '1') };
  // a second visit with nothing new: no reload
  await page.reload(); await ready(); await page.waitForTimeout(5000);
  res.secondVisit = { loads, v: await page.evaluate(() => document.body.dataset.v || '1') };
  // a new version goes up; the next visit starts on the old copy and moves to the new one by itself, once
  version = 2; const before = loads;
  // (the page may reload under the test at any moment from here on, so every look at it is allowed to fail and is tried again)
  const look = async (fn) => { for (let i = 0; i < 80; i++) { try { return await page.evaluate(fn); } catch (e) { await page.waitForTimeout(250); } } return null; };
  const seen = []; page.on('domcontentloaded', async () => { try { seen.push(await page.evaluate(() => document.body.dataset.v || '1')); } catch (e) { /* gone again */ } });
  await page.reload();
  for (let i = 0; i < 240; i++) { const d = await look(() => ({ v: document.body.dataset.v || '1', ready: !!(window.__G && window.__G.ready) })); if (d && d.v === '2' && d.ready) break; await page.waitForTimeout(250); }
  await page.waitForTimeout(8000);
  res.thirdVisitFirstPaint = seen[0] || '?';
  res.afterUpdate = { loadsSince: loads - before, v: await look(() => document.body.dataset.v || '1'), state: await look(() => window.__G.state) };
  // in the middle of a run a new version does not interrupt: the run is begun first, then a newer copy goes up and is stored
  const b2 = loads;
  await look(() => { window.__cc = 0; navigator.serviceWorker.addEventListener('controllerchange', () => window.__cc++); window.__G.begin(); return true; });
  version = 1; // (the "newer" one is the unmarked build again, under its own version string)
  await look(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); return true; });
  await page.waitForTimeout(12000);
  res.midRun = { loadsSince: loads - b2, state: await look(() => window.__G.state), newCopyTookOver: await look(() => window.__cc) };
  console.log(JSON.stringify(res));
  const ok = res.firstVisit.loads === 1 && res.secondVisit.loads === 2 && res.thirdVisitFirstPaint === '1' && res.afterUpdate.v === '2' && res.afterUpdate.loadsSince === 2 && res.midRun.loadsSince === 0 && res.midRun.state === 'play' && res.midRun.newCopyTookOver >= 1;
  console.log(ok ? 'UPDATE TEST PASS' : 'UPDATE TEST FAIL');
  await browser.close(); server.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAILED TO RUN', e); process.exit(2); });
