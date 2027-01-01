// Does the whirling neck cut machines? Three jumps, the rotor, then a shrike held at blade height beside her.
module.exports = async (page) => {
  const r = await page.evaluate(() => {
    const g = window.__G; g.manual = true; if (g.state === 'title') g.begin(); g.stepN(30);
    const p = g.player, inp = g.input, E = window.__ENEMY, out = {};
    g.enemies.forEach((e) => { e.dead = true; }); g.stepN(4);
    const k0 = g.run.kills;
    const step = (hold) => { inp.down.clear(); if (hold) inp.down.add('up'); g.stepN(2); };
    inp.inject('jump'); for (let i = 0; i < 22; i++) step(true);
    inp.inject('jump'); for (let i = 0; i < 24; i++) step(true);
    inp.inject('jump'); for (let i = 0; i < 26; i++) step(true);
    inp.inject('jump'); for (let i = 0; i < 6; i++) step(true);
    out.state = p.state;
    const sh = new E.shrike(g, p.x + 60, p.y + 160); g.enemies.push(sh);
    const hp0 = sh.hp, tr = [];
    for (let i = 0; i < 80; i++) { if (!sh.dead) { sh.x = p.x + 60; sh.y = p.y - 74; sh.vx = 0; sh.vy = 0; } step(true); if (i % 10 === 0) tr.push([p.state, Math.round(sh.hp), sh.state]); }
    out.shrike = { hp0, hp: sh.hp, dead: sh.dead, trace: tr, fuel: +p.heliFuel.toFixed(2), kills: g.run.kills - k0 };
    return out;
  });
  console.log(JSON.stringify(r));
};
