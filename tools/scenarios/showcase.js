// Frame-exact gameplay capture: the bot plays with real combo rhythms, every 60 fps frame is saved,
// then ffmpeg encodes them. node tools/shot.js --url "?seed=7&play=1" --script tools/scenarios/showcase.js --out shots/final/clip.mp4 --secs 24
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
module.exports = async (page, { out, args }) => {
  const secs = +args.secs || 20, dir = out.replace(/\.mp4$/, '_frames');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  await page.evaluate(([startTile]) => {
    const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null;
    const p = g.player, lvl = g.level;
    if (startTile) { p.x = startTile * 32; let ty = 0; while (lvl.get(startTile, ty) !== 1) ty++; p.y = ty * 32; g.cam.x = p.x; g.cam.y = p.y - g.camLift; }
    const PAT = [[0, 18, 36, 54], [0, 52], [0, 18, 80], [0, 52, 70], [0, 18, 36, 86], [0, 52, 124], [0, 18, 80, 100]];
    window.__sc = { t: 0, pat: null, pi: 0, k: 0, idle: 0, maxX: p.x, prog: 0 };
    window.__scStep = () => {
      const g = window.__G, s = window.__sc, p = g.player, inp = g.input, lvl = g.level;
      p.hp = Math.max(p.hp, p.maxHp * 0.5);
      inp.down.clear();
      const ens = g.enemies.filter((e) => !e.dead && Math.abs(e.x - p.x) < 330 && Math.abs(e.y - p.y) < 130 && !(e.flying && Math.abs(e.cy - (p.y - 70)) > 120));
      const en = ens.sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
      if (p.x > s.maxX + 10) { s.maxX = p.x; s.prog = 0; } else s.prog++;
      // against the boss: give ground while it pecks (its aim is taken a moment before each strike), and if a
      // wall is close behind, dash through it instead; everything else is fought like any other machine
      const boss = g.boss && !g.boss.dead && g.boss.state !== 'dying' ? g.boss : null;
      if (boss && Math.abs(boss.x - p.x) < 300 && ((boss.state === 'peckWind' && boss.t > 0.1) || boss.state === 'peck' || boss.state === 'rage')) {
        const away = boss.x > p.x ? -1 : 1, cornered = !lvl.boxFree(p.x + away * 70, p.y - 34, p.hw, p.h - 36);
        s.pat = null; s.idle = 6;
        if (cornered && p.dashCd <= 0 && boss.state === 'peckWind' && boss.t > 0.3) inp.inject('dash', -away);
        else inp.down.add(cornered ? (away > 0 ? 'left' : 'right') : (away > 0 ? 'right' : 'left'));
        g.stepN(2); return;
      }
      if (s.pat) {
        const pat = s.pat;
        if (pat.includes(s.k)) { inp.inject('attack'); inp.attackHeld = false; }
        s.k++;
        if (s.k > pat[pat.length - 1] + 40 || p.state === 'hurt') { s.pat = null; s.idle = 14; }
      } else if (en && s.prog < 300) {
        const dir = Math.sign(en.x - p.x) || 1, d = Math.abs(en.x - p.x);
        if (en.tele > 0.6 && d < 180 && p.dashCd <= 0 && en.kind !== 'warden') inp.inject('dash', -dir);
        else if (d > 118) {
          inp.down.add(dir > 0 ? 'right' : 'left');
          // a step or a ledge between the hero and the machine: jump it rather than wait below
          if (!lvl.boxFree(p.x + dir * 26, p.y - 34, p.hw, p.h - 36)) { inp.down.add('up'); if (p.grounded || (p.vy > 60 && p.airJumps > 0)) inp.edges.jump = true; }
        }
        else if (p.facing !== dir) inp.down.add(dir > 0 ? 'right' : 'left');
        else if (s.idle-- <= 0 && p.state === 'idle' && p.grounded) { s.pat = PAT[s.pi++ % PAT.length]; s.k = 0; if (en.kind === 'warden') s.pat = [0, 52]; }
        if (en.flying && d < 130 && p.grounded && Math.random() < 0.05) { inp.edges.jump = true; inp.down.add('up'); }
      } else {
        inp.down.add('right');
        const wall = !lvl.boxFree(p.x + 26, p.y - 34, p.hw, p.h - 36), gap = lvl.groundBelow(p.x + 50, p.y - 4, 120) > 100;
        if (wall || gap) { inp.down.add('up'); if (p.grounded || (p.vy > 60 && p.airJumps > 0)) inp.edges.jump = true; }
      }
      g.stepN(2);
    };
  }, [+args.tile || 0]);
  const n = Math.round(secs * 60);
  for (let i = 0; i < n; i++) {
    await page.evaluate(() => { window.__scStep(); window.__G.render(); });
    await page.screenshot({ path: path.join(dir, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '60', '-i', path.join(dir, 'f%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', out]);
  const info = await page.evaluate(() => ({ x: window.__G.player.x | 0, kills: window.__G.run.kills, combo: window.__G.run.bestCombo }));
  console.log('frames', n, JSON.stringify(info));
  if (!args.keep) fs.rmSync(dir, { recursive: true, force: true });
};
