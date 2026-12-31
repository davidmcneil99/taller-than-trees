// Checks the built website (docs/) the way a phone will meet it: served from a sub-folder as GitHub Pages serves
// it, opened on a phone-sized touch screen, stored on the device, then opened again with the network cut off.
// Also opens it on an upright phone, where the game should turn itself sideways.
//   node web/test_site.js [shots-dir]          (needs Playwright; build first with python3 web/build_site.py)
// With BOARD_HOST set to a running Firestore emulator (see web/test_board.mjs) it also plays through the shared
// leaderboard on the built site: opening it by touch, tapping out a name, and a finished cycle arriving on the board.
//   BOARD_HOST=http://127.0.0.1:8787 node web/test_site.js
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
  // (each time it opens, the page asks whether there is a newer copy of the game: this test browser lets that one
  // question through even when told it is offline, where a phone without a connection simply gets no answer)
  { const late = asked.slice(before); res.offline.requestsThatReachedTheServer = late.filter((p) => p !== BASE + 'sw.js').length; res.offline.askedForANewerCopy = late.length - res.offline.requestsThatReachedTheServer; }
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

  // ---- the shared leaderboard (only with a stand-in for the scores service running)
  const BOARD = process.env.BOARD_HOST, PROJECT = process.env.BOARD_PROJECT || 'demo-ttt';
  let boardOk = true;
  if (BOARD) {
    const root = `projects/${PROJECT}/databases/(default)/documents`, tag = 'T' + String(Date.now()).slice(-6);
    const others = outside.length;
    for (const [who, viewport] of [['sideways', { width: 892, height: 412 }], ['upright', { width: 412, height: 892 }]]) {
      const c = await open(viewport), page = c.page, name = (who === 'upright' ? 'U' : 'S') + tag;
      await page.goto(`${url}?boardproject=${PROJECT}&boardhost=${encodeURIComponent(BOARD)}&seed=7`); await ready(page);
      await page.evaluate(() => { const g = window.__G; g.meta.name = ''; g.meta.mine = []; });
      // a finger on a point of the game's picture: on an upright phone the picture is turned, so the finger lands elsewhere
      const tap = async (x, y) => { const p = await page.evaluate(([x, y]) => (window.__G.sideways ? [window.innerWidth - y, x] : [x, y]), [x, y]); await page.touchscreen.tap(p[0], p[1]); await page.waitForTimeout(140); };
      const item = (i) => page.evaluate((i) => { const m = window.__G.menus, it = m.items[i < 0 ? m.items.length + i : i]; return [it.x + it.w / 2, it.y + it.h / 2]; }, i);
      await page.waitForTimeout(700);
      await tap(...await item(2)); // the title's LEADERBOARD button
      await page.waitForFunction(() => window.__G.board.status === 'ready', null, { timeout: 20000 });
      const r = { opened: await page.evaluate(() => window.__G.menus.kind), state: await page.evaluate(() => window.__G.state) };
      await page.waitForTimeout(400); await page.screenshot({ path: path.join(outDir, `5_board_${who}.png`) });
      await tap(...await item(1)); await page.waitForTimeout(500); // SET YOUR NAME (after CLOSE)
      r.nameScreen = await page.evaluate(() => window.__G.menus.kind);
      const order = '1234567890QWERTYUIOPASDFGHJKLZXCVBNM';
      for (const ch of name) await tap(...await item(order.indexOf(ch)));
      await page.screenshot({ path: path.join(outDir, `6_name_${who}.png`) });
      r.typed = await page.evaluate(() => window.__G.menus.data.text);
      await tap(...await item(-2)); await page.waitForTimeout(400); // DONE
      r.name = await page.evaluate(() => window.__G.meta.name);
      // a short cycle: some points, then a fall (the game's own functions, so that the test does not depend on a fight)
      await page.evaluate(() => { const g = window.__G; g.menus.back(); g.begin(); });
      await page.waitForTimeout(600);
      const total = await page.evaluate((who) => { const g = window.__G; g.addScore(who === 'upright' ? 2468 : 4680); const p = g.player; p.invuln = 0; p.hp = 1; p.takeHit(50, 1, {}); return g.run.result.total; }, who);
      await page.waitForFunction(() => window.__G.menus.kind === 'dead' && window.__G.board.sent === 'sent' && window.__G.board.rank > 0, null, { timeout: 30000 });
      await page.waitForTimeout(700); await page.screenshot({ path: path.join(outDir, `7_end_${who}.png`) });
      r.sent = await page.evaluate(() => ({ sent: window.__G.board.sent, rank: window.__G.board.rank, of: window.__G.board.count }));
      const held = await (await fetch(`${BOARD}/v1/${root}/scores/${name}`)).json();
      r.onTheBoard = !!held.fields && +held.fields.total.integerValue === total && held.fields.name.stringValue === name;
      res['board_' + who] = r;
      boardOk = boardOk && r.opened === 'board' && r.state === 'title' && r.nameScreen === 'name' && r.typed === name && r.name === name && r.sent.sent === 'sent' && r.onTheBoard;
      await c.ctx.close();
    }
    // (what went to the stand-in is not an outside request in the sense checked below)
    for (let i = outside.length - 1; i >= others; i--) if (outside[i].startsWith(BOARD)) outside.splice(i, 1);
  }
  res.outsideRequests = outside; res.errors = errors;
  console.log(JSON.stringify(res, null, 1));
  await browser.close(); server.close();
  const ok = !errors.length && !outside.length && res.worker.active && res.worker.stored === res.expectedStored && res.offline.state === 'play' && res.offline.progressKept && res.offline.requestsThatReachedTheServer === 0 && res.upright.sideways && res.upright.afterTap === 'play' && res.fonts.every(Boolean) && boardOk;
  console.log(ok ? 'SITE TEST PASS' : 'SITE TEST FAIL'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('TEST FAILED TO RUN', e); process.exit(2); });
