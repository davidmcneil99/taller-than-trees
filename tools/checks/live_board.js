// The built site, in a real browser, against the real board: read it, post the checking row from the page, remove it.
// It leaves nothing on the board: the row it posts is the one the rules let anyone remove, and it removes it.
//   node tools/checks/live_board.js [folder for pictures]
//   (serve the project first: node tools/serve.js 8133; the site must be built with "board" set in web/site.json)
const { chromium } = require('playwright');
(async () => {
  require('fs').mkdirSync(process.argv[2] || 'shots', { recursive: true });
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 892, height: 412 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const page = await ctx.newPage();
  const errors = [], asked = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 200))); page.on('console', (m) => { if (m.type() === 'error' && !/GPU stall/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost')) asked.push(r.method() + ' ' + r.url().replace(/^https:\/\/firestore\.googleapis\.com\/v1\/projects\/[^/]+\/databases\/\(default\)\/documents/, '...').slice(0, 80)); });
  await page.goto('http://localhost:8133/docs/index.html?seed=7&mute=1&q=0'); await page.waitForFunction(() => window.__G && window.__G.ready, null, { timeout: 90000 }); await page.waitForTimeout(700);
  const res = {};
  res.config = await page.evaluate(() => ({ on: window.__G.board.on, project: window.__G.board.cfg && window.__G.board.cfg.project, host: window.__G.board.cfg && window.__G.board.cfg.host }));
  res.requestsAtLoad = asked.length;
  // open the leaderboard by touch
  const it = await page.evaluate(() => { const g = window.__G; const b = g.menus.items[2]; return [b.x + b.w / 2, b.y + b.h / 2]; });
  await page.touchscreen.tap(it[0], it[1]);
  await page.waitForFunction(() => window.__G.board.status === 'ready' || window.__G.board.status === 'error', null, { timeout: 20000 });
  res.board = await page.evaluate(() => ({ menu: window.__G.menus.kind, status: window.__G.board.status, rows: (window.__G.board.rows || []).length, count: window.__G.board.count }));
  await page.waitForTimeout(500); await page.screenshot({ path: (process.argv[2] || 'shots') + '/live_board.png' });
  // post the checking row with the game's own code from inside the page (a browser's cross-site request), then remove it
  res.post = await page.evaluate(async () => { const b = window.__G.board; await b.post({ name: 'ZZ PROBE', total: 1, s: [1, 0, 0], reached: 0, cycle: 1 }); return { sent: b.sent, rank: b.rank, count: b.count }; });
  res.removed = await page.evaluate(async () => { const b = window.__G.board; const r = await b.call(':commit', { writes: [{ delete: `${b.root()}/scores/ZZ PROBE` }] }); const after = await b.held('ZZ PROBE'); return { status: r.status, gone: after.ok && !after.row }; });
  res.asked = asked; res.errors = errors;
  console.log(JSON.stringify(res, null, 1));
  // (the last look, for the row that has just been removed, is answered "not found", and the browser notes that in its console: expected)
  const real = errors.filter((e) => !/status of 404/.test(e));
  const ok = res.config.on && res.requestsAtLoad === 0 && res.board.status === 'ready' && res.post.sent === 'sent' && res.removed.status === 200 && res.removed.gone && !real.length;
  console.log(ok ? 'LIVE BOARD IN A BROWSER: PASS' : 'LIVE BOARD IN A BROWSER: FAIL');
  await browser.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAILED TO RUN', e); process.exit(2); });
