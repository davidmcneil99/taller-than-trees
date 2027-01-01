// The quieter states of the leaderboard: reading, unreachable, empty, a short board, and the device-only board.
module.exports = async (page, { out, args }) => {
  const shot = async (tag) => { await page.evaluate(() => window.__G.render()); await page.screenshot({ path: out.replace(/\.png$/, `_${tag}.png`) }); };
  const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  const mode = args.mode || 'shared';
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.stepN(200); });
  if (mode === 'local') {
    await page.evaluate(() => { const g = window.__G; g.meta.name = ''; g.meta.mine = []; g.meta.bestScore = 0; g.menus.go('board'); g.stepN(20); });
    await shot('local_empty');
    await page.evaluate(() => { const g = window.__G; g.menus.back(); g.stepN(4); g.begin(); g.stepN(30); g.addScore(3350); g.run.kills = 12; g.run.time = 140; g.run.bestCombo = 14; const p = g.player; p.invuln = 0; p.hp = 1; p.takeHit(50, 1, {}); g.stepN(300); });
    await shot('local_fell');
    await page.evaluate(() => { const g = window.__G; const day = 864e5, now = Date.now(); g.meta.mine = [{ t: 14020, s: [4000, 5000, 5020], r: 3, c: 1, at: now - 2 * day }, { t: 9340, s: [4100, 5240, 0], r: 1, c: 1, at: now - 9 * day }, { t: 6890, s: [5200, 1690, 0], r: 1, c: 2, at: now - day }, { t: 1675, s: [1675, 0, 0], r: 0, c: 1, at: now }]; g.menus.go('board'); g.stepN(20); });
    await shot('local_board');
    console.log('STATES ' + JSON.stringify({ on: await page.evaluate(() => window.__G.board.on), errors }));
    return;
  }
  // unreachable: the board's address answers nothing
  await page.evaluate(() => { const g = window.__G; g.board.cfg.host = 'http://127.0.0.1:9'; g.board.rows = null; g.board.count = 0; g.menus.go('board'); g.stepN(5); });
  await shot('loading');
  await page.waitForFunction(() => window.__G.board.status === 'error', null, { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => window.__G.stepN(10)); await shot('error');
  await page.evaluate((h) => { const g = window.__G; g.board.cfg.host = h; g.menus.back(); g.stepN(3); g.menus.go('board'); g.stepN(3); }, args.host || 'http://127.0.0.1:8787');
  await page.waitForFunction(() => window.__G.board.status === 'ready', null, { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => window.__G.stepN(10)); await shot('ready');
  console.log('STATES ' + JSON.stringify({ rows: await page.evaluate(() => (window.__G.board.rows || []).length), errors }));
};
