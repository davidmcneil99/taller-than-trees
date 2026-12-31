// Frame-sequence capture around the player for judging motion.
// --actions "0:attack,18:attack,40:jump,60:dash,80:left+,100:left-"   (step index at 120 Hz : action; '+'/'-' hold/release a direction or 'atk')
// --frames "0:120:4"  --clip "460,330"  --setup post|hyena|warden|drone|open  --cols 8
const { execFileSync } = require('child_process');
const fs = require('fs');
module.exports = async (page, { out, args }) => {
  const acts = (args.actions || '').split(',').filter(Boolean).map((a) => { const [t, name] = a.split(':'); return { t: +t, name }; });
  const [f0, f1, fe] = (args.frames || '0:120:6').split(':').map(Number);
  const [cw, ch] = (args.clip || '460,330').split(',').map(Number);
  const setup = args.setup || 'post';
  await page.evaluate((setup) => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.fade = 0; g.hud.toast = null;
    const p = g.player, lvl = g.level;
    const post = g.props.find((q) => q.type === 'post');
    const Types = g.enemies.length ? null : null;
    if (setup === 'post') { p.x = post.x - 96; p.y = post.y; g.enemies = g.enemies.filter((e) => Math.abs(e.x - p.x) > 900); }
    else {
      g.enemies.length = 0; p.x = lvl.start.x + 40; p.y = lvl.start.y; post.dead = true; g.props = g.props.filter((q) => q !== post);
      if (setup !== 'open') { const src = lvl.spawns; const mk = (type, dx) => { const C = window.__ENEMY[type]; const e = new C(g, p.x + dx, p.y); e.facing = -1; g.enemies.push(e); return e; }; if (setup === 'pack') { mk('hyena', 120); mk('hyena', 190); mk('hyena', -110); } else mk(setup, 125); }
    }
    p.facing = 1; g.cam.x = p.x + 60; g.cam.y = p.y - g.camLift; g.cam.look = 60;
    g.stepN(40); g.render();
  }, setup);
  const tmp = out.replace(/\.png$/, '') + '_f';
  const files = [];
  for (let s = 0; s <= f1; s++) {
    for (const a of acts) if (a.t === s) await page.evaluate((name) => {
      const g = window.__G, inp = g.input;
      if (name === 'attack') { inp.inject('attack'); inp.attackHeld = false; }
      else if (name === 'atk+') { inp.inject('attack'); inp.attackHeld = true; }
      else if (name === 'atk-') { inp.inject('attackUp'); }
      else if (name === 'jump') { inp.edges.jump = true; inp.down.add('up'); }
      else if (name === 'jump-') inp.down.delete('up');
      else if (name === 'dash') inp.inject('dash', true);
      else if (name === 'dashL') inp.inject('dash', -1);
      else if (name.endsWith('+')) inp.down.add(name.slice(0, -1));
      else if (name.endsWith('-')) inp.down.delete(name.slice(0, -1));
    }, a.name);
    await page.evaluate(() => { window.__G.stepN(1); });
    if (s >= f0 && (s - f0) % fe === 0) {
      const pos = await page.evaluate(() => { const g = window.__G; g.render(); const L = g.L, p = g.player; const vx = g.cam.x - L.viewW / 2, vy = g.cam.y - L.viewH / 2; return { x: (p.x - vx) * L.scale, y: (p.y - vy) * L.scale }; });
      const f = `${tmp}${String(files.length).padStart(3, '0')}.png`;
      const vp = page.viewportSize();
      const cx = Math.max(0, Math.min(vp.width - cw, pos.x - cw * 0.4)), cy = Math.max(0, Math.min(vp.height - ch, pos.y - ch * 0.8));
      await page.screenshot({ path: f, clip: { x: cx, y: cy, width: cw, height: ch } });
      files.push(f);
    }
  }
  const cols = +args.cols || 8;
  execFileSync('montage', [...files, '-tile', `${cols}x`, '-geometry', '+2+2', '-background', '#111', out]);
  for (const f of files) fs.unlinkSync(f);
  console.log('frames', files.length);
};
