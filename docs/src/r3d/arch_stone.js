// The granite enclosure: dry-stone walling in thin courses with chevron bands, round houses under thatch,
// conical towers, standing stones with carved birds, and the great balancing boulders of the kopjes.
import { TILE } from '../config.js';
import { lin, mixLin } from './geo.js';
import { RNG, clamp, lerp } from '../util.js';
import { hdr, mul, windowAt, ringMast, tree, groundShade } from './arch.js';

const T = TILE;
// a boulder: a ball pushed out of true so no two look alike
export function boulder(mb, x, y, z, rx, ry, rz, rng, col, colTop) {
  const j = [rng.range(0.8, 1.2), rng.range(0.8, 1.2), rng.range(0.8, 1.2), rng.next() * 6];
  mb.ball(x, y, z, rx * j[0], ry * j[1], rz * j[2], 6, (u, v) => { const k = 0.82 + 0.18 * Math.sin(u * 12.6 + j[3]) * Math.cos(v * 6); const c = v > 0.6 ? colTop : col; return [c[0] * k, c[1] * k, c[2] * k]; });
}
// a round house: a ring of stone, a cone of thatch laid in steps, a ring of light under the eave
export function rondavel(w, x, yg, z, r, hWall, rng, simple) {
  const { p, b, batch: B, lvl } = w, boss = lvl.biome === 'boss', clay = boss ? '#7c4c48' : '#96644e', clayLow = boss ? '#3e2228' : '#4a2e32';
  // the wall is daga, red earth laid over a stone footing: the one warm thing in a grey town
  const mb = B.mb('plaster', x), st = B.mb('stone', x);
  st.lathe(x, z, [[r * 1.07, yg - 40], [r * 1.05, yg + 9], [r * 1.0, yg + 10]], 16, mixLin(p.houses[0], p.houseLow, 0.3));
  mb.lathe(x, z, [[r, yg + 10], [r * 0.98, yg + hWall]], 16, (t) => mixLin(clayLow, clay, 0.3 + t * 0.7));
  const pm = B.mb('plain', x), bandY = yg + hWall * 0.62;
  pm.lathe(x, z, [[r * 0.995 + 0.5, bandY], [r * 0.99 + 0.5, bandY + 9]], 32, (t, u) => (Math.floor(u * 32) % 2 ? lin('#e9d6b0') : lin(boss ? '#5a2a2a' : '#2c3c6a')));
  // thatch in ragged tiers, each lip standing proud of the tier above it
  const rh = r * 1.25, steps = simple ? 4 : 5, prof = [];
  for (let i = 0; i < steps; i++) { const t0 = i / steps, t1 = (i + 1) / steps, ra = lerp(r * 1.26, r * 0.14, t0), rb2 = lerp(r * 1.26, r * 0.14, t1), ya = yg + hWall - 6 + rh * t0, yb = yg + hWall - 6 + rh * t1; prof.push([ra, ya], [rb2 * 1.16, yb - rh * 0.02]); if (i < steps - 1) prof.push([rb2 * 0.96, yb + rh * 0.012]); }
  prof.push([r * 0.08, yg + hWall - 6 + rh * 1.04]);
  pm.lathe(x, z, prof, 32, (t, u) => { const j = Math.round(t * (prof.length - 1)), k = (j % 3 === 0 ? 0.5 : j % 3 === 1 ? 1.0 : 0.34) * (0.74 + 0.26 * ((Math.floor(u * 32) * 7919) % 7) / 6), c = lin(p.thatch); return [c[0] * k * 1.35, c[1] * k * 1.35, c[2] * k * 1.35]; },
    { capTop: true, wobble: (t, u) => 1 + 0.045 * Math.sin(u * 6.283 * 16 + t * 31) + 0.03 * Math.sin(u * 6.283 * 37) });
  pm.limb(x, yg + hWall + rh - 6, z, x, yg + hWall + rh + 16, z, 1.4, 0.6, 5, lin(p.wood));
  B.mb('glow', x).torus(x, yg + hWall - 1, z, r * 1.0, 0.8, 'y', 24, 4, hdr(b.tech, 2.0));
  if (simple) { if (rng.chance(0.6)) B.mb('glow', x).quad([x - 5, yg + hWall * 0.4, z + r + 0.6], [x + 5, yg + hWall * 0.4, z + r + 0.6], [x + 5, yg + hWall * 0.4 + 13, z + r + 0.6], [x - 5, yg + hWall * 0.4 + 13, z + r + 0.6], [0, 0, 1], hdr(b.windowLit, 1.8)); return; }
  // a doorway, lit from inside
  const g = B.mb('glow', x), dz = z + r + 0.5;
  g.quad([x - 11, yg, dz], [x + 11, yg, dz], [x + 11, yg + 44, dz], [x - 11, yg + 44, dz], [0, 0, 1], hdr(b.windowLit, 0.45), null, hdr(b.windowLit, 0.45), hdr(b.windowLit, 1.5), hdr(b.windowLit, 1.5));
  mb.box(x - 15, yg, dz - 2, x - 11, yg + 46, dz + 3, lin(p.trim)); mb.box(x + 11, yg, dz - 2, x + 15, yg + 46, dz + 3, lin(p.trim)); mb.box(x - 17, yg + 44, dz - 2, x + 17, yg + 50, dz + 4, lin(p.trim));
  groundShade(w, x - r, x + r, z + r - 6, 30);
}
// a length of dry-stone wall with a band of chevrons under its coping, standing stones along the top
export function stoneWall(w, x0, x1, yg, h, z1, depth, rng, simple) {
  const { p, b, batch: B } = w, mb = B.mb('stone', x0), c = lin(rng.pick(p.houses)), low = lin(p.houseLow), top = mul(c, 1.12);
  mb.taper(x0, yg - 40, z1 - depth, x1, yg + h, z1, 3, 7, 4, low, c, { side: mul(low, 0.9), sideTop: mul(c, 0.9), top });
  const zt = z1 - 7 * 0.98;
  // chevron band: light and dark stones laid on the slant
  const pm = B.mb('plain', x0), cy = yg + h - 20, n = Math.max(2, Math.round((x1 - x0 - 12) / 9)), sw = (x1 - x0 - 12) / n, cl = mul(c, 1.25), cd = mul(low, 0.9);
  for (let i = 0; i < n; i++) { const xa = x0 + 6 + i * sw, up = i % 2 === 0, zz = zt + 0.9; pm.quad([xa, cy + (up ? 0 : 7), zz], [xa + sw, cy + (up ? 7 : 0), zz], [xa + sw, cy + (up ? 10 : 3), zz], [xa, cy + (up ? 3 : 10), zz], [0, 0, 1], i % 4 < 2 ? cl : cd); }
  if (simple) return;
  for (let x = x0 + 14; x < x1 - 10; x += rng.range(36, 70)) { // monoliths, one in a few topped by a bird
    const hh = rng.range(16, 34); mb.taper(x - 3.4, yg + h, z1 - 14, x + 3.4, yg + h + hh, z1 - 8, 1.1, 1, 1, c, top);
    if (rng.chance(0.3)) { const by = yg + h + hh; pm.ball(x + 1, by + 5, z1 - 11, 5.4, 4.2, 3.2, 4, mul(c, 1.1)); pm.limb(x + 4, by + 7, z1 - 11, x + 9, by + 11, z1 - 11, 2, 1.1, 4, mul(c, 1.1)); pm.limb(x + 9, by + 11, z1 - 11, x + 13, by + 9.5, z1 - 11, 0.9, 0.3, 4, hdr(b.tech, 1.2)); }
  }
}
export function conicalTower(w, x, yg, z, r, h, rng) {
  const { p, b, batch: B } = w, mb = B.mb('stone', x);
  const prof = [[r, yg - 40]], rAt = (t) => (t < 0.3 ? lerp(r, r * 0.92, t / 0.3) : t < 0.8 ? lerp(r * 0.92, r * 0.74, (t - 0.3) / 0.5) : t < 0.94 ? lerp(r * 0.74, r * 0.6, (t - 0.8) / 0.14) : lerp(r * 0.6, r * 0.36, (t - 0.94) / 0.06));
  for (let i = 1; i <= 9; i++) { const t = i / 10; prof.push([rAt(t) + 1.6, yg + h * t - 2], [rAt(t) + 1.6, yg + h * t + 2], [rAt(t), yg + h * t + 2.4]); } // string courses: the tower is built in lifts
  prof.push([r * 0.6, yg + h * 0.94], [r * 0.36, yg + h]);
  mb.lathe(x, z, prof, 16, (t) => mixLin(p.houseLow, p.houses[0], 0.25 + t * 0.8), { capTop: true });
  for (let k = 0; k < 2; k++) B.mb('plain', x).lathe(x, z, [[rAt(0.66) + 0.9, yg + h * 0.66 + k * 6], [rAt(0.66) + 0.6, yg + h * 0.66 + k * 6 + 6]], 32, (t, u) => ((Math.floor(u * 32) + k) % 2 ? mul(lin(p.houses[0]), 1.3) : mul(lin(p.houseLow), 0.8))); // a band of light and dark stones set chequerwise
  const g = B.mb('glow', x);
  g.torus(x, yg + h * 0.86, z, r * 0.72, 0.9, 'y', 24, 4, hdr(b.tech, 2.1));
  g.ball(x, yg + h + 12, z, 3, 3, 3, 4, hdr(b.tech, 3.2)); B.mb('plain', x).limb(x, yg + h - 2, z, x, yg + h + 10, z, 1.2, 0.7, 4, lin(p.wood));
}
export function kopje(w, x, yg, z, s, rng) {
  const { p, batch: B } = w, mb = B.mb('plaster', x), c = mixLin(p.houses[0], p.houseLow, 0.3), ct = mul(lin(p.houses[0]), 1.15);
  boulder(mb, x, yg + s * 0.2, z, s * 0.5, s * 0.34, s * 0.4, rng, c, ct);
  boulder(mb, x - s * 0.42, yg + s * 0.08, z + s * 0.12, s * 0.3, s * 0.24, s * 0.26, rng, c, ct);
  boulder(mb, x + s * 0.4, yg + s * 0.1, z - s * 0.1, s * 0.34, s * 0.26, s * 0.28, rng, c, ct);
  boulder(mb, x + s * 0.06, yg + s * 0.62, z, s * 0.3, s * 0.24, s * 0.26, rng, c, ct);
  if (rng.chance(0.6)) boulder(mb, x - s * 0.02, yg + s * 0.95, z + 4, s * 0.2, s * 0.16, s * 0.18, rng, c, ct); // the one that should have fallen centuries ago
}
export function stoneBuilding(w, f, o = {}) {
  const { p, b, batch: B } = w, rng = new RNG(f.seed), x0 = f.x * T + 6, x1 = (f.x + f.w) * T - 6, yg = -f.y * T, h = f.h * T, cx = (x0 + x1) / 2, wd = x1 - x0;
  const z1 = o.z1 !== undefined ? o.z1 : -70 - rng.range(0, 40);
  if (f.kind === 'rondavel') {
    const r = Math.min(wd * 0.36, 78);
    rondavel(w, cx + rng.range(-10, 10), yg, z1 - r - 6, r, Math.min(h * 0.42, 96), rng, o.simple);
    if (wd > 190 && !o.simple) rondavel(w, x0 + 34, yg, z1 - 120, 40, 60, rng, true);
    stoneWall(w, x0, x1, yg, rng.range(34, 52), z1 + 14, 16, rng, true); groundShade(w, x0, x1, z1 + 14, 26);
  } else if (f.kind === 'kopje') {
    kopje(w, cx, yg, z1 - 90, Math.min(wd, h) * 0.9, rng);
    if (w.lvl.biome !== 'boss' && rng.chance(0.6)) tree(w, { x: f.x + f.w * rng.range(0.2, 0.8), y: f.y, kind: 'euphorbia', s: rng.range(120, 190), seed: rng.int(1, 1e6) }, { z: z1 - 20 }); // (the arena keeps a clear backdrop behind its fight)
  } else {
    stoneWall(w, x0, x1, yg, Math.min(h * 0.6, 150), z1, 44, rng, o.simple); if (!o.simple) groundShade(w, x0, x1, z1, 34);
    if (rng.chance(0.7)) conicalTower(w, rng.chance(0.5) ? x0 + 44 : x1 - 44, yg, z1 - 80, rng.range(36, 48), h + rng.range(10, 70), rng);
    if (!o.simple && w.lvl.biome !== 'boss' && rng.chance(0.5)) ringMast(w, cx, yg + Math.min(h * 0.6, 150), z1 - 22, rng.range(30, 50), rng.range(12, 18), rng);
  }
}
export function stoneBackRow(w, rng, groundRow, wetAt) {
  const { lvl } = w, W = lvl.w;
  for (const row of [{ z: -470, gap: [20, 150] }, { z: -820, gap: [40, 240] }]) {
    let tx = -18;
    while (tx < W + 18) {
      const wt = rng.int(5, 9);
      if (!wetAt(lvl, tx * T) && !wetAt(lvl, (tx + wt) * T)) {
        let gy = 0; for (let i = 0; i <= wt; i++) gy = Math.max(gy, groundRow(lvl, tx + i));
        const k = rng.next(), big = row.z < -600 ? 1.3 : 1;
        if (k < 0.3) conicalTower(w, (tx + wt / 2) * T, -gy * T, row.z - 60, rng.range(44, 64) * big, rng.range(260, 430) * big, rng);
        else { const kind = k < 0.55 ? 'kopje' : k < 0.8 ? 'rondavel' : 'ruin'; stoneBuilding(w, { x: tx, y: gy, w: wt, h: rng.int(5, 9), seed: rng.int(1, 1e6), kind }, { simple: true, z1: row.z - rng.range(0, 80) }); if (kind === 'rondavel' && rng.chance(0.7)) w.smokes.push({ x: (tx + wt / 2) * T, y: -gy * T + 120, z: row.z - 70, h: rng.range(220, 360), w: rng.range(12, 20) }); }
        if (rng.chance(0.25)) tree(w, { x: tx + wt + 1, y: gy, kind: 'baobab', s: rng.range(230, 330), seed: rng.int(1, 1e6) }, { z: row.z + rng.range(10, 50) });
      }
      tx += wt + Math.round(rng.range(row.gap[0], row.gap[1]) / T);
    }
  }
  // furthest back stand the great towers of the enclosure, far taller than anything near, with the long wall between
  let tx = -30 + rng.int(0, 20);
  while (tx < W + 30) {
    if (wetAt(lvl, tx * T) || wetAt(lvl, (tx + 12) * T)) { tx += 14; continue; }
    const gy = groundRow(lvl, Math.max(0, Math.min(W - 1, tx))), yg = -gy * T, x = tx * T;
    // each is lived in: a spiral of lit openings climbs it, and a watch fire burns on its head
    const lit = (cx, cz, r, h) => { const g = w.batch.mb('glow', cx), n = 5 + Math.floor(h / 150); for (let i = 0; i < n; i++) { const t = 0.16 + (i / n) * 0.66, a = -0.9 + (i % 4) * 0.6, rr = r * (1 - 0.3 * t) + 1.5, wx = cx + Math.sin(a) * rr, wz = cz + Math.cos(a) * rr, wy = yg + h * t; g.quad([wx - 6, wy, wz], [wx + 6, wy, wz], [wx + 6, wy + 20, wz], [wx - 6, wy + 20, wz], [Math.sin(a), 0, Math.cos(a)], [3.2, 1.9, 0.75]); } g.ball(cx, yg + h * 1.03, cz, 11, 15, 11, 6, [4.2, 1.7, 0.45]); };
    const r1 = rng.range(86, 126), h1 = rng.range(430, 900);
    conicalTower(w, x, yg, -1060, r1, h1, rng); lit(x, -1060, r1, h1);
    if (rng.chance(0.55)) { const x2 = x + rng.range(330, 520), r2 = rng.range(70, 104), h2 = rng.range(380, 720); stoneWall(w, x + 60, x2 - 40, yg, rng.range(150, 230), -1040, 70, rng, true); conicalTower(w, x2, yg, -1080, r2, h2, rng); lit(x2, -1080, r2, h2); tx += Math.round((x2 - x) / T); }
    tx += rng.int(30, 58);
  }
}
