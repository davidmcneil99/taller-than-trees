// A crude autoplayer used to shake out crashes, stuck spots and balance. Runs in simulated time.
// node tools/shot.js --url "?seed=7&play=1" --script tools/scenarios/bot.js --out shots/bot.png [--secs 90] [--god]
module.exports = async (page, { out, args }) => {
  const base = out.replace(/\.png$/, '');
  const secs = +args.secs || 90;
  await page.evaluate((god) => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0;
    window.__bot = { t: 0, lastX: 0, lastProg: 0, flip: 1, flipT: 0, atkT: 0, log: [], god, deaths: 0, maxX: 0, levels: 0 };
    window.__botStep = (n) => {
      const g = window.__G, b = window.__bot;
      for (let i = 0; i < n; i++) {
        const p = g.player, inp = g.input, lvl = g.level;
        if (g.state === 'dead') { b.deaths++; b.log.push(`death at x=${p.x | 0} depth=${g.run.depth} t=${b.t.toFixed(1)}`); if (b.deaths > 6) return false; b.maxX = 0; b.lastProg = b.t; g.stateT = 5; inp.edges.any = true; g.stepN(1); g.state = 'play'; continue; }
        if (b.god) p.hp = p.maxHp;
        if (g.run.depth !== b.levels) { b.levels = g.run.depth; b.log.push(`level ${b.levels} at t=${b.t.toFixed(1)}`); b.maxX = 0; b.lastProg = b.t; }
        inp.down.clear();
        b.t += 1 / 120;
        let dir = 1;
        const en = g.enemies.filter((e) => !e.dead && Math.abs(e.x - p.x) < 300 && Math.abs(e.y - p.y) < 150 && !(e.flying && (Math.abs(e.cy - (p.y - 60)) > 110 || Math.abs(e.x - p.x) > 170)) && !(e.kind === 'shrike' && e.state !== 'stagger' && e.state !== 'launched')).sort((a, c) => Math.abs(a.x - p.x) - Math.abs(c.x - p.x))[0];
        if (p.x > b.maxX + 20) { b.maxX = p.x; b.lastProg = b.t; }
        const stuck = b.t - b.lastProg > 2.5;
        if (en && !stuck) {
          dir = Math.sign(en.x - p.x) || 1;
          const d = Math.abs(en.x - p.x);
          if (d > 105) inp.down.add(dir > 0 ? 'right' : 'left');
          else if (p.facing !== dir) inp.down.add(dir > 0 ? 'right' : 'left');
          b.atkT -= 1 / 120;
          if (en.tele > 0.75 && Math.random() < 0.06) inp.inject('dash', -dir);
          else if (d < 150 && b.atkT <= 0) { inp.inject('attack'); inp.attackHeld = false; b.atkT = Math.random() < 0.3 ? 0.42 + Math.random() * 0.15 : 0.12 + Math.random() * 0.08; if (en.flying && p.grounded) inp.edges.jump = true; }
        } else {
          b.flipT -= 1 / 120;
          const wall = !lvl.boxFree(p.x + 26, p.y - 34, p.hw, p.h - 36);
          const gap = lvl.groundBelow(p.x + 50, p.y - 4, 120) > 100;
          if (stuck) { if (b.flipT <= 0) { b.flip = Math.random() < 0.72 ? 1 : -1; b.flipT = 0.5 + Math.random() * 0.9; } dir = b.flip; }
          inp.down.add(dir > 0 ? 'right' : 'left');
          if (wall || gap || stuck) { inp.down.add('up'); if (p.grounded || (p.vy > 60 && p.airJumps > 0)) inp.edges.jump = true; }
          if (p.hp < p.maxHp * 0.4 && p.flasks > 0 && p.grounded && !en) inp.edges.heal = true;
        }
        if (Math.abs(p.x - lvl.exit.x) < 26 && Math.abs(p.y - lvl.exit.y) < 40) inp.down.clear();
        if (b.t - b.lastProg > 25) { b.log.push(`STUCK at x=${p.x | 0} y=${p.y | 0} tile=(${(p.x / 32) | 0},${(p.y / 32) | 0}) seg=${(lvl.segments.find((s) => p.x / 32 >= s.x0 && p.x / 32 < s.x1) || {}).kind}`); return false; }
        g.step(1 / 120); inp.consume();
      }
      return true;
    };
  }, !!args.god);
  let shots = 0;
  for (let s = 0; s < secs; s += 2) {
    const ok = await page.evaluate(() => { const r = window.__botStep(240); window.__G.render(); return r; });
    if (s % 12 === 10 && shots < 6) { await page.screenshot({ path: `${base}_${shots++}.png` }); }
    if (!ok) break;
  }
  await page.screenshot({ path: `${base}_end.png` });
  const info = await page.evaluate(() => { const g = window.__G, p = g.player, b = window.__bot; return { t: b.t.toFixed(1), x: p.x | 0, y: p.y | 0, hp: p.hp | 0, depth: g.run.depth, kills: g.run.kills, cowries: g.run.cowries, deaths: b.deaths, levelW: g.level.w * 32, log: b.log, state: p.state, move: p.move && p.move.id, moveT: p.moveT, vx: p.vx | 0, vy: p.vy | 0, grounded: p.grounded, maxX: b.maxX | 0, facing: p.facing, near: g.enemies.filter((e) => Math.abs(e.x - p.x) < 400).map((e) => e.kind + ':' + e.state + ':' + ((e.x - p.x) | 0) + ',' + ((e.y - p.y) | 0)) }; });
  console.log(JSON.stringify(info, null, 1));
};
