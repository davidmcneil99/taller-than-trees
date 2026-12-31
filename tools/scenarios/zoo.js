// Look-dev: line the machines up in front of the hero. --kinds hyena,drone,warden,tusker,scarab  --n steps
module.exports = async (page, { out, args }) => {
  const kinds = (args.kinds || 'hyena,drone,warden,tusker,scarab').split(',');
  const res = await page.evaluate(async ([kinds, n]) => {
    const g = window.__G, E = window.__ENEMY, p = g.player;
    g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null;
    g.stepN(30);
    g.enemies.length = 0;
    const made = [];
    kinds.forEach((k, i) => { const C = E[k]; if (!C) return; const en = new C(g, p.x + 150 + i * 105, p.y); en.facing = -1; g.enemies.push(en); made.push(k); });
    p.takeHit = () => false;
    g.stepN(n); g.render();
    return made.join(',') + ' states ' + g.enemies.map((e) => e.state).join(',');
  }, [kinds, +args.n || 2]);
  console.log(res);
  await page.screenshot({ path: out });
};
