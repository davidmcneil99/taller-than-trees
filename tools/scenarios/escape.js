// Can the player get out of a pit? Place them at --px,--py and try jump + double jump to either side.
module.exports = async (page, { out, args }) => {
  const r = await page.evaluate(([px, py]) => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0; g.enemies.length = 0;
    const p = g.player, lvl = g.level, T = 32, res = [];
    const tx = Math.floor(px / T);
    // describe the terrain around: surface height of columns either side
    const surf = (x) => { let y = 0; while (y < lvl.h && lvl.get(x, y) !== 1) y++; return y; };
    const prof = []; for (let x = tx - 9; x <= tx + 9; x++) prof.push(surf(x));
    const plats = []; for (let x = tx - 9; x <= tx + 9; x++) for (let y = 0; y < lvl.h; y++) if (lvl.get(x, y) === 2) plats.push([x, y]);
    for (const dir of ['left', 'right']) {
      p.x = px; p.y = py; p.vx = 0; p.vy = 0; p.state = 'idle'; p.move = null; g.stepN(30);
      const y0 = p.y; let minY = p.y, best = p.y, landed = null;
      g.input.down.clear(); g.input.down.add(dir);
      for (let attempt = 0; attempt < 6; attempt++) {
        // run toward the wall, jump, then jump again at the apex, holding up throughout
        for (let i = 0; i < 80; i++) g.stepN(1);
        g.input.edges.jump = true; g.input.down.add('up');
        let did2 = false;
        for (let i = 0; i < 260; i++) { g.stepN(1); if (!did2 && p.vy > -40 && !p.grounded) { g.input.edges.jump = true; did2 = true; } minY = Math.min(minY, p.y); if (p.grounded && i > 20) break; }
        g.input.down.delete('up');
        if (p.grounded && p.y < y0 - 20) { landed = [Math.round(p.x), Math.round(p.y)]; y0 === 0; break; }
      }
      // keep going a few more hops from wherever we landed
      for (let hop = 0; hop < 4 && landed; hop++) { for (let i = 0; i < 60; i++) g.stepN(1); g.input.edges.jump = true; g.input.down.add('up'); let did2 = false; for (let i = 0; i < 260; i++) { g.stepN(1); if (!did2 && p.vy > -40 && !p.grounded) { g.input.edges.jump = true; did2 = true; } if (p.grounded && i > 20) break; } g.input.down.delete('up'); }
      res.push({ dir, startY: Math.round(y0), highest: Math.round(minY), firstLanding: landed, end: [Math.round(p.x), Math.round(p.y)], state: p.state });
      g.input.down.clear();
    }
    return { tile: [tx, Math.round(py / T)], profile: prof.join(','), plats: plats.map((q) => q.join(':')).join(' '), res };
  }, [+args.px, +args.py]);
  console.log(JSON.stringify(r, null, 1));
};
