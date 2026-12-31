// Play the boss fight with a simple bot and measure what the screen does: shake, camera motion, freezes.
// node tools/shot.js --url "?seed=7&play=1&depth=2&mute=1" --script tools/scenarios/bossfight.js --out x.png [--secs 30] [--grab 900] [--n 24]
const { execFileSync } = require('child_process');
const fs = require('fs');
module.exports = async (page, { out, args }) => {
  const secs = +args.secs || 30, grab = +args.grab || 0, n = +args.n || 24;
  await page.evaluate(([mash, restless, smart]) => {
    window.__mash = mash; window.__restless = restless; window.__smart = smart;
    const g = window.__G; g.manual = true; g.state = 'play'; g.menus.close(); g.fade = 0; g.hud.toast = null;
    const p = g.player, b = g.boss;
    p.x = b.x - 520;
    const PAT = [[0, 18, 36, 54], [0, 52], [0, 18, 80], [0, 52, 70], [0, 18, 36, 86], [0, 52, 124]];
    window.__bf = { pat: null, pi: 0, k: 0, idle: 0, log: [], lastCam: [g.cam.x, g.cam.y] };
    window.__bfStep = () => {
      const g = window.__G, s = window.__bf, p = g.player, inp = g.input, b = g.boss;
      p.hp = Math.max(p.hp, p.maxHp * 0.6);
      inp.down.clear();
      if (b && !b.dead) {
        const dir = Math.sign(b.x - p.x) || 1, d = Math.abs(b.x - p.x);
        s.n = (s.n || 0) + 1;
        // a player who has learned the fight: gives ground while it pecks, leaves before the leap lands, hops the
        // ground shock, slips the darts, and strikes in the openings
        if (window.__smart) {
          const lvl = g.level, awayDir = -dir, away = awayDir > 0 ? 'right' : 'left', toward = dir > 0 ? 'right' : 'left';
          const cornered = !lvl.boxFree(p.x + awayDir * 80, p.y - 34, p.hw, p.h - 36);
          let hop = false; const w = b.wave;
          if (w) { const r = w.t * 520, side = Math.sign(p.x - w.x) || 1, wx = w.x + side * r; if (wx * side < p.x * side && Math.abs(wx - p.x) < 90) hop = true; }
          if (hop && p.grounded) { inp.edges.jump = true; inp.down.add('up'); s.pat = null; }
          else if ((b.state === 'peckWind' && b.t > 0.1) || b.state === 'peck' || b.state === 'rage') { s.pat = null; s.idle = 4; if (cornered) { if (p.dashCd <= 0 && b.state === 'peckWind' && b.t > 0.3) inp.inject('dash', dir); else inp.down.add(toward); } else inp.down.add(away); }
          else if (b.state === 'leapWind' || b.state === 'leap') { s.pat = null; s.idle = 4; if (b.state === 'leapWind' && b.t > 0.4 && p.dashCd <= 0) inp.inject('dash', cornered ? dir : awayDir); else inp.down.add(cornered ? toward : away); }
          else if (b.state === 'dartWind' || (b.state === 'rest' && b.t < 0.25 && g.projectiles.length > 3)) { s.pat = null; s.idle = 4; if (b.state === 'dartWind' && b.t > 0.62 * (b.phase2 ? 0.78 : 1) - 0.07 && p.dashCd <= 0 && p.state !== 'dash') inp.inject('dash', dir); else if (b.state === 'rest') inp.down.add(toward); }
          else if (s.pat) { if (s.pat.includes(s.k)) { inp.inject('attack'); inp.attackHeld = false; } s.k++; if (s.k > s.pat[s.pat.length - 1] + 40 || p.state === 'hurt') { s.pat = null; s.idle = 8; } }
          else if (d > 122) inp.down.add(toward);
          else if (p.facing !== dir) inp.down.add(toward);
          else if (s.idle-- <= 0 && p.state === 'idle' && p.grounded) { s.pat = PAT[s.pi++ % PAT.length]; s.k = 0; }
          g.stepN(2); s.smartDone = true;
        }
        if (s.smartDone) { s.smartDone = false; } else
        // a restless player: dashes through the boss every second and a half and hops about, turning constantly
        if (window.__restless && s.n % 90 === 0 && p.dashCd <= 0) { inp.inject('dash', dir); s.pat = null; }
        else if (window.__restless && s.n % 200 === 100 && p.grounded) { inp.edges.jump = true; inp.down.add('up'); inp.down.add(dir > 0 ? 'left' : 'right'); }
        else if (s.pat) { if (s.pat.includes(s.k)) { inp.inject('attack'); inp.attackHeld = false; } s.k++; if (s.k > s.pat[s.pat.length - 1] + 40 || p.state === 'hurt') { s.pat = null; s.idle = 10; } }
        else if (b.tele > 0.7 && d < 200 && p.dashCd <= 0) inp.inject('dash', -dir);
        else if (d > 120) inp.down.add(dir > 0 ? 'right' : 'left');
        else if (p.facing !== dir) inp.down.add(dir > 0 ? 'right' : 'left');
        else if (window.__mash) { if ((s.k++ % 9) === 0) { inp.inject('attack'); inp.attackHeld = false; } }
        else if (s.idle-- <= 0 && p.state === 'idle' && p.grounded) { s.pat = PAT[s.pi++ % PAT.length]; s.k = 0; }
      }
      if (!window.__smart || !b || b.dead) g.stepN(2);
      const L = g.L, sc = L.scale;
      s.log.push([g.fx.trauma, Math.hypot(g.fx.shakeX, g.fx.shakeY) * sc, (g.cam.x - s.lastCam[0]) * sc, (g.cam.y - s.lastCam[1]) * sc, g.hitstop > 0 ? 1 : 0, g.hurtFlash, b ? b.state : '-', b ? b.hp : 0, g.slowT > 0 ? 1 : 0, g.dropBias || 0]);
      s.lastCam = [g.cam.x, g.cam.y];
      if (g.hurtFlash > 0.95 && !(s.prevHurt > 0.95)) { s.hurts = (s.hurts || 0) + 1; (s.hurtLog = s.hurtLog || []).push(`${(s.log.length / 60).toFixed(1)}s ${b ? b.state + '@' + b.t.toFixed(2) : '-'} d=${b ? Math.abs(b.x - p.x) | 0 : 0} air=${!p.grounded} shots=${g.projectiles.length} wave=${!!(b && b.wave)} drones=${g.enemies.length - 1} heroX=${p.x | 0}`); } s.prevHurt = g.hurtFlash;
      if (!b || b.dead || !g.boss) { if (!s.wonAt) s.wonAt = s.log.length; }
    };
  }, [!!args.mash, !!args.restless, !!args.smart]);
  const frames = Math.round(secs * 60), files = [], base = out.replace(/\.png$/, '');
  // with no frames to grab, the whole fight is stepped in a few large batches
  if (!grab) for (let i = 0; i < frames; i += 600) await page.evaluate((n) => { for (let k = 0; k < n; k++) window.__bfStep(); }, Math.min(600, frames - i));
  else for (let i = 0; i < frames; i++) {
    await page.evaluate(() => { window.__bfStep(); });
    if (grab && i >= grab && i < grab + n) { await page.evaluate(() => window.__G.render()); const f = `${base}_f${String(i - grab).padStart(3, '0')}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 80 }); files.push(f); }
  }
  const r = await page.evaluate(() => {
    const L = window.__bf.log, N = L.length, st = (a) => { const s = a.slice().sort((x, y) => x - y); return { mean: +(a.reduce((p, c) => p + c, 0) / a.length).toFixed(2), p50: +s[Math.floor(s.length * 0.5)].toFixed(2), p90: +s[Math.floor(s.length * 0.9)].toFixed(2), max: +s[s.length - 1].toFixed(2) }; };
    const shake = L.map((r) => r[1]), camx = L.map((r) => Math.abs(r[2])), camy = L.map((r) => Math.abs(r[3]));
    // reversals of camera direction: a sign of oscillation rather than travel
    let revX = 0, revY = 0; for (let i = 2; i < N; i++) { if (L[i][2] * L[i - 1][2] < -0.04) revX++; if (L[i][3] * L[i - 1][3] < -0.04) revY++; }
    const states = {}; for (const r of L) states[r[6]] = (states[r[6]] || 0) + 1;
    return {
      hurtLog: (window.__bf.hurtLog || []).join(' | '),
      frames: N, bossHp: L[N - 1][7], errors: window.__G.errors || 0, heroHurtCount: window.__bf.hurts || 0, bossBeatenAtSec: window.__bf.wonAt ? +(window.__bf.wonAt / 60).toFixed(1) : null,
      shakePx: st(shake), fracShakeOver2px: +(shake.filter((v) => v > 2).length / N).toFixed(2), fracShakeOver5px: +(shake.filter((v) => v > 5).length / N).toFixed(2),
      trauma: st(L.map((r) => r[0])), camDxPx: st(camx), camDyPx: st(camy), camReversalsX: revX, camReversalsY: revY,
      fracHitstop: +(L.filter((r) => r[4]).length / N).toFixed(2), fracHurtFlash: +(L.filter((r) => r[5] > 0.05).length / N).toFixed(2), fracSlow: +(L.filter((r) => r[8]).length / N).toFixed(2),
      dropBias: st(L.map((r) => Math.abs(r[9]))), states,
      camTravelPxPerSec: { x: +(camx.slice(20).reduce((p, c) => p + c, 0) / ((N - 20) / 60)).toFixed(0), y: +(camy.slice(20).reduce((p, c) => p + c, 0) / ((N - 20) / 60)).toFixed(0) },
      camFastFrames: { over8px: +(camx.slice(20).filter((v) => v > 8).length / (N - 20)).toFixed(3), over15px: +(camx.slice(20).filter((v) => v > 15).length / (N - 20)).toFixed(3) },
      camJumps: L.map((r, i) => [i, +r[2].toFixed(1)]).filter((q) => Math.abs(q[1]) > 11).map((q) => q.join(':')).join(' '),
    };
  });
  console.log(JSON.stringify(r, null, 1));
  if (files.length) { execFileSync('montage', [...files, '-tile', '6x', '-geometry', '+2+2', '-background', '#111', base + '_sheet.jpg']); for (const f of files) fs.unlinkSync(f); }
};
