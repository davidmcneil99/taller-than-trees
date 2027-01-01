// Every leaderboard screen, with the local emulator standing in for the shared board. Drives the real flows:
// taps on the title's button, typed and tapped names, falls, a win, the first score with no name.
module.exports = async (page, { out, args }) => {
  const shot = async (tag) => { await page.evaluate((t) => { if (t) window.__G.input.touchMode = true; window.__G.render(); }, !!args.touchlook); await page.screenshot({ path: out.replace(/\.png$/, `_${tag}.png`) }); };
  const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  const log = {};
  const tapItem = (label) => page.evaluate((label) => { const g = window.__G; g.render(); const m = g.menus; const names = []; let hit = null;
    // find the region by drawing position: buttons register regions in order; match through a probe of labels kept on items
    for (const it of m.items) names.push(it.label || '');
    return names; }, label);
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.meta.name = ''; g.meta.mine = []; g.meta.bestScore = 0; g.stepN(260); });
  await shot('1_title');
  // a tap on the title's LEADERBOARD button opens the board (and does not begin the game)
  const lb = await page.evaluate(() => { const g = window.__G; g.render(); const it = g.menus.items[2]; return { x: it.x + it.w / 2, y: it.y + it.h / 2 }; });
  await page.evaluate(({ x, y }) => { const g = window.__G; g.render(); g.pointerDown(x, y); g.stepN(3); }, lb);
  log.titleTap = await page.evaluate(() => ({ kind: window.__G.menus.kind, state: window.__G.state }));
  await page.waitForFunction(() => window.__G.board.status === 'ready' || window.__G.board.status === 'error', null, { timeout: 15000 });
  log.board = await page.evaluate(() => { const g = window.__G; g.stepN(30); return { status: g.board.status, rows: (g.board.rows || []).length, count: g.board.count, on: g.board.on }; });
  await shot('2_board');
  // the next page, by its button (the last item)
  await page.evaluate(() => { const g = window.__G; g.render(); const it = g.menus.items[g.menus.items.length - 1]; g.pointerDown(it.x + it.w / 2, it.y + it.h / 2); g.stepN(5); });
  await shot('2b_board_page2');
  // the name: typed on a keyboard, then finished with Enter
  await page.evaluate(() => { const g = window.__G; g.render(); const it = g.menus.items[1]; g.pointerDown(it.x + it.w / 2, it.y + it.h / 2); g.stepN(40); });
  log.nameOpen = await page.evaluate(() => window.__G.menus.kind);
  await shot('3_name_empty');
  for (const ch of ['d', 'a', 'v', 'e', 'x', 'Backspace']) await page.keyboard.press(ch);
  await page.evaluate(() => window.__G.stepN(10));
  await shot('3b_name');
  await page.keyboard.press('Enter');
  log.name = await page.evaluate(() => { const g = window.__G; g.stepN(10); return { name: g.meta.name, kind: g.menus.kind, state: g.state }; });
  // back to the title with Enter on BACK: the title must not begin the game by the same press
  await page.evaluate(() => { const g = window.__G; g.render(); g.menus.sel = 0; });
  await page.keyboard.press('Enter');
  log.backToTitle = await page.evaluate(() => { const g = window.__G; g.stepN(3); return { kind: g.menus.kind, state: g.state }; });
  // a run that banks the first stage and falls in the second
  await page.evaluate(() => { const g = window.__G; g.begin(); g.stepN(40); g.hud.toast = null;
    window.__exit = () => { const p = g.player; g.enemies.length = 0; p.x = g.level.exit.x; p.y = g.level.exit.y; p.vx = 0; p.vy = 0; let n = 0; while (g.state === 'play' && n++ < 200) g.stepN(1); };
    window.__rest = () => { let n = 0; while (g.state !== 'rest' && n++ < 600) g.stepN(1); return n; };
    g.addScore(4380); g.run.kills = 19; g.run.bestCombo = 23; g.run.time = 188; g.stepN(4); g.render(); });
  await shot('4a_at_risk');
  await page.evaluate(() => { const g = window.__G; window.__exit(); g.stepN(100); });
  await shot('4_banked');
  log.bankedSteps = await page.evaluate(() => window.__rest());
  await page.evaluate(() => { const g = window.__G; g.leaveRest(); g.stepN(40); g.addScore(3120); g.run.kills = 31; g.run.time = 342; const p = g.player; p.invuln = 0; p.hp = 1; p.takeHit(50, 1, {}); g.stepN(260); });
  await page.waitForFunction(() => (window.__G.board.sent === 'sent' || window.__G.board.sent === 'kept') && window.__G.board.rank > 0, null, { timeout: 15000 }).catch(() => {});
  log.post = await page.evaluate(() => { const g = window.__G; g.stepN(60); return { sent: g.board.sent, rank: g.board.rank, count: g.board.count, best: g.board.best, menu: g.menus.kind, total: g.run.result.total }; });
  await shot('5_fell');
  await page.evaluate(() => { const g = window.__G; g.menus.go('board'); g.stepN(3); });
  await page.waitForFunction(() => window.__G.board.status === 'ready', null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => window.__G.stepN(30));
  await shot('6_board_mine');
  // a worse cycle next: the board keeps the better one
  await page.evaluate(() => { const g = window.__G; g.menus.back(); g.stepN(5); g.restart(false); g.stepN(30); g.hud.toast = null; g.addScore(2200); g.run.kills = 8; g.run.time = 80; g.run.bestCombo = 9; const p = g.player; p.invuln = 0; p.hp = 1; p.takeHit(50, 1, {}); g.stepN(260); });
  await page.waitForFunction(() => window.__G.board.sent === 'kept' && window.__G.board.rank > 0, null, { timeout: 15000 }).catch(() => {});
  log.kept = await page.evaluate(() => { const g = window.__G; g.stepN(30); return { sent: g.board.sent, rank: g.board.rank, best: g.board.best, total: g.run.result.total }; });
  await shot('6b_fell_kept');
  // a whole cycle won
  await page.evaluate(() => { const g = window.__G; g.restart(false); g.stepN(30); g.hud.toast = null;
    g.addScore(5240); window.__exit(); window.__rest(); g.leaveRest(); g.stepN(30); g.addScore(6310); window.__exit(); window.__rest(); g.leaveRest(); g.stepN(40);
    g.run.kills = 52; g.run.bestCombo = 41; g.run.time = 655; const b = g.boss; g.addScore(1480); b.hp = 1; g.damageEnemy(b, { dmg: 50, kx: 10, ky: 0, stop: 0.01, shake: 0.1, tag: 'heavy' }, 1, b.x, b.cy, false); g.stepN(900); });
  await page.waitForFunction(() => window.__G.board.sent === 'sent' && window.__G.board.rank > 0 && window.__G.board.best === window.__G.run.result.total, null, { timeout: 15000 }).catch(() => {});
  log.won = await page.evaluate(() => { const g = window.__G; g.stepN(60); return { sent: g.board.sent, rank: g.board.rank, best: g.board.best, total: g.run.result.total }; });
  await shot('7_won');
  // a first score with no name yet: the offer to post it, taken by tapping the name out
  await page.evaluate(() => { const g = window.__G; g.restart(true); g.menus.close(); g.meta.name = ''; g.meta.mine = []; g.meta.bestScore = 0; g.newRun(11); g.state = 'play'; g.stepN(30); g.addScore(2460); g.run.kills = 9; g.run.time = 97; g.run.bestCombo = 12; const p = g.player; p.invuln = 0; p.hp = 1; p.takeHit(50, 1, {}); g.stepN(300); });
  await page.waitForFunction(() => window.__G.menus.data.would > 0, null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => window.__G.stepN(10));
  await shot('8_fell_no_name');
  log.offer = await page.evaluate(() => { const g = window.__G; g.render(); const m = g.menus; const it = m.items[m.items.length - 1]; g.pointerDown(it.x + it.w / 2, it.y + it.h / 2); g.stepN(40); g.render(); return { kind: m.kind, keys: m.items.length }; });
  // tap N, I, A on the drawn keys, then DONE
  const tapKey = (ch) => page.evaluate((ch) => { const g = window.__G; g.render(); const order = '1234567890QWERTYUIOPASDFGHJKLZXCVBNM'; const it = g.menus.items[order.indexOf(ch)]; g.pointerDown(it.x + it.w / 2, it.y + it.h / 2); g.stepN(4); }, ch);
  for (const ch of 'NEW1') await tapKey(ch);
  await shot('9_name_tapped');
  await page.evaluate(() => { const g = window.__G; g.render(); const it = g.menus.items[g.menus.items.length - 2]; g.pointerDown(it.x + it.w / 2, it.y + it.h / 2); g.stepN(5); });
  await page.waitForFunction(() => window.__G.board.sent === 'sent' && window.__G.board.rank > 0, null, { timeout: 15000 }).catch(() => {});
  log.tapped = await page.evaluate(() => { const g = window.__G; g.stepN(30); return { name: g.meta.name, kind: g.menus.kind, sent: g.board.sent, rank: g.board.rank, posted: g.run.result.posted }; });
  await shot('9b_fell_posted');
  console.log('BOARDUI ' + JSON.stringify({ ...log, errors }));
};
