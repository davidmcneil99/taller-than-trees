module.exports = async (page, { out, args }) => {
  const r = await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0;
    const p = g.player; const log = [];
    // put the player near the first hyena
    const h = g.enemies.find((e) => e.kind === 'hyena');
    p.x = h.x - 260; p.y = h.y; 
    let last = '';
    for (let i = 0; i < 120 * 8; i++) {
      g.stepN(1);
      const s = `${h.state}`;
      if (s !== last) { log.push(`${(i / 120).toFixed(2)} ${s} dx=${(h.x - p.x) | 0} hp=${p.hp | 0} hvx=${h.vx | 0} edge=${h.edgeAhead(h.facing)} wall=${h.wallAhead(h.facing)}`); last = s; }
    }
    // now test jab hits: stand next to it and jab
    p.hp = 100; p.invuln = 0; p.x = h.x - 95; p.facing = 1; h.set('idle'); h.cool = 99;
    const hp0 = h.hp;
    for (let k = 0; k < 3; k++) { g.input.inject('attack'); g.input.attackHeld = false; g.stepN(18); }
    g.stepN(60);
    log.push(`after 3 jabs: hyena hp ${hp0} -> ${h.hp} dead=${h.dead} crownY=${(g.player.rig.kinCrown.y - p.y) | 0}`);
    return log;
  });
  console.log(r.join('\n'));
  await page.evaluate(() => window.__G.render());
  await page.screenshot({ path: out });
};
