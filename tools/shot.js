// Screenshot / scripted play harness.
// node tools/shot.js --url "?sheet=jab1" --out shots/x.png [--w 1280 --h 720 --dpr 1 --mobile --script tools/scenarios/foo.js --wait 500]
const { chromium } = require('playwright');
const path = require('path');
const args = {};
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) { const k = a.slice(2); const v = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true; args[k] = v; } }
(async () => {
  const w = +args.w || 1280, h = +args.h || 720;
  const browser = await chromium.launch({ args: args.nogl ? ['--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'] : ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); // --nogl: a browser with no WebGL at all
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +args.dpr || 1, hasTouch: !!args.mobile, isMobile: !!args.mobile });
  const page = await ctx.newPage();
  page.setDefaultTimeout(+args.timeout || 300000); // a 4K frame on the software renderer can take longer than the usual half minute
  // The page loads Three.js from the CDN the artifact is allowed to use. This machine cannot reach that host, so
  // the same files are served from the copy that npm installed: the page under test is byte-for-byte the one published.
  const fs = require('fs');
  await page.route('https://cdn.jsdelivr.net/npm/three@0.188.0/**', (route) => {
    if (args.nocdn) return route.abort(); // --nocdn: the engine download fails
    const rel = route.request().url().split('/npm/three@0.188.0/')[1].split('?')[0];
    const file = path.resolve(__dirname, '..', 'node_modules', 'three', rel);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: 'not found: ' + rel });
    route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(file) });
  });
  const logs = [];
  page.on('console', (m) => { const t = m.text(); if (!/Failed to load resource/.test(t)) logs.push(`[${m.type()}] ${t}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
  const base = args.base || 'http://localhost:8133/';
  await page.goto(base + (args.url || ''), { waitUntil: 'load' });
  await page.waitForTimeout(+args.wait || 400);
  const out = args.out || 'shots/out.png';
  if (args.script) {
    const fn = require(path.resolve(args.script));
    await fn(page, { out, args, shot: async (name) => { await page.screenshot({ path: name }); } });
  } else {
    await page.screenshot({ path: out });
  }
  if (logs.length) console.log(logs.slice(0, 30).join('\n'));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
