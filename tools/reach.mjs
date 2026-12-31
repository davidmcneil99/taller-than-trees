// Reachability check for generated levels: can the exit be reached from the start with the giraffe's
// moves (walk, one-tile step, fall, jump and double jump with ledge mantle, drop through platforms)?
// node tools/reach.mjs [seeds=200]
import { generateLevel, SOLID, PLAT } from '../src/level.js';
const N = +(process.argv[2] || 200);
function check(lvl, single) {
  const W = lvl.w, H = lvl.h, T = 32;
  const g = (x, y) => lvl.get(x, y);
  const free = (x, y) => g(x, y) !== SOLID;
  const stand = (x, y) => { const f = g(x, y + 1); return (f === SOLID || f === PLAT) && free(x, y) && free(x, y - 1) && free(x, y - 2) && x > 0 && x < W - 1; };
  const sx = Math.floor(lvl.start.x / T), sy = Math.floor(lvl.start.y / T) - 1;
  const ex = Math.floor(lvl.exit.x / T), ey = Math.floor(lvl.exit.y / T) - 1;
  const seen = new Uint8Array(W * H), q = [[sx, sy]]; seen[sy * W + sx] = 1;
  const push = (x, y) => { if (x < 1 || x >= W - 1 || y < 3 || y >= H - 1) return; if (!seen[y * W + x]) { seen[y * W + x] = 1; q.push([x, y]); } };
  const fallFrom = (x, y) => { let yy = y; while (yy < H - 2) { if (!free(x, yy) || !free(x, yy - 2)) return -1; if (stand(x, yy)) return yy; yy++; } return -1; };
  const corridor = (x, y0, y1) => { for (let yy = y0; yy >= y1; yy--) if (!free(x, yy)) return false; return true; };
  const UP_SOLID = single ? 5 : 8, UP_PLAT = single ? 3 : 6;
  while (q.length) {
    const [x, y] = q.pop();
    for (const d of [-1, 1]) {
      const nx = x + d;
      if (stand(nx, y)) push(nx, y);
      else if (stand(nx, y - 1) && free(x, y - 3)) push(nx, y - 1);
      else if (free(nx, y) && free(nx, y - 1) && free(nx, y - 2)) { const fy = fallFrom(nx, y); if (fy >= 0) push(nx, fy); for (let k = 2; k <= 5; k++) { if (!free(x + d * k, y) || !free(x + d * k, y - 2)) break; const f2 = fallFrom(x + d * k, y); if (f2 >= 0) push(x + d * k, f2); } }
    }
    if (g(x, y + 1) === PLAT) { const fy = fallFrom(x, y + 1 + 1); if (fy >= 0 && free(x, y + 1)) push(x, fy); }
    // jumps
    for (let dx = -12; dx <= 12; dx++) for (let up = 0; up <= UP_SOLID; up++) {
      if (dx === 0 && up === 0) continue;
      const tx = x + dx, ty = y - up;
      if (!stand(tx, ty)) continue;
      const floorKind = g(tx, ty + 1);
      if (up > (floorKind === PLAT ? UP_PLAT : UP_SOLID)) continue;
      if (Math.abs(dx) > (single ? 7 : 12) - up * 0.6) continue;
      const s = Math.sign(dx);
      // need a clear column to rise in: own column or the one beside it, and clear air over the landing
      const rise = Math.max(0, up - (floorKind === SOLID ? 2 : 0));
      const ok = corridor(x, y - 1, y - 2 - rise) || (s !== 0 && corridor(x + s, y - 1, y - 2 - rise) && free(x + s, y));
      if (!ok) continue;
      // nothing solid in the straight band between take-off and landing at head height
      let blocked = false;
      for (let k = 1; k < Math.abs(dx) && !blocked; k++) { const cx = x + s * k; const hy = Math.min(y, ty) - 3 - (up > 3 ? 1 : 0); if (!free(cx, hy) && !free(cx, hy - 1) && !free(cx, hy + 1)) blocked = true; }
      if (blocked) continue;
      push(tx, ty);
    }
  }
  return !!seen[ey * W + ex];
}
let bad = 0, hard = 0;
for (const [biome, depth] of [['clay', 0], ['stone', 1], ['clay', 3], ['stone', 4]]) {
  let fails = [], singles = 0;
  for (let s = 1; s <= N; s++) {
    const lvl = generateLevel(s * 37 + depth * 101, biome, depth);
    if (!check(lvl, false)) fails.push(s * 37 + depth * 101);
    else if (!check(lvl, true)) singles++;
  }
  bad += fails.length; hard += singles;
  console.log(`${biome} d${depth}: ${N - fails.length}/${N} finishable; ${singles} need the double jump somewhere; failing seeds: ${fails.slice(0, 8).join(',')}`);
}
process.exit(bad ? 1 : 0);
