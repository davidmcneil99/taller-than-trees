// A shot is turned back three ways; a second later nothing of it may be left on screen (line, ring, flash, 3D shot).
module.exports = async (page, { out }) => {
  const log = await page.evaluate(() => {
    const g = window.__G; g.manual = true; if (g.state === 'title') g.begin(); g.stepN(40); g.hud.toast = null; g.level.signs = null;
    const p = g.player, E = window.__ENEMY, inp = g.input, res = [];
    const left = () => ({ beams: g.fx.beams.length, rings: g.fx.rings.length, flashes: g.fx.flashes.length, streaks: g.fx.streaks.length, shots3d: g.actors3d.shots.size, projectiles: g.projectiles.length });
    const run = (name, timed, weakDrone) => {
      g.enemies.forEach((e) => { e.dead = true; }); g.projectiles.length = 0; inp.attackHeld = false; inp.down.clear(); g.stepN(30);
      p.x = 40 * 32; p.vx = 0; p.hp = p.maxHp; for (let i = 0; i < 40; i++) { inp.down.clear(); g.stepN(2); }
      p.facing = 1; p.invuln = 0;
      const dr = new E.drone(g, p.x + 260, p.y); g.enemies.push(dr); dr.cool = 99; if (weakDrone) dr.hp = 5;
      inp.inject('attack'); inp.attackHeld = true; g.stepN(20); inp.down.add('left'); g.stepN(timed ? 5 : 70);
      const pr = g.spawnProjectile(p.x + 84, p.y - 52, -430, 0, 9, { src: dr });
      let turnedAt = -1; for (let i = 0; i < 60 && !pr.reflected && !pr.dead; i++) { g.stepN(1); dr.cool = 99; if (pr.reflected) turnedAt = i; }
      g.render();
      const atTurn = left();
      inp.attackHeld = false; inp.down.clear();
      for (let i = 0; i < 150; i++) { g.stepN(1); dr.cool = 99; }
      g.render();
      res.push({ name, reflected: pr.reflected, blockT: +p.blockT.toFixed(2), droneDead: dr.dead, atTurn, after: left() });
    };
    run('timed guard', true, false); run('plain guard', false, false); run('timed guard, shot kills the drone', true, true);
    return res;
  });
  for (const r of log) console.log('BEAM ' + JSON.stringify(r));
  const ok = log.every((r) => r.reflected && r.after.beams === 0 && r.after.rings === 0 && r.after.flashes === 0 && r.after.streaks === 0 && r.after.shots3d === r.after.projectiles);
  console.log('BEAM ' + (ok ? 'PASS' : 'FAIL'));
  await page.screenshot({ path: out });
};
