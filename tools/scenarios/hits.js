// Hit coverage: do the strings actually connect with every machine at several ranges?
// node tools/shot.js --url "?seed=7&play=1&mute=1" --script tools/scenarios/hits.js --out x.png
module.exports = async (page, { out }) => {
  const r = await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0; g.hud.toast = null;
    const p = g.player, lvl = g.level, rows = [];
    const strings = { gates: [0, 18, 36], hammer: [0, 18, 36, 54], sweep: [0, 66], wheel: [0, 18, 80], lunge: 'hold', shin: 'down' };
    const kinds = ['hyena', 'scarab', 'warden', 'tusker', 'drone'];
    for (const kind of kinds) for (const dist of [70, 105, 140]) {
      const row = { kind, dist };
      for (const name in strings) {
        g.enemies.length = 0; g.projectiles.length = 0; g.fx.clear();
        p.x = lvl.start.x + 60; p.y = lvl.start.y; p.vx = 0; p.vy = 0; p.facing = 1; p.hp = p.maxHp; p.invuln = 0; p.state = 'idle'; p.move = null; p.grounded = true;
        g.props = g.props.filter((q) => q.type !== 'post');
        g.stepN(40);
        const C = window.__ENEMY[kind], e = new C(g, p.x + dist, p.y);
        if (kind === 'drone') e.y = p.y - 96;
        e.facing = -1; e.maxHp = e.hp = 9999; e.kbMul = 0;
        const y0 = e.y, x0 = e.x;
        e.update = function () { this.age += 1 / 120; this.x = x0; this.y = y0; this.vx = 0; this.vy = 0; this.flash = Math.max(0, this.flash - 0.14); };
        if (e.blocks) e.blocks = () => false; // measure geometry, not the shield rule
        g.enemies.push(e);
        const hits = []; let last = e.hp;
        const pat = strings[name];
        const total = 150;
        for (let i = 0; i < total; i++) {
          if (Array.isArray(pat)) { if (pat.includes(i)) { g.input.inject('attack'); g.input.attackHeld = false; } }
          else if (pat === 'hold') { if (i === 0) { g.input.inject('attack'); g.input.attackHeld = true; } if (i === 70) g.input.inject('attackUp'); }
          else if (pat === 'down') { if (i === 0) g.input.down.add('down'); if (i === 4) { g.input.inject('attack'); g.input.attackHeld = false; } if (i === 30) g.input.down.delete('down'); }
          g.stepN(1);
          p.x = Math.min(p.x, x0 - 40); // root motion may not carry the hero through the target
          if (e.hp < last) { hits.push((last - e.hp) + '@' + (p.move ? p.move.id : '?')); last = e.hp; }
        }
        g.input.down.clear();
        row[name] = hits.join(' ');
      }
      rows.push(row);
    }
    return rows;
  });
  for (const row of r) console.log(`${row.kind.padEnd(7)} d=${String(row.dist).padEnd(4)} gates[${row.gates}] hammer[${row.hammer}] sweep[${row.sweep}] wheel[${row.wheel}] lunge[${row.lunge}] shin[${row.shin}]`);
};
