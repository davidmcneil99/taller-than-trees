// Exercises the guard, the jump whips and the whirling neck, and photographs each.
module.exports = async (page, { out, args }) => {
  const shot = (tag) => page.screenshot({ path: out.replace(/\.png$/, `_${tag}.png`) });
  const res = {};
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.begin(); g.stepN(60); g.hud.toast = null; const p = g.player; p.x = 20 * 32; g.enemies.forEach((e) => { if (Math.abs(e.x - p.x) < 900) e.dead = true; }); g.stepN(30); });
  // ---- gating: tap, pause, tap. With nothing learned this must not be a sweep.
  res.sweep = await page.evaluate(() => { const g = window.__G, p = g.player, inp = g.input; const ids = [];
    inp.inject('attack'); inp.attackHeld = false; g.stepN(2); ids.push(p.move && p.move.id); g.stepN(62); inp.inject('attack'); inp.attackHeld = false; g.stepN(4); ids.push(p.move && p.move.id); g.stepN(120); return ids; });
  // ---- hold: with nothing learned this must not coil
  res.hold = await page.evaluate(() => { const g = window.__G, p = g.player, inp = g.input; inp.inject('attack'); inp.attackHeld = true; g.stepN(60); const st = p.state; inp.inject('attackUp'); g.stepN(40); return st; });
  // ---- guard: strike held, then away from the facing; a hyena bites and is turned or stopped
  res.guard = await page.evaluate(() => { const g = window.__G, p = g.player, inp = g.input; p.facing = 1; const E = window.__ENEMY.hyena; const en = new E(g, p.x + 150, p.y); g.enemies.push(en);
    inp.inject('attack'); inp.attackHeld = true; g.stepN(20); inp.down.add('left'); g.stepN(8); const st0 = p.state, hp0 = p.hp; let blocked = 0; const ob = g.onBlock.bind(g); g.onBlock = (...a) => { blocked++; ob(...a); };
    for (let i = 0; i < 700 && !blocked; i++) g.stepN(1);
    g.render(); return { state0: st0, facing: p.facing, blocked, hp0, hp: p.hp, en: en.state }; });
  await shot('guard');
  await page.evaluate(() => { const g = window.__G, inp = g.input; inp.down.clear(); inp.inject('attackUp'); g.enemies.forEach((e) => { e.dead = true; }); g.stepN(60); });
  // ---- jumps: each one taken in the air whips the neck
  res.jumps = await page.evaluate(() => { const g = window.__G, p = g.player, inp = g.input; const o = { max: p.maxAirJumps, y0: Math.round(p.y) };
    inp.inject('jump'); inp.down.add('up'); g.stepN(26); inp.inject('jump'); g.stepN(14); g.render(); o.whip1 = [p.whipN, +p.whipT.toFixed(2), Math.round(p.rig.pose.az)]; return o; });
  await shot('whip1');
  res.jumps2 = await page.evaluate(() => { const g = window.__G, p = g.player, inp = g.input; g.stepN(14); inp.inject('jump'); g.stepN(16); g.render(); return { whipN: p.whipN, az: Math.round(p.rig.pose.az), air: p.airJumps, y: Math.round(p.y) }; });
  await shot('whip2');
  // ---- the whirling neck (only if learned): press again and hold
  res.heli = await page.evaluate(() => { const g = window.__G, p = g.player, inp = g.input; g.stepN(20); inp.inject('jump'); g.stepN(4); const st = p.state; g.stepN(50); g.render(); return { state: st, y: Math.round(p.y), fuel: +p.heliFuel.toFixed(2), has: g.hasTech('heli') }; });
  await shot('heli1');
  res.heli2 = await page.evaluate(() => { const g = window.__G, p = g.player, inp = g.input; inp.down.add('right'); g.stepN(7); g.render(); return { y: Math.round(p.y), state: p.state }; });
  await shot('heli2');
  res.heli3 = await page.evaluate(() => { const g = window.__G, p = g.player, inp = g.input; g.stepN(260); const top = Math.round(p.y), st = p.state; inp.down.clear(); g.stepN(300); return { top, state: st, end: p.state, y: Math.round(p.y), fuel: +p.heliFuel.toFixed(2), grounded: p.grounded }; });
  console.log(JSON.stringify(res));
};
