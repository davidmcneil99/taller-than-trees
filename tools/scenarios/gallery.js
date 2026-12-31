// Stage a set of representative moments and save them: node tools/shot.js --url "?seed=7&play=1" --script tools/scenarios/gallery.js --out shots/gallery/clay.png
module.exports = async (page, { out, args }) => {
  const base = out.replace(/\.png$/, '');
  const kinds = (args.kinds || 'street,hall,canal,rooftops,tower,arena').split(',');
  await page.evaluate(() => { const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null; });
  for (const kind of kinds) {
    const ok = await page.evaluate((kind) => {
      const g = window.__G, p = g.player, lvl = g.level;
      const seg = lvl.segments.filter((s) => s.kind === kind)[0];
      if (!seg) return false;
      let tx = Math.floor((seg.x0 + seg.x1) / 2) - 2;
      if (kind === 'canal') tx = seg.x0 + 2;
      if (kind === 'tower' || kind === 'well') tx = seg.x0 + 6;
      let ty = 0; while (ty < lvl.h && lvl.get(tx, ty) !== 1) ty++;
      if (kind === 'hall' || kind === 'passage' || kind === 'tower' || kind === 'well') { ty = seg.y; while (lvl.get(tx, ty) !== 1) ty++; }
      p.x = tx * 32 + 16; p.y = ty * 32; p.vx = 0; p.vy = 0; p.facing = 1; p.hp = p.maxHp; p.invuln = 0; p.state = 'idle'; p.move = null;
      g.cam.x = p.x + 80; g.cam.y = p.y - g.camLift;
      for (const e of g.enemies) if (Math.abs(e.x - p.x) < 700 && Math.abs(e.y - p.y) < 300 && !e.flying) { e.facing = e.x > p.x ? -1 : 1; }
      g.projectiles.length = 0;
      g.stepN(50);
      // throw a combo into whatever is near
      const en = g.enemies.filter((e) => !e.dead && Math.abs(e.y - p.y) < 60 && e.x > p.x && e.x - p.x < 600 && !e.flying).sort((a, b) => a.x - b.x)[0];
      if (en) { p.x = en.x - 120; g.cam.x = p.x + 60; p.hp = p.maxHp; }
      p.invuln = 0; p.takeHit = () => false; // staged frames: the hero is never caught mid-blink
      const seq = { street: [[0, 1], [18, 1], [70, 1]], hall: [[0, 1], [50, 1]], arena: [[0, 1], [18, 1], [36, 1], [54, 1]], passage: [[0, 1], [50, 1], [70, 1]], terraces: [[0, 1], [18, 1]] }[kind] || [[0, 1], [18, 1]];
      let last = 0;
      for (let i = 0; i < 90; i++) { for (const s of seq) if (s[0] === i) { g.input.inject('attack'); g.input.attackHeld = false; last = i; } g.stepN(1); if (i > last + 9 && (g.fx.trails.size > 0 || g.hitstop > 0) && i > 16) break; }
      g.render();
      return true;
    }, kind);
    if (ok) await page.screenshot({ path: `${base}_${kind}.png` });
  }
};
