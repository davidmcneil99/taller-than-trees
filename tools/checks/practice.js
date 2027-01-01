// Practice-the-boss flow: title -> practice -> win -> spar again -> death -> leave -> title; nothing banked.
module.exports = async (page, { out }) => {
  const base = out.replace(/\.png$/, '');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: base + '_title.png' });
  const r = await page.evaluate(() => {
    const g = window.__G, log = []; g.manual = true;
    const act = (n) => { for (let i = 0; i < n; i++) { g.stepN(1); } };
    const m0 = JSON.stringify({ seeds: g.meta.seeds, wins: g.meta.wins, best: g.meta.best, runs: g.meta.runs });
    g.menus.draw(g.ctx);
    const labels = g.menus.items.length;
    // press the second button on the title, as a pointer would
    const it = g.menus.items[1]; g.pointerDown(it.x + it.w / 2, it.y + it.h / 2);
    act(40); g.render();
    const p = g.player;
    log.push(`title items ${labels}; after practice: state ${g.state} depth ${g.run.depth} practice ${g.run.practice} boss ${!!g.boss} teachings ${Object.keys(p.perks).filter((k) => p.perks[k]).join(',')} hp ${p.hp}/${p.maxHp}`);
    const b = g.boss; b.hp = 1; p.takeHit = () => false;
    g.run.seeds = 7;
    g.damageEnemy(b, { dmg: 50, kx: 10, ky: 0, stop: 0.01, shake: 0.1, tag: 'heavy' }, 1, b.x, b.cy, false); act(900); g.render(); g.menus.draw(g.ctx);
    log.push(`boss down: state ${g.state} menu ${g.menus.kind} win ${g.menus.data && g.menus.data.win} buttons ${g.menus.items.length} meta ${JSON.stringify({ seeds: g.meta.seeds, wins: g.meta.wins, best: g.meta.best, runs: g.meta.runs })} (before ${m0})`);
    return log;
  });
  for (const l of r) console.log(l);
  await page.evaluate(() => { const g = window.__G; g.render(); });
  await page.screenshot({ path: base + '_won.png' });
  const r2 = await page.evaluate(() => {
    const g = window.__G, log = []; const act = (n) => { for (let i = 0; i < n; i++) g.stepN(1); };
    const n = g.menus.items.length; g.menus.items[n - 2].fn(); act(40);
    log.push(`spar again: state ${g.state} depth ${g.run.depth} practice ${g.run.practice} boss hp ${g.boss && g.boss.hp} hero hp ${g.player.hp}`);
    g.player.invuln = 0; g.player.takeHit(9999, 1); act(500); g.render(); g.menus.draw(g.ctx);
    log.push(`death: state ${g.state} menu ${g.menus.kind} win ${g.menus.data && g.menus.data.win} buttons ${g.menus.items.length}`);
    const k = g.menus.items.length; g.menus.items[k - 1].fn(); act(20); g.render(); g.menus.draw(g.ctx);
    log.push(`leave: state ${g.state} menu ${g.menus.kind} depth ${g.run.depth} practice ${g.run.practice} meta ${JSON.stringify({ seeds: g.meta.seeds, wins: g.meta.wins, best: g.meta.best, runs: g.meta.runs })} errors ${g.errors || 0}`);
    g.begin(); act(40);
    log.push(`begin a real run: state ${g.state} depth ${g.run.depth} practice ${g.run.practice} biome ${g.level.biome}`);
    return log;
  });
  for (const l of r2) console.log(l);
};
