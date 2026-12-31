// End-to-end flow check: chest -> talisman, exit -> the shade (teaching, supplies) -> the staff school (learn a
// technique, kept for good) -> next district, death -> granary -> restart with the technique kept, boss kill ->
// win -> shade and school again -> deeper. Along the way: a stage's points are banked at its gate, a fall ends the
// cycle with its score, and walking on after the boss starts a new one.
module.exports = async (page, { out }) => {
  const r = await page.evaluate(() => {
    const g = window.__G; g.manual = true; const log = [];
    const act = (n) => g.stepN(n);
    const draw = () => g.menus.draw(g.ctx), last = () => g.menus.items[g.menus.items.length - 1];
    const onward = () => g.menus.items[4]; // the end screen's main button: after the four granary cards
    g.meta.tech = {}; // a clean slate, whatever an earlier run left in storage
    g.begin(); act(20); log.push('begin -> ' + g.state + ' tech ' + JSON.stringify(g.meta.tech));
    const p = g.player;
    // chest
    const chest = g.props.find((q) => q.type === 'chest' && Math.abs(q.y - g.level.start.y) < 400) || g.props.find((q) => q.type === 'chest');
    if (chest) { p.x = chest.x - 90; p.y = chest.y; p.vy = 0; p.facing = 1; g.enemies.length = 0; act(5); g.input.inject('attack'); g.input.attackHeld = false; act(140); g.render(); log.push('chest -> menu ' + g.menus.kind + ' open=' + chest.open); const pw = p.power; draw(); g.menus.items[g.menus.sel].fn(); act(5); log.push('talisman power ' + pw.toFixed(2) + ' -> ' + p.power.toFixed(2) + ' menu=' + g.menus.kind); }
    // exit -> the shade
    g.enemies.length = 0; p.x = g.level.exit.x; p.y = g.level.exit.y; p.vx = 0; p.vy = 0; g.addScore(1500); act(80);
    { const hit = p.takeHit(9999, 1); log.push('at the gate (state ' + g.state + ') a blow that would kill does nothing: ' + (hit === false && !p.dead) + ', and the stage stays banked: ' + (g.run.banked.length === 1 && g.run.banked[0].pts === 2500)); }
    act(340); g.render();
    log.push('exit -> state ' + g.state + ' menu ' + g.menus.kind + ' tab ' + g.menus.data.tab + ' banked ' + JSON.stringify(g.run.banked) + ' score ' + g.run.score);
    draw(); log.push('an ordinary gate: teaching free=' + g.menus.data.free + ' price ' + g.menus.data.price + ', walk on locked: ' + last().disabled);
    g.run.cowries = 20; draw(); g.menus.items[2].fn(); log.push('teaching refused without the cowries: ' + (Object.keys(p.perks).length === 0));
    g.run.cowries = 600; draw(); g.menus.items[2].fn(); act(3); g.render(); log.push('bought teaching: ' + Object.keys(p.perks).join(',') + ' cowries ' + g.run.cowries);
    draw(); const hp0 = p.maxHp; g.menus.items[7].fn(); log.push('bought root bead: maxHp ' + hp0 + ' -> ' + p.maxHp + ' cowries ' + g.run.cowries);
    draw(); last().fn(); draw(); log.push('main button -> tab ' + g.menus.data.tab + ' state ' + g.state);
    // the staff school: sweep is item 2 + 2 (after the two tabs)
    const c0 = g.run.cowries; g.menus.items[4].fn(); draw(); log.push('learned sweep: ' + !!g.meta.tech.sweep + ' cowries ' + c0 + ' -> ' + g.run.cowries);
    g.menus.items[13].fn(); draw(); log.push('whirling neck without the third jump: ' + !!g.meta.tech.heli);
    g.menus.items[12].fn(); draw(); log.push('learned third jump: ' + !!g.meta.tech.triple + ' air jumps ' + p.maxAirJumps + ' cowries ' + g.run.cowries);
    last().fn(); draw(); const asked = !!g.menus.data.confirm; last().fn(); log.push('walk on asks first: ' + asked + ', an answer given at once is ignored: ' + (g.state === 'rest'));
    act(60); draw(); g.menus.items[0].fn(); draw(); log.push('"not yet" goes back to the stop: ' + (!g.menus.data.confirm && g.state === 'rest'));
    last().fn(); act(60); draw(); last().fn(); act(30); g.render();
    log.push('walk on -> state ' + g.state + ' depth ' + g.run.depth + ' biome ' + g.level.biome + ' flasks ' + p.flasks);
    // the learned sweep works: tap, wait, tap
    g.enemies.length = 0; act(10); g.input.inject('attack'); g.input.attackHeld = false; act(2); const m1 = p.move && p.move.id; act(62); g.input.inject('attack'); g.input.attackHeld = false; act(4); log.push('tap, wait, tap -> ' + m1 + ', ' + (p.move && p.move.id)); act(140);
    // death
    g.run.seeds = 14; p.invuln = 0; p.takeHit(9999, 1); act(400); g.render();
    log.push('death -> state ' + g.state + ' menu ' + g.menus.kind + ' seeds banked ' + g.meta.seeds + ' cycle ' + JSON.stringify(g.run.result && { total: g.run.result.total, reached: g.run.result.reached, stages: g.run.result.stages.map((q) => (q ? q.pts : null)) }));
    draw(); g.menus.items[1].fn(); log.push('granary buy hp: up=' + JSON.stringify(g.meta.up) + ' seeds ' + g.meta.seeds);
    draw(); onward().fn(); act(30); g.render();
    log.push('rise -> state ' + g.state + ' depth ' + g.run.depth + ' maxHp ' + g.player.maxHp + ' cowries ' + g.run.cowries + ' kept ' + Object.keys(g.meta.tech).join(',') + ' air jumps ' + g.player.maxAirJumps + ' score ' + g.run.score);
    // boss win
    g.run.depth = 2; g.loadLevel(); act(30); const b = g.boss; log.push('boss level: boss=' + !!b + ' hp=' + (b && b.hp));
    b.hp = 1; g.damageEnemy(b, { dmg: 50, kx: 10, ky: 0, stop: 0.01, shake: 0.1, tag: 'heavy' }, 1, b.x, b.cy, false); act(900); g.render();
    log.push('boss dead -> state ' + g.state + ' menu ' + g.menus.kind + ' win=' + (g.menus.data && g.menus.data.win) + ' wins=' + g.meta.wins + ' cycle won=' + (g.run.result && g.run.result.won) + ' total ' + (g.run.result && g.run.result.total));
    draw(); onward().fn(); act(5); g.render(); draw();
    log.push('after the win -> state ' + g.state + ' menu ' + g.menus.kind + ' tab ' + (g.menus.data && g.menus.data.tab) + ' teaching free=' + (g.menus.data && g.menus.data.free) + ' walk on locked until taken: ' + last().disabled + ' score ' + g.run.score);
    g.menus.items[2].fn(); draw(); last().fn(); draw(); last().fn(); act(60); draw(); last().fn(); act(30); g.render();
    log.push('walk on deeper -> depth ' + g.run.depth + ' biome ' + g.level.biome + ' state ' + g.state);
    log.push('errors: ' + (g.errors || 0));
    return log;
  });
  console.log(r.join('\n'));
  await page.screenshot({ path: out });
};
