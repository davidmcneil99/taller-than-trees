// A short frame-exact clip of the whirling neck: three jumps, each air jump thrown by a whip of the neck, then the
// rotor, up the face of a spire to its crown, breaking the pots it passes.
// node tools/shot.js --url "?seed=7&play=1&unlock=all" --script tools/scenarios/heliclip.js --fdir <new folder for frames> --out clip.mp4
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
module.exports = async (page, { out, args }) => {
  // frames go to a folder of their own, which is left in place afterwards
  const dir = args.fdir || out.replace(/\.mp4$/, '') + '_frames_' + Date.now();
  fs.mkdirSync(dir, { recursive: true });
  const sp = await page.evaluate(() => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null; g.level.signs = null;
    const d = g.level.decor.find((q) => q.type === 'spire'); if (!d) return null;
    const p = g.player; g.enemies.forEach((e) => { e.dead = true; }); p.x = d.x + 60; p.y = d.y; p.vx = 0; p.vy = 0; p.facing = 1; g.cam.x = p.x; g.cam.y = p.y - g.camLift; g.stepN(240); g.hud.toast = null;
    window.__clip = { f: 0, d, phase: 0 };
    window.__clipStep = () => {
      const g = window.__G, c = window.__clip, p = g.player, inp = g.input, top = c.d.rows[c.d.rows.length - 1] * 32; c.f++;
      inp.down.clear();
      if (c.f < 24) { /* a breath on the ground */ }
      else if (c.phase === 0) { inp.inject('jump'); inp.down.add('up'); c.phase = 1; c.t = c.f; }
      else if (c.phase === 1) { inp.down.add('up'); if (c.f - c.t === 22) inp.inject('jump'); if (c.f - c.t === 46) inp.inject('jump'); if (c.f - c.t === 72) { inp.inject('jump'); c.phase = 2; } }
      // the rotor, until she is over the crown
      else if (c.phase === 2) { inp.down.add('up'); if (p.y < top - 46 || p.heliFuel < 0.1) { c.phase = 3; c.t = c.f; } }
      else if (c.phase === 3) { if (p.grounded && c.f - c.t > 10) { c.phase = 4; c.t = c.f; } }
      g.stepN(2);
    };
    return { x: d.x, rows: d.rows };
  });
  if (!sp) { console.log('no spire in this district'); return; }
  const n = +args.frames || 400;
  let made = 0;
  for (let i = 0; i < n; i++) {
    const done = await page.evaluate((dry) => { window.__clipStep(); if (!dry) window.__G.render(); const c = window.__clip; return c.phase === 4 && c.f - c.t > 50; }, !!args.dry);
    if (!args.dry) await page.screenshot({ path: path.join(dir, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
    made++;
    if (done) break;
  }
  // --dry 1 walks the same steps without drawing, to check the choreography in seconds
  if (!args.dry) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '60', '-i', path.join(dir, 'f%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', out]);
  const info = await page.evaluate(() => { const g = window.__G, p = g.player, c = window.__clip; return { phase: c.phase, y: Math.round(p.y), top: c.d.rows[2] * 32, grounded: p.grounded, state: g.state, menu: g.menus.cur ? g.menus.cur.id || true : null }; });
  console.log('frames', made, JSON.stringify(info));
};
