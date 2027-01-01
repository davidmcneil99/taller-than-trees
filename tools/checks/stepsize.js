// The game now steps by the display's own frame time (one step at 90 or 120 Hz, two at 60). Does it play the same
// at each step size? Jump height, double jump, run speed, dash length, a timed string, a launch, a fall onto a ledge.
module.exports = async (page, { out }) => {
  const res = await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0; if (g.state === 'title') g.begin();
    const p = g.player, inp = g.input, E = window.__ENEMY, o = {};
    const X0 = 40 * 32;
    for (const [name, h] of [['144 Hz', 1 / 144], ['120 Hz', 1 / 120], ['90 Hz', 1 / 90], ['80 fps', 1 / 80], ['60 Hz (2 steps)', 1 / 120]]) {
      const step = (secs, fn) => { const n = Math.round(secs / h); for (let i = 0; i < n; i++) { if (fn) fn(i * h); inp.poll(); g.step(h); inp.consume(); } };
      const reset = () => { g.enemies.forEach((e) => { e.dead = true; }); g.projectiles.length = 0; inp.down.clear(); inp.attackHeld = false; step(0.3); p.x = X0; p.vx = 0; p.vy = 0; p.hp = p.maxHp; p.stamina = p.maxStamina; step(0.6); };
      const r = {};
      reset(); const y0 = p.y; let top = y0; inp.edges.jump = true; inp.jumpHeld = true; step(1.2, () => { inp.jumpHeld = true; top = Math.min(top, p.y); }); r.jump = Math.round(y0 - top);
      reset(); top = p.y; inp.edges.jump = true; step(0.33, () => { inp.jumpHeld = true; top = Math.min(top, p.y); }); inp.edges.jump = true; step(1.4, () => { inp.jumpHeld = true; top = Math.min(top, p.y); }); r.doubleJump = Math.round(y0 - top);
      reset(); const x0 = p.x; step(1.0, () => { inp.down.add('right'); }); r.runIn1s = Math.round(p.x - x0);
      reset(); p.facing = 1; const x1 = p.x; inp.inject('dash', 1); step(0.6); r.dash = Math.round(p.x - x1);
      reset(); g.meta.tech = Object.assign({}, g.meta.tech, { sweep: 1 }); const moves = []; const see = () => { if (p.move && moves[moves.length - 1] !== p.move.id) moves.push(p.move.id); };
      inp.inject('attack'); inp.attackHeld = false; step(0.36, see); inp.inject('attack'); inp.attackHeld = false; step(0.5, see); r.tapWaitTap = moves.join('>');
      reset(); const hy = new E.hyena(g, p.x + 70, p.y); g.enemies.push(hy); hy.cool = 99; hy.state = 'idle'; const hy0 = hy.y; let ht = hy0; hy.react({ tag: 'launch', kx: 40, ky: -780, dmg: 0 }, 1); let air = 0; step(1.6, () => { hy.cool = 99; ht = Math.min(ht, hy.y); if (!hy.grounded) air += h; }); r.launch = Math.round(hy0 - ht); r.launchAir = +air.toFixed(2);
      o[name] = r;
    }
    return o;
  });
  for (const [k, v] of Object.entries(res)) console.log('STEPSIZE ' + k.padEnd(18) + JSON.stringify(v));
};
