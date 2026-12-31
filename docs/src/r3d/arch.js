// The city, modelled. Houses of battered earth with parapets, pinnacles and toron sticks; doors, windows and
// painted bands; trees, lamp posts, stalls and boats; two further rows of streets behind; and the rooms inside
// the buildings of the plane of play. The old ways of building carry the new things: ring aerials on masts,
// light strips along parapets, glowing conduits, hologram signs.
import { TILE } from '../config.js';
import { SOLID, PLAT, MAT } from '../level.js';
import { lin, mixLin } from './geo.js';
import { RNG, clamp, lerp, hash2 } from '../util.js';
import { ZF, Z_MASS, Z_EARTH } from './world.js';
import { stoneBuilding, stoneBackRow, conicalTower, stoneWall, kopje } from './arch_stone.js';

const T = TILE;
export const hdr = (c, k) => { const v = lin(c); return [v[0] * k, v[1] * k, v[2] * k]; };
export const mul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
const PAINT = ['#ead9b5', '#2f4494', '#c9552f', '#2a8f8a', '#e6a23c'];
const CLOTH = ['#2f4494', '#e6a23c', '#b53d3a', '#2a8f8a', '#ead9b5'];

// ---- small parts ----------------------------------------------------------------------------------------
export function pinnacle(mb, x, y, z, s, col, colTop) {
  mb.lathe(x, z, [[4.8 * s, y - 2], [4.4 * s, y + 6 * s], [3.2 * s, y + 13 * s], [1.7 * s, y + 19 * s], [0.5 * s, y + 23 * s]], 6, (t) => (t > 0.6 && colTop ? colTop : col), { capTop: true });
}
// a row of wooden sticks left standing out of the wall: scaffold, drain and ornament at once
export function toron(mb, xa, xb, y, z, col, colTip, step = 30, len = 19) {
  const n = Math.max(1, Math.round((xb - xa) / step));
  for (let i = 0; i <= n; i++) { const x = lerp(xa, xb, n ? i / n : 0.5); mb.limb(x, y, z - 3, x, y - 1.8, z + len, 2.7, 2.2, 6, col, colTip, true); }
}
// an opening with a round head, flat on the wall: the pane, then a raised surround
export function archPane(mb, cx, yb, w, h, z, col, colTop) {
  const r = w / 2, ys = yb + h - r, pts = [];
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; pts.push([cx + Math.cos(a) * r, ys + Math.sin(a) * r]); }
  mb.quad([cx - r, yb, z], [cx + r, yb, z], [cx + r, ys, z], [cx - r, ys, z], [0, 0, 1], col, null, col, colTop || col, colTop || col);
  mb.fanZ(cx, ys, z, pts, colTop || col);
}
export function archFrame(mb, cx, yb, w, h, z, t, col) {
  const r = w / 2, ys = yb + h - r;
  mb.box(cx - r - t, yb, z - 1, cx - r, ys, z + t * 0.9, col); mb.box(cx + r, yb, z - 1, cx + r + t, ys, z + t * 0.9, col);
  for (let i = 0; i < 8; i++) { const a0 = (i / 8) * Math.PI, a1 = ((i + 1) / 8) * Math.PI, R = r + t / 2; mb.limb(cx + Math.cos(a0) * R, ys + Math.sin(a0) * R, z + t * 0.3, cx + Math.cos(a1) * R, ys + Math.sin(a1) * R, z + t * 0.3, t * 0.62, t * 0.62, 5, col); }
}
// a painted band of triangles or lozenges, a hand's breadth proud of nothing: it is paint
export function paintBand(mb, xa, xb, y, h, z, rng) {
  const c0 = lin(rng.pick(PAINT)), c1 = lin(rng.pick(PAINT)), c2 = lin(rng.pick(PAINT)), kind = rng.int(0, 2), n = Math.max(2, Math.round((xb - xa) / (h * 1.15))), w = (xb - xa) / n;
  mb.quad([xa, y, z], [xb, y, z], [xb, y + h, z], [xa, y + h, z], [0, 0, 1], c0);
  for (let i = 0; i < n; i++) {
    const x = xa + i * w, zz = z + 0.25;
    if (kind === 0) { mb.face([x, y + 1, zz], [x + w, y + 1, zz], [x + w / 2, y + h - 1, zz], [0, 0, 1], i % 2 ? c1 : c2); }
    else if (kind === 1) { mb.face([x + w / 2, y + 1, zz], [x + w - 1, y + h / 2, zz], [x + w / 2, y + h - 1, zz], [0, 0, 1], c1); mb.face([x + w / 2, y + 1, zz], [x + w / 2, y + h - 1, zz], [x + 1, y + h / 2, zz], [0, 0, 1], c2); }
    else { mb.quad([x + 1, y + 1.5, zz], [x + w * 0.5, y + 1.5, zz], [x + w * 0.5, y + h - 1.5, zz], [x + 1, y + h - 1.5, zz], [0, 0, 1], i % 2 ? c1 : c2); }
  }
}
// a window: a lit or dark pane set in a surround, sometimes barred with a wooden lattice
export function windowAt(w, x, y, z, ww, wh, lit, rng, arched) {
  const { p, b, batch: B } = w, mb = B.mb(p.stone ? 'stone' : 'plaster', x), trim = lin(p.trim);
  if (lit) { const k = rng.range(1.5, 2.6), g = B.mb('glow', x), c = hdr(b.windowLit, k), c2 = hdr(b.windowLit, k * 0.55); if (arched) archPane(g, x, y, ww, wh, z + 0.4, c2, c); else g.quad([x - ww / 2, y, z + 0.4], [x + ww / 2, y, z + 0.4], [x + ww / 2, y + wh, z + 0.4], [x - ww / 2, y + wh, z + 0.4], [0, 0, 1], c2, null, c2, c, c);
    // the reveal: the head and one jamb of the opening stand in front of the light and read dark, so the pane sits in the wall, not on it
    const dk = B.mb('plain', x), sc = mixLin(p.dark, b.windowLit, 0.16); dk.quad([x - ww / 2, y + wh * (arched ? 0.62 : 0.84), z + 0.7], [x - ww / 2 + 2.2, y + wh * (arched ? 0.62 : 0.84), z + 0.7], [x - ww / 2 + 2.2, y, z + 0.7], [x - ww / 2, y, z + 0.7], [0, 0, 1], sc); if (!arched) dk.quad([x - ww / 2, y + wh - 2.6, z + 0.7], [x + ww / 2, y + wh - 2.6, z + 0.7], [x + ww / 2, y + wh, z + 0.7], [x - ww / 2, y + wh, z + 0.7], [0, 0, 1], sc); }
  else { const d = B.mb('plain', x), c = mixLin(p.dark, b.ambient, 0.04), c2 = mixLin(p.dark, b.ambient, 0.1); if (arched) archPane(d, x, y, ww, wh, z + 0.4, c, c2); else d.quad([x - ww / 2, y, z + 0.4], [x + ww / 2, y, z + 0.4], [x + ww / 2, y + wh, z + 0.4], [x - ww / 2, y + wh, z + 0.4], [0, 0, 1], c, null, c, c2, c2); }
  if (arched) archFrame(mb, x, y, ww, wh, z, 2.6, trim);
  else { mb.box(x - ww / 2 - 2.4, y, z - 1, x - ww / 2, y + wh, z + 2.4, trim); mb.box(x + ww / 2, y, z - 1, x + ww / 2 + 2.4, y + wh, z + 2.4, trim); mb.box(x - ww / 2 - 3.4, y + wh, z - 1, x + ww / 2 + 3.4, y + wh + 3, z + 3.2, trim); }
  mb.box(x - ww / 2 - 4, y - 3.2, z - 1, x + ww / 2 + 4, y, z + 4.4, trim);
  if (lit || rng.chance(0.55)) { const wd = B.mb('wood', x), c = lin(p.wood); for (const f of [0.33, 0.67]) wd.box(x - ww / 2 + ww * f - 0.8, y, z + 0.8, x - ww / 2 + ww * f + 0.8, y + wh - (arched ? ww * 0.3 : 0), z + 2, c); wd.box(x - ww / 2, y + wh * 0.45, z + 0.8, x + ww / 2, y + wh * 0.45 + 1.6, z + 2, c); }
}
// a ring aerial on a mast: the oldest silhouette in the far skyline, now on the nearest roofs too
export function ringMast(w, x, y, z, h, R, rng) {
  const { p, b, batch: B, lvl } = w, mb = B.mb('plain', x), g = B.mb('glow', x), tech = hdr(lvl.biome === 'boss' ? b.lamp : b.tech, 2.4);
  mb.limb(x, y, z, x, y + h + 6, z, 1.9, 1.0, 5, lin(p.wood));
  // two hoops lying flat, one above the other, on struts: seen from the street they are thin bright ellipses
  g.torus(x, y + h, z, R, 1.25, 'y', 22, 5, tech); g.torus(x, y + h - 9, z, R * 0.62, 0.9, 'y', 18, 4, mul(tech, 0.7));
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 0.4; mb.limb(x, y + h - 14, z, x + Math.cos(a) * R, y + h, z + Math.sin(a) * R, 0.6, 0.6, 4, lin(p.wood)); }
}
// a string of small lamps sagging between two points
export function lampString(w, ax, ay, az, bx, by, bz, n, rng) {
  const { p, b, batch: B } = w, sag = Math.hypot(bx - ax, by - ay, bz - az) * 0.12;
  let px = ax, py = ay, pz = az;
  for (let i = 1; i <= n; i++) {
    const t = i / n, x = lerp(ax, bx, t), y = lerp(ay, by, t) - Math.sin(t * Math.PI) * sag, z = lerp(az, bz, t);
    B.mb('plain', px).limb(px, py, pz, x, y, z, 0.5, 0.5, 4, lin(p.dark));
    if (i < n) { const c = i % 3 === 0 ? hdr(b.tech, 2.4) : hdr(b.lamp, 2.2); B.mb('glow', x).ball(x, y - 2.6, z, 1.7, 2.1, 1.7, 4, c); }
    px = x; py = y; pz = z;
  }
}

// ---- a house of the clay quarter ------------------------------------------------------------------------
// o.simple: a far-off house, with only what its silhouette and a few lit windows need
export function clayHouse(w, f, o = {}) {
  const { p, b, batch: B, lvl } = w, rng = new RNG(f.seed), simple = !!o.simple;
  const x0 = f.x * T + (o.pad === undefined ? 5 : o.pad), x1 = (f.x + f.w) * T - (o.pad === undefined ? 5 : o.pad), yg = -f.y * T, h = f.h * T, wd = x1 - x0;
  const z1 = o.z1 !== undefined ? o.z1 : -64 - rng.range(0, 44), z0 = z1 - (o.depth || rng.range(150, 215));
  const base = lin(rng.pick(p.houses)), low = mixLin(p.houseLow, p.houses[0], 0.35), top = mul(base, 1.08), side = mul(base, 0.9), sideLow = mul(low, 0.9), trim = lin(p.trim), wood = lin(p.wood), woodHi = lin(p.woodHi);
  const mb = B.mb('plaster', x0), yb = yg - 44, Y = yg + h, inX = rng.range(3.5, 6.5), inF = rng.range(2.5, 5);
  const fz = (y) => z1 - inF * clamp((y - yb) / (Y - yb), 0, 1); // where the battered front wall stands at a height
  mb.taper(x0, yb, z0, x1, Y, z1, inX, inF, 0, low, top, { side: sideLow, sideTop: side, top: lin(p.roof) });
  const X0 = x0 + inX, X1 = x1 - inX, Z1 = z1 - inF, ph = rng.range(9, 13), style = rng.int(0, 2);
  // parapet on three sides, and what stands on it
  mb.box(X0, Y, Z1 - 5, X1, Y + ph, Z1, top, { side: side, top: mul(top, 1.1) });
  mb.box(X0, Y, z0, X0 + 5, Y + ph, Z1 - 5, side, { top: mul(top, 1.05) }); mb.box(X1 - 5, Y, z0, X1, Y + ph, Z1 - 5, side, { top: mul(top, 1.05) });
  const ps = simple ? 1.15 : rng.range(0.95, 1.25);
  if (style !== 1) { for (const [px, pz] of [[X0 + 4, Z1 - 3], [X1 - 4, Z1 - 3], [X0 + 4, z0 + 6], [X1 - 4, z0 + 6]]) pinnacle(mb, px, Y + ph, pz, ps, top, mul(top, 1.12)); if (wd > 190 && style === 0) pinnacle(mb, (X0 + X1) / 2, Y + ph, Z1 - 3, ps * 0.85, top); }
  else for (let x = X0 + 3; x < X1 - 10; x += 22) mb.box(x, Y + ph, Z1 - 5, x + 11, Y + ph + 7, Z1, top);
  // lit windows
  const doorX = lerp(x0 + 30, x1 - 30, rng.range(0.15, 0.85)), dw = rng.range(26, 34), dh = rng.range(54, 66);
  for (let wy = yg + 84; wy < Y - 34; wy += rng.range(58, 70)) {
    const n = Math.max(1, Math.floor((wd - 30) / 48));
    for (let i = 0; i < n; i++) {
      if (!rng.chance(simple ? 0.5 : 0.62)) continue;
      const wx = x0 + 15 + ((i + 0.5) * (wd - 30)) / n + rng.range(-5, 5);
      if (simple) { const g = B.mb('glow', wx), lit = rng.chance(0.55), c = lit ? hdr(b.windowLit, rng.range(1.2, 2.2)) : mixLin(p.dark, b.ambient, 0.2); (lit ? g : B.mb('plain', wx)).quad([wx - 6, wy, fz(wy) + 0.5], [wx + 6, wy, fz(wy) + 0.5], [wx + 6, wy + 17, fz(wy) + 0.5], [wx - 6, wy + 17, fz(wy) + 0.5], [0, 0, 1], c); }
      else windowAt(w, wx, wy, fz(wy), rng.range(12, 15), rng.range(18, 23), rng.chance(0.55), rng, rng.chance(0.6));
    }
  }
  if (simple) { if (rng.chance(0.3)) ringMast(w, lerp(X0, X1, rng.range(0.2, 0.8)), Y + ph, (z0 + Z1) / 2, rng.range(30, 60), rng.range(12, 22), rng); return; }
  // toron sticks under the parapet, and lower down on tall walls
  const wdm = B.mb('wood', x0);
  toron(wdm, x0 + 14, x1 - 14, Y - 20, fz(Y - 20), wood, woodHi);
  if (h > 210) toron(wdm, x0 + 14, x1 - 14, Y - 20 - h * 0.34, fz(Y - 20 - h * 0.34), wood, woodHi);
  // buttresses on the widest fronts, each ending in its own pinnacle
  if (wd > 170 && style === 0) for (const bx of [x0 + wd * 0.2, x0 + wd * 0.8]) { mb.taper(bx - 7, yb, fz(yg) - 2, bx + 7, Y + ph - 2, fz(yg) + 9, 1.5, 6, 0, low, top); pinnacle(mb, bx, Y + ph - 2, Z1 + 1, 0.8, top); }
  // the door: a round-headed opening, wooden or open and lit, a step, sometimes an awning or a lantern
  if (!f.wet) {
    const zd = fz(yg + dh / 2), open = rng.chance(0.45);
    if (open) { archPane(B.mb('glow', doorX), doorX, yg, dw, dh, zd + 0.4, hdr(b.windowLit, 0.5), hdr(b.windowLit, 1.5)); B.mb('wood', doorX).box(doorX - dw / 2, yg, zd + 0.6, doorX - dw / 2 + 3, yg + dh - dw * 0.42, zd + dw * 0.55, mul(wood, 0.7), { side: woodHi }); const pc = hdr(b.windowLit, 0.34); B.mb('pool', doorX).quad([doorX - dw * 1.5, yg + 0.9, zd + 78], [doorX + dw * 1.5, yg + 0.9, zd + 78], [doorX + dw * 1.5, yg + 0.9, zd - 10], [doorX - dw * 1.5, yg + 0.9, zd - 10], [0, 1, 0], pc); }
    else { const dm = B.mb('wood', doorX); archPane(dm, doorX, yg, dw, dh, zd + 0.4, mul(wood, 0.8), woodHi); for (const fx of [-0.25, 0.25]) dm.box(doorX + dw * fx - 0.7, yg, zd + 0.4, doorX + dw * fx + 0.7, yg + dh - dw * 0.4, zd + 1.3, mul(wood, 0.6)); }
    archFrame(mb, doorX, yg, dw, dh, zd, 4, trim);
    mb.box(doorX - dw / 2 - 9, yg - 6, zd - 2, doorX + dw / 2 + 9, yg + 3.5, zd + 15, mul(trim, 0.8));
    if (rng.chance(0.5)) { // awning on two poles
      const cl = B.mb('cloth', doorX), ya = yg + dh + 16, c1 = lin(rng.pick(CLOTH)), c2 = lin(rng.pick(CLOTH)), n = 5, aw = dw + 26;
      for (let i = 0; i < n; i++) { const xa = doorX - aw / 2 + (i * aw) / n, xb = xa + aw / n, c = i % 2 ? c1 : c2; cl.quad([xa, ya - 16, zd + 40], [xb, ya - 16, zd + 40], [xb, ya, zd + 1], [xa, ya, zd + 1], [0, 0.93, 0.37], c); cl.quad([xa, ya - 22, zd + 40], [xb, ya - 22, zd + 40], [xb, ya - 16, zd + 40], [xa, ya - 16, zd + 40], [0, 0, 1], mul(c, 0.85)); }
      for (const sx of [-1, 1]) wdm.limb(doorX + sx * (aw / 2 - 2), yg, zd + 38, doorX + sx * (aw / 2 - 2), ya - 16, zd + 38, 1.5, 1.3, 5, wood);
    } else if (rng.chance(0.7)) { // a lantern on a bracket by the door
      const lx = doorX + (dw / 2 + 13) * rng.sign(), ly = yg + dh - 4;
      wdm.limb(lx, ly + 10, zd, lx, ly + 10, zd + 9, 0.9, 0.9, 4, wood); wdm.limb(lx, ly + 10, zd + 9, lx, ly + 4, zd + 9, 0.5, 0.5, 4, wood);
      B.mb('glow', lx).lathe(lx, zd + 9, [[0.8, ly - 6], [3.4, ly - 3.5], [4.2, ly], [3.2, ly + 3], [0.9, ly + 4.6]], 6, hdr(b.lamp, 2.6));
      w.lamps.push({ x: lx, y: ly, z: zd + 16, r: 210, i: 0.55 });
    }
  }
  // a painted band across the front
  if (rng.chance(0.75)) { const by = f.wet && rng.chance(0.5) ? yg + rng.range(8, 16) : Y - 44, bh = rng.range(11, 16); paintBand(B.mb('plain', x0), x0 + 5, x1 - 5, by, bh, fz(by + bh / 2) + 0.9, rng); }
  groundShade(w, x0 - 4, x1 + 4, z1);
  // an upper room set back on the roof
  let roofX = lerp(X0 + 20, X1 - 20, rng.next());
  if (wd > 140 && rng.chance(0.62)) {
    const uw = wd * rng.range(0.42, 0.62), ux0 = rng.chance(0.5) ? X0 + 4 : X1 - 4 - uw, uh = rng.range(62, 104), uz1 = Z1 - rng.range(14, 40), uz0 = z0 + 8, uc = mul(base, rng.range(0.92, 1.08));
    mb.taper(ux0, Y, uz0, ux0 + uw, Y + uh, uz1, 3, 2.5, 0, mul(uc, 0.85), mul(uc, 1.06), { side: mul(uc, 0.75), sideTop: mul(uc, 0.92), top: lin(p.roof) });
    mb.box(ux0 + 3, Y + uh, uz1 - 6, ux0 + uw - 3, Y + uh + 8, uz1 - 2.5, mul(uc, 1.08));
    for (const px of [ux0 + 6, ux0 + uw - 6]) pinnacle(mb, px, Y + uh + 8, uz1 - 5, 0.8, mul(uc, 1.1));
    toron(wdm, ux0 + 12, ux0 + uw - 12, Y + uh - 15, uz1 - 2, wood, woodHi, 22, 9);
    windowAt(w, ux0 + uw / 2 + rng.range(-10, 10), Y + 22, uz1 - 1, 13, 20, rng.chance(0.7), rng, true);
    roofX = ux0 > X0 + 10 ? lerp(X0 + 14, ux0 - 10, 0.5) : lerp(ux0 + uw + 10, X1 - 14, 0.5);
  }
  // what the roof carries: a ring aerial, sun petals, water jars or a line of washing
  const gear = rng.int(0, 4), rz = lerp(z0 + 30, Z1 - 30, rng.range(0.3, 0.8));
  if (gear === 0) ringMast(w, roofX, Y, rz, rng.range(34, 62), rng.range(13, 22), rng);
  else if (gear === 1) { const pm = B.mb('plain', roofX), g = B.mb('glow', roofX); pm.limb(roofX, Y, rz, roofX, Y + 30, rz, 1.6, 1.2, 5, wood); for (const a of [-0.9, 0, 0.9]) { const cx = roofX + Math.sin(a) * 17, cy = Y + 34 + Math.cos(a) * 7; pm.box(cx - 8, cy - 1, rz - 12, cx + 8, cy + 1, rz + 12, lin('#1c2a4a'), { top: lin('#2a4a7a') }); g.box(cx - 8.3, cy + 1, rz + 11.6, cx + 8.3, cy + 1.7, rz + 12.4, hdr(b.tech, 1.6)); } }
  else if (gear === 2) { const pm = B.mb('plaster', roofX); for (let i = 0; i < 3; i++) { const jx = roofX + (i - 1) * 17, s = rng.range(0.8, 1.2); pm.lathe(jx, rz + (i % 2) * 9, [[4 * s, Y], [8.5 * s, Y + 7 * s], [9 * s, Y + 13 * s], [5 * s, Y + 20 * s], [3.4 * s, Y + 22 * s], [4.6 * s, Y + 24 * s]], 8, mixLin(p.houses[i % p.houses.length], p.trim, 0.3)); } }
  else if (gear === 3) { const cl = B.mb('cloth', roofX), xa = roofX - 26, xb = roofX + 26; wdm.limb(xa, Y, rz, xa, Y + 32, rz, 1.2, 1, 4, wood); wdm.limb(xb, Y, rz, xb, Y + 32, rz, 1.2, 1, 4, wood); wdm.limb(xa, Y + 31, rz, xb, Y + 31, rz, 0.4, 0.4, 4, wood); for (let i = 0; i < 4; i++) { const cx = xa + 6 + i * 12, c = lin(rng.pick(CLOTH)), hh = rng.range(14, 24); cl.quad([cx, Y + 31 - hh, rz], [cx + 9.5, Y + 31 - hh, rz], [cx + 9.5, Y + 31, rz], [cx, Y + 31, rz], [0, 0, 1], mul(c, 0.8), null, mul(c, 0.8), c, c); } }
  // new light on old walls: a strip along the parapet, or a conduit down the front
  if (rng.chance(0.4)) B.mb('glow', x0).box(X0 + 6, Y - 1.2, Z1, X1 - 6, Y + 0.6, Z1 + 0.8, hdr(b.tech, 1.5));
  else if (rng.chance(0.4)) { const cx = rng.chance(0.5) ? x0 + 12 : x1 - 12, g = B.mb('glow', cx); B.mb('plain', cx).box(cx - 1.6, yg, fz(yg) + 0.2, cx + 1.6, Y - 30, fz(Y - 30) + 2.2, lin(p.dark)); for (let y = yg + 24; y < Y - 40; y += 38) g.box(cx - 2.4, y, fz(y) + 2, cx + 2.4, y + 3, fz(y) + 3.2, hdr(b.tech, 2.2)); }
  // rain spouts through the parapet
  for (let i = 0; i < 2; i++) { const sx = lerp(X0 + 16, X1 - 16, rng.next()); wdm.limb(sx, Y - 3, Z1 - 4, sx, Y - 6, Z1 + 15, 2, 1.7, 5, wood, woodHi, true); }
  return { x0, x1, z1, door: f.wet ? null : doorX };
}

// ---- what stands about at the foot of a house: jars, crates, sacks, a bench, a handcart, a lit bollard ---
function clutter(w, x0, x1, z, rng, skipX) {
  const { p, b, batch: B, lvl } = w, A = lvl.art, wood = lin(p.wood), hi = lin(p.woodHi), n = rng.int(1, 3);
  for (let i = 0; i < n; i++) {
    const x = lerp(x0 + 18, x1 - 18, rng.next()), tx = Math.floor(x / T);
    if (skipX !== null && Math.abs(x - skipX) < 34) continue;
    if (tx < 1 || tx >= lvl.w - 1 || A.surf[tx] !== A.surf[tx - 1] || A.surf[tx] !== A.surf[tx + 1] || lvl.matAt(tx, A.surf[tx]) !== MAT.earth) continue;
    const y = -A.surf[tx] * T, k = rng.int(0, 5), pm = B.mb('plain', x), wm = B.mb('wood', x);
    if (k === 0) for (let j = 0; j < rng.int(2, 3); j++) { const s2 = rng.range(0.7, 1.25), jx = x + (j - 1) * 15 * s2, jz = z + (j % 2) * 9; pm.lathe(jx, jz, [[4 * s2, y], [8.6 * s2, y + 7 * s2], [9.2 * s2, y + 13 * s2], [5 * s2, y + 20 * s2], [3.6 * s2, y + 22 * s2], [4.8 * s2, y + 24 * s2]], 9, (t) => (t > 0.55 && t < 0.68 ? lin('#ead9b5') : mixLin(p.houses[j % p.houses.length], p.trim, 0.25))); }
    else if (k === 1) { const s2 = rng.range(15, 21); wm.box(x - s2 / 2, y, z - s2 / 2, x + s2 / 2, y + s2, z + s2 / 2, hi, { side: wood, top: mul(hi, 1.1) }); for (const f of [0.25, 0.75]) wm.box(x - s2 / 2 - 0.5, y + s2 * f - 1, z + s2 / 2, x + s2 / 2 + 0.5, y + s2 * f + 1, z + s2 / 2 + 0.7, wood); if (rng.chance(0.5)) wm.box(x - s2 * 0.35 + 3, y + s2, z - s2 * 0.35, x + s2 * 0.35 + 3, y + s2 * 1.7, z + s2 * 0.35, mul(hi, 0.9), { side: wood }); }
    else if (k === 2) for (let j = 0; j < 3; j++) pm.ball(x + (j - 1) * 13 + (j === 1 ? 0 : 0), y + (j === 1 ? 15 : 6), z + (j === 1 ? 0 : 3), 9.5, 6.6, 7.5, 5, mixLin('#b9a27a', p.trim, rng.range(0, 0.5)));
    else if (k === 3) { wm.box(x - 24, y + 11, z - 6, x + 24, y + 13.6, z + 6, hi, { side: wood }); for (const sx of [-18, 18]) wm.box(x + sx - 2.5, y, z - 5, x + sx + 2.5, y + 11, z + 5, wood); }
    else if (k === 4) { // a handcart
      wm.box(x - 22, y + 12, z - 11, x + 16, y + 15, z + 11, hi, { side: wood }); wm.box(x - 22, y + 15, z - 11, x - 20, y + 23, z + 11, wood); wm.box(x - 22, y + 15, z - 11, x + 16, y + 23, z - 9.4, wood); wm.box(x - 22, y + 15, z + 9.4, x + 16, y + 23, z + 11, wood);
      for (const sz of [-12.6, 12.6]) { pm.torus(x - 6, y + 9, z + sz, 8.2, 1.3, 'z', 14, 5, lin(p.dark)); pm.limb(x - 6, y + 9, z + sz - 1, x - 6, y + 9, z + sz + 1, 1.8, 1.8, 6, hi); wm.limb(x + 16, y + 14, z + sz * 0.7, x + 38, y + 20, z + sz * 0.7, 1.1, 1, 4, wood); }
      for (let j = 0; j < 4; j++) pm.ball(x - 14 + j * 8, y + 18, z + (j % 2 ? 3 : -3), 4.6, 4, 4.6, 4, lin(rng.pick(['#e6a23c', '#c9552f', '#7a9a3a'])));
    } else { // a bollard that lights the way: the old kerbstone, wired
      pm.lathe(x, z, [[4.6, y], [4, y + 14], [3.2, y + 19], [1.2, y + 21]], 7, lin(p.houseLow), { capTop: true });
      B.mb('glow', x).torus(x, y + 15, z, 4.3, 0.8, 'y', 12, 4, hdr(b.tech, 2.2));
    }
  }
}
// ---- under the street: the conduits that feed the lamps show where the ground is cut ------------------
function conduits(w) {
  const { p, b, batch: B, lvl } = w, W = lvl.w, glowC = hdr(b.tech, 1.25), z = ZF + 2.2, dark = lin(p.dark), box = mixLin(p.houseLow, p.trim, 0.25);
  let run = [];
  const flush = () => {
    if (run.length >= 6) {
      B.mb('plain', run[0][0]).pipe(run, 3.6, 7, (t) => dark);
      B.mb('flow', run[0][0]).pipe(run.map((q) => [q[0], q[1] + 1.2, q[2] + 3.1]), 1.25, 5, glowC);
      for (let i = 1; i < run.length - 1; i += 2) { const q = run[i]; B.mb('plain', q[0]).box(q[0] - 2.2, q[1] - 5.4, z - 2.4, q[0] + 2.2, q[1] + 5.4, z + 4.4, box); } // clamps bolted to the cut
      for (let i = 2; i < run.length - 1; i += 6) { const q = run[i]; B.mb('plain', q[0]).box(q[0] - 9, q[1] - 7, z - 2, q[0] + 9, q[1] + 7, z + 5.4, box, { top: mul(box, 1.25) }); B.mb('glow', q[0]).box(q[0] - 5, q[1] - 1.8, z + 5.4, q[0] + 5, q[1] + 1.8, z + 6, hdr(b.tech, 2.2)); }
    }
    run = [];
  };
  for (let tx = 0; tx < W; tx++) {
    const s2 = groundRow(lvl, tx), ok = s2 < lvl.h - 3 && lvl.get(tx, s2) === SOLID && lvl.get(tx, s2 - 1) !== SOLID && lvl.get(tx, s2 + 2) === SOLID && lvl.matAt(tx, s2 + 2) === MAT.earth && !wetAt(lvl, tx * T + 16);
    if (!ok) { flush(); continue; }
    if (run.length && Math.abs(-s2 * T - 52 - run[run.length - 1][1]) > 40) flush(); // a step in the street: the pipe does not climb it
    run.push([tx * T + 16, -s2 * T - 52 - Math.sin(tx * 0.37) * 7, z]);
    if (run.length >= 13) { const last = run[run.length - 1]; flush(); run.push(last); }
  }
  flush();
}
// ---- the near edge of the picture: clumps of tall dry grass between the lens and the street, far out of focus
function foreground(w) {
  const { p, batch: B, lvl } = w, W = lvl.w, rng = new RNG(lvl.seed * 7 + 3), reed = mul(mixLin(p.dark, p.grass, 0.35), 0.5), tip = mul(mixLin(p.dark, p.grass, 0.6), 0.7);
  const low = (tx) => { let r = 0; for (let i = -4; i <= 4; i++) r = Math.max(r, groundRow(lvl, clamp(tx + i, 0, W - 1))); return r; };
  let tx = -20 + rng.int(0, 10);
  while (tx < W + 20) {
    // rooted well below the frame and standing a little short of the street's level, so the blades never cross the fight
    const cx = tx * T, yT = -low(tx) * T - 26, z = 250 + rng.range(0, 70), m = B.mb('far', cx), n = rng.int(9, 15);
    for (let i = 0; i < n; i++) { const a = rng.range(-0.55, 0.55), h2 = rng.range(150, 250), bx = cx + (i - n / 2) * rng.range(4, 7); m.pipe([[bx, yT - 230, z], [bx + Math.sin(a) * h2 * 0.25, yT - 230 + h2 * 0.6, z + rng.range(-6, 6)], [bx + Math.sin(a) * h2 * 0.6, yT - 230 + h2, z + rng.range(-10, 10)]], [2.6, 1.9, 0.3], 4, (t) => (t > 0.6 ? tip : reed)); }
    tx += rng.int(16, 30);
  }
}
// ---- flat roofs you can run across: what people keep up there, well back from the edge -----------------
function roofDress(w, d) {
  const { p, b, batch: B, lvl } = w, rng = new RNG((d.x * 13 + d.y * 7 + lvl.seed) | 0), X0 = d.x, X1 = d.x + (d.len || 4) * T, Y = -d.y, wd = X1 - X0;
  const mb = B.mb(p.stone ? 'stone' : 'plaster', X0), c = lin(p.wall), top = lin(p.wallTop), wood = lin(p.wood), zb = Z_MASS;
  // a low wall along the back, corner pinnacles, and a stair-head
  mb.box(X0 + 2, Y, zb, X1 - 2, Y + 13, zb + 7, c, { top });
  if (!p.stone) for (const px of [X0 + 7, X1 - 7]) pinnacle(mb, px, Y + 13, zb + 4, 0.9, top);
  if (wd > 150) { const sx = rng.chance(0.5) ? X0 + 10 : X1 - 64; mb.box(sx, Y, zb + 8, sx + 54, Y + 50, zb + 62, mul(c, 0.92), { top }); B.mb('plain', sx).quad([sx + 16, Y, zb + 62.4], [sx + 38, Y, zb + 62.4], [sx + 38, Y + 36, zb + 62.4], [sx + 16, Y + 36, zb + 62.4], [0, 0, 1], lin(p.dark)); }
  const k = rng.int(0, 3), rx = lerp(X0 + 30, X1 - 30, rng.next()), rz = rng.range(-190, -110);
  if (k === 0) ringMast(w, rx, Y, rz, rng.range(34, 60), rng.range(13, 20), rng);
  else if (k === 1) for (let j = 0; j < 3; j++) { const s2 = rng.range(0.8, 1.3); B.mb('plain', rx).lathe(rx + (j - 1) * 19, rz + (j % 2) * 12, [[4 * s2, Y], [8.6 * s2, Y + 7 * s2], [9.2 * s2, Y + 13 * s2], [5 * s2, Y + 20 * s2], [3.6 * s2, Y + 22 * s2], [4.8 * s2, Y + 24 * s2]], 9, mixLin(p.houses[j % p.houses.length], p.trim, 0.3)); }
  else if (k === 2 && !p.stone) { const cl = B.mb('cloth', rx), wm = B.mb('wood', rx), xa = rx - 30, xb = rx + 30; wm.limb(xa, Y, rz, xa, Y + 34, rz, 1.2, 1, 4, wood); wm.limb(xb, Y, rz, xb, Y + 34, rz, 1.2, 1, 4, wood); wm.limb(xa, Y + 33, rz, xb, Y + 33, rz, 0.4, 0.4, 4, wood); for (let i = 0; i < 5; i++) { const cx = xa + 5 + i * 11, cc = lin(rng.pick(CLOTH)), hh = rng.range(14, 26); cl.quad([cx, Y + 33 - hh, rz], [cx + 9, Y + 33 - hh, rz], [cx + 9, Y + 33, rz], [cx, Y + 33, rz], [0, 0, 1], mul(cc, 0.8), null, mul(cc, 0.8), cc, cc); } }
  else { const pm = B.mb('plain', rx), g = B.mb('glow', rx); pm.limb(rx, Y, rz, rx, Y + 28, rz, 1.6, 1.2, 5, wood); for (const a of [-0.9, 0, 0.9]) { const cx = rx + Math.sin(a) * 17, cy = Y + 32 + Math.cos(a) * 7; pm.box(cx - 8, cy - 1, rz - 12, cx + 8, cy + 1, rz + 12, lin('#1c2a4a'), { top: lin('#2a4a7a') }); g.box(cx - 8.3, cy + 1, rz + 11.6, cx + 8.3, cy + 1.7, rz + 12.4, hdr(b.tech, 1.6)); } }
}
// ---- a fire bowl: the warm light of the granite districts ----------------------------------------------
export function brazier(w, x, y, z) {
  const { p, b, batch: B } = w, mb = B.mb('stone', x), g = B.mb('glow', x);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283 + 0.5; mb.limb(x + Math.cos(a) * 9, y - 2, z + Math.sin(a) * 9, x + Math.cos(a) * 3, y + 20, z + Math.sin(a) * 3, 1.6, 1.4, 5, lin(p.houseLow)); }
  mb.lathe(x, z, [[3, y + 17], [9.5, y + 21], [12, y + 26], [11, y + 26.6], [7, y + 23]], 10, lin(p.houses[0]));
  for (const [dx, dz, h, r, k] of [[0, 0, 20, 6, 3.2], [-4, 2, 13, 4.2, 2.4], [4.4, -1.5, 15, 4.4, 2.6], [1, 3.6, 10, 3.4, 2.2]]) g.limb(x + dx, y + 23, z + dz, x + dx * 0.4, y + 23 + h, z + dz * 0.4, r, 0.3, 6, [k * 1.0, k * 0.42, k * 0.1], [k * 1.2, k * 0.8, k * 0.3]);
  w.lamps.push({ x, y: y + 58, z: z + 16, r: 480, i: 1.2, color: '#ff9440' });
}

// darkness gathered on the ground along the foot of a wall
export function groundShade(w, xa, xb, zw, reach = 34) {
  const { batch: B, lvl } = w, A = lvl.art;
  for (let tx = Math.floor(xa / T); tx <= Math.floor(xb / T); tx++) {
    if (tx < 0 || tx >= lvl.w || lvl.matAt(tx, A.surf[tx]) !== MAT.earth) continue;
    const y = -A.surf[tx] * T + 0.5, x0 = Math.max(xa, tx * T), x1 = Math.min(xb, (tx + 1) * T);
    if (x1 - x0 < 1) continue;
    B.mb('contact', x0).quad([x0, y, zw + reach], [x1, y, zw + reach], [x1, y, zw], [x0, y, zw], [0, 1, 0], [0, 0, 0], [0, 1, 1, 1, 1, 0, 0, 0]);
  }
}
// ---- trees ----------------------------------------------------------------------------------------------
export function tree(w, tr, o = {}) {
  const { p, batch: B, lvl } = w, rng = new RNG(tr.seed), x = tr.x * T, y = -tr.y * T - 6, tx0 = Math.floor(tr.x);
  // a plank walk above this spot? then the tree stands well back, so no deck runs through its crown
  let under = false;
  if (o.z === undefined) for (let dx = -4; dx <= 4 && !under; dx++) for (let dy = 2; dy <= 10; dy++) if (lvl.get(tx0 + dx, tr.y - dy) === PLAT) { under = true; break; }
  const s = tr.s * (under ? 0.92 : 1), z = o.z !== undefined ? o.z : under ? -150 - rng.range(0, 40) : -58 - rng.range(0, 48);
  const mb = B.mb('plain', x), tk = B.mb('plaster', x), bark = lin(p.bark), leaf = lin(p.leaf), leafHi = lin(p.leafHi);
  // a crown is several masses, not one: each a little different in size, tone and height
  const clump = (cx, cy, cz, r, flat) => {
    for (let k = 0; k < (o.z !== undefined ? 2 : 3); k++) {
      const a = rng.range(0, 6.28), d = k ? r * rng.range(0.45, 0.8) : 0, rr = r * (k ? rng.range(0.55, 0.8) : 1), t = rng.range(0.84, 1.14);
      mb.ball(cx + Math.cos(a) * d, cy + (k ? rng.range(-0.15, 0.4) * r * flat : 0), cz + Math.sin(a) * d * 0.7, rr, rr * flat, rr * 0.8, o.z !== undefined ? 4 : 5, (u, v) => { const c = v > 0.62 ? leafHi : v > 0.38 ? mixLin(p.leaf, p.leafHi, (v - 0.38) / 0.24) : leaf; return [c[0] * t, c[1] * t, c[2] * t]; });
    }
  };
  // a limb that leaves along one line and arrives along another: start, a point it is pulled towards, end
  const bough = (a, c, e, r0, r1) => {
    const pts = [], rad = [];
    for (let i = 0; i <= 4; i++) { const t = i / 4, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * e[0], u * u * a[1] + 2 * u * t * c[1] + t * t * e[1], u * u * a[2] + 2 * u * t * c[2] + t * t * e[2]]); rad.push(lerp(r0, r1, t)); }
    mb.pipe(pts, rad, 5, (t) => mixLin(p.bark, p.barkHi, 0.15 + t * 0.5));
  };
  if (tr.kind === 'baobab') {
    const r = s * 0.15, th = s * 0.6, ph = rng.range(0, 6.28);
    tk.lathe(x, z, [[r * 1.42, y - 4], [r * 1.12, y + th * 0.1], [r * 1.0, y + th * 0.28], [r * 0.98, y + th * 0.5], [r * 0.9, y + th * 0.74], [r * 0.74, y + th * 0.92], [r * 0.5, y + th * 1.02], [r * 0.24, y + th * 1.09]], 22,
      (t, u) => mixLin(p.bark, p.barkHi, 0.12 + t * 0.2 + 0.16 * Math.sin(u * 6.283 * 5 + ph)), { capTop: true, wobble: (t, u) => 1 + (0.085 * Math.sin(u * 6.283 * 5 + ph) + 0.035 * Math.sin(u * 6.283 * 11 + ph * 2)) * (1 - t * 0.5) + (t < 0.15 ? (0.15 - t) * 1.2 * Math.max(0, Math.sin(u * 6.283 * 5 + ph)) : 0) });
    const n = rng.int(6, 8);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rng.range(-0.3, 0.3), ca = Math.cos(a), sa = Math.sin(a) * 0.75, out = rng.range(0.2, 0.34) * s, up = rng.range(0.14, 0.28) * s;
      const st = [x + ca * r * 0.42, y + th * 0.95, z + sa * r * 0.42], en = [x + ca * out, y + th * 0.98 + up, z + sa * out];
      bough(st, [x + ca * out * 0.9, y + th * 0.98 + up * 0.1, z + sa * out * 0.9], en, s * 0.04, s * 0.016);  // out along the level, then up
      mb.ball(st[0], st[1], st[2], s * 0.046, s * 0.04, s * 0.046, 4, mixLin(p.bark, p.barkHi, 0.3)); mb.ball(en[0], en[1], en[2], s * 0.02, s * 0.02, s * 0.02, 3, mixLin(p.bark, p.barkHi, 0.5)); // collars at the joints
      for (let k = 0; k < 2; k++) { // each bough forks, and each fork carries a tuft of leaves
        const a2 = a + (k ? 0.7 : -0.6) + rng.range(-0.2, 0.2), l2 = rng.range(0.08, 0.14) * s, tip = [en[0] + Math.cos(a2) * l2, en[1] + l2 * 0.75, en[2] + Math.sin(a2) * l2 * 0.75];
        bough(en, [en[0] + Math.cos(a2) * l2 * 0.8, en[1] + l2 * 0.15, en[2] + Math.sin(a2) * l2 * 0.6], tip, s * 0.015, s * 0.006);
        clump(tip[0], tip[1] + s * 0.02, tip[2], s * rng.range(0.062, 0.09), 0.6);
      }
    }
  } else if (tr.kind === 'acacia') {
    const lean = rng.range(-0.14, 0.14) * s, th = s * 0.55, tx = x + lean, cy = y + s * 0.8;
    bough([x, y, z], [x - lean * 0.6, y + th * 0.55, z], [tx, y + th, z], s * 0.046, s * 0.03);
    const n = rng.int(4, 5);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rng.range(-0.3, 0.3), ca = Math.cos(a), sa = Math.sin(a) * 0.75, out = rng.range(0.2, 0.33) * s, en = [tx + ca * out, cy - s * 0.04, z + sa * out];
      bough([tx, y + th - 3, z], [tx + ca * out * 0.35, cy - s * 0.02, z + sa * out * 0.35], en, s * 0.024, s * 0.011); // up from the fork, then out flat under the crown
      for (let k = 0; k < 2; k++) { const a2 = a + (k ? 0.8 : -0.8), l2 = rng.range(0.08, 0.13) * s, tip = [en[0] + Math.cos(a2) * l2, en[1] + s * 0.012, en[2] + Math.sin(a2) * l2 * 0.75]; bough(en, [(en[0] + tip[0]) / 2, en[1] + s * 0.02, (en[2] + tip[2]) / 2], tip, s * 0.011, s * 0.005); clump(tip[0], cy + rng.range(-0.01, 0.02) * s, tip[2], s * rng.range(0.1, 0.14), 0.3); }
    }
    clump(tx, cy + s * 0.02, z, s * 0.17, 0.3);
  } else { // candelabra euphorbia: a short stout trunk; arms that rise, fork and rise again to a dense rounded head
    const th = s * 0.32, g1 = mixLin(p.leaf, p.bark, 0.3), g2 = mixLin(p.leafHi, p.leaf, 0.35), R = s * 0.3;
    mb.limb(x, y, z, x, y + th, z, s * 0.05, s * 0.04, 7, bark, g1);
    const n = rng.int(5, 6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rng.range(-0.25, 0.25), ca = Math.cos(a), sa = Math.sin(a) * 0.75, o1 = R * rng.range(0.45, 0.7), mid = [x + ca * o1, y + th + s * 0.2, z + sa * o1];
      mb.pipe([[x, y + th - 4, z], [x + ca * o1 * 0.8, y + th + s * 0.05, z + sa * o1 * 0.8], mid], [s * 0.03, s * 0.027, s * 0.024], 6, (t) => g1);
      for (let k = 0; k < 3; k++) { // each arm forks into three that climb to the surface of the crown
        const a2 = a + (k - 1) * 0.7 + rng.range(-0.15, 0.15), o2 = R * rng.range(0.55, 1.0), hh = s * (0.92 - 0.3 * (o2 / R) * (o2 / R)) + rng.range(-0.03, 0.03) * s, tip = [x + Math.cos(a2) * o2, y + hh, z + Math.sin(a2) * o2 * 0.75];
        mb.pipe([mid, [lerp(mid[0], tip[0], 0.75), mid[1] + s * 0.06, lerp(mid[2], tip[2], 0.75)], [tip[0], lerp(mid[1], tip[1], 0.6), tip[2]], tip], [s * 0.022, s * 0.02, s * 0.019, s * 0.016], 6, (t) => (t > 0.7 ? g2 : g1));
        mb.ball(tip[0], tip[1], tip[2], s * 0.018, s * 0.016, s * 0.018, 3, g2);
      }
    }
  }
}

// ---- street furniture -----------------------------------------------------------------------------------
// a cone of lit air under a lamp: dust in the beam
export function lightCone(w, x, y, z, yFloor, k = 1) {
  const { b, batch: B } = w, h = y - yFloor; if (h < 20) return;
  const top = hdr(b.lamp, 0.36 * k), R = Math.min(96, h * 0.62);
  // the cone runs all the way to the floor, thinning as it widens, and ends in a pool of light
  B.mb('cone', x).lathe(x, z, [[R, yFloor + 0.5], [R * 0.72, yFloor + h * 0.28], [R * 0.4, yFloor + h * 0.62], [4, y - 3]], 18, (t) => mul(top, 0.16 + 0.84 * t * t));
  const pc = hdr(b.lamp, 0.42 * k), py = yFloor + 0.9, rx = R * 1.5, rz = Math.min(60, R * 0.9);
  B.mb('pool', x).quad([x - rx, py, z + rz], [x + rx, py, z + rz], [x + rx, py, z - rz], [x - rx, py, z - rz], [0, 1, 0], pc);
}
function lampPost(w, po) {
  const { p, b, batch: B } = w, X = po.x * T, y = -po.y * T, z = -46, hgt = 4.4 * T, wood = lin(p.wood), hi = lin(p.woodHi);
  const mb = B.mb('wood', X), pm = B.mb('plain', X);
  mb.limb(X, y - 6, z, X, y + hgt, z, 3.6, 2.5, 7, wood, hi);
  mb.lathe(X, z, [[5.4, y - 1], [5, y + 5], [3.7, y + 7]], 7, wood);
  const rng = new RNG(po.seed);
  for (const f of [0.3, 0.42, 0.54]) pm.lathe(X, z, [[3.9 - f, y + hgt * f], [4.3 - f, y + hgt * f + 2.5], [3.9 - f, y + hgt * f + 5]], 7, lin(rng.pick(PAINT)));
  // the arm and the gourd lantern that hangs from it
  mb.limb(X - 4, y + hgt - 2, z, X + 18, y + hgt + 3, z + 2, 1.5, 1.2, 5, wood);
  const lx = X + 16, ly = y + 4.1 * T, lz = z + 2;
  mb.limb(lx, y + hgt + 2.4, lz, lx, ly + 8, lz, 0.45, 0.45, 4, wood);
  B.mb('glow', lx).lathe(lx, lz, [[0.9, ly - 9], [4.8, ly - 6], [6.6, ly], [5.2, ly + 5], [1.8, ly + 8]], 8, (t) => hdr(b.lamp, 1.6 + t * 1.6));
  mb.lathe(lx, lz, [[2.2, ly + 7.4], [1.2, ly + 9.5]], 6, wood, { capTop: true });
  lightCone(w, lx, ly - 8, lz, y);
  w.lamps.push({ x: lx, y: ly, z: lz + 16, r: 380, i: 1 });
}
function stall(w, s) {
  const { p, b, batch: B, lvl } = w, rng = new RNG(s.seed), X0 = s.x * T, X1 = (s.x + s.len) * T, yg = -s.y * T, Y = -(s.y - 4) * T, wood = lin(p.wood), hi = lin(p.woodHi);
  const cl = B.mb('cloth', X0), mb = B.mb('wood', X0), c1 = lin(rng.pick(CLOTH)), c2 = lin(rng.pick(CLOTH.filter((c) => lin(c) !== c1)));
  // the awning you can stand on: striped cloth over a frame, a scalloped edge hanging at the front
  const n = Math.max(3, Math.round((X1 - X0) / 16)), sw = (X1 - X0 + 12) / n;
  for (let i = 0; i < n; i++) {
    const xa = X0 - 6 + i * sw, xb = xa + sw, c = i % 2 ? c1 : c2;
    cl.quad([xa, Y, 26], [xb, Y, 26], [xb, Y + 5, -60], [xa, Y + 5, -60], [0, 1, 0.06], c);
    cl.quad([xa, Y - 4.5, 26.5], [xb, Y - 4.5, 26.5], [xb, Y, 26.5], [xa, Y, 26.5], [0, 0, 1], mul(c, 0.82));
    cl.face([xa, Y - 4.5, 26.5], [(xa + xb) / 2, Y - 8.5, 26.5], [xb, Y - 4.5, 26.5], [0, 0, 1], mul(c, 0.82));
  }
  mb.box(X0 - 6, Y - 3, -60, X1 + 6, Y - 0.5, -57, wood); mb.box(X0 - 6, Y - 3, 23, X1 + 6, Y - 0.5, 26, wood);
  // two tall posts behind the lane carry it; ropes run from their heads to the front corners, above the fight
  for (const px of [X0 - 3, X1 + 3]) { mb.limb(px, yg - 4, -57, px, Y + 44, -57, 2.6, 1.9, 6, wood, hi); mb.limb(px, Y + 42, -57, px, Y - 1, 24, 0.55, 0.55, 4, lin(p.dark)); mb.limb(px, Y + 42, -57, px + (px < X0 ? 30 : -30), Y - 1, -57, 0.5, 0.5, 4, lin(p.dark)); }
  // the table behind the lane and what is for sale on it
  const tz0 = -56, tz1 = -30, ty = yg + 26;
  mb.box(X0 + 4, ty - 4, tz0, X1 - 4, ty, tz1, hi, { front: wood, side: wood }); for (const px of [X0 + 8, X1 - 8]) for (const pz of [tz0 + 3, tz1 - 3]) mb.box(px - 2, yg - 2, pz - 2, px + 2, ty - 4, pz + 2, wood);
  const pm = B.mb('plain', X0);
  for (let x = X0 + 14; x < X1 - 10; x += rng.range(15, 22)) {
    const k = rng.int(0, 3), z = lerp(tz0 + 8, tz1 - 6, rng.next());
    if (k === 0) pm.lathe(x, z, [[3.4, ty], [6.4, ty + 5], [6.8, ty + 10], [3.6, ty + 15], [2.8, ty + 17], [3.6, ty + 18.5]], 7, mixLin(p.houses[1], p.trim, rng.range(0.1, 0.6)));
    else if (k === 1) { pm.lathe(x, z, [[5, ty], [7.4, ty + 7], [7.8, ty + 8]], 8, lin('#b08a54')); const fc = lin(rng.pick(['#e6a23c', '#c9552f', '#7a9a3a', '#d8c060'])); for (let j = 0; j < 5; j++) pm.ball(x + rng.range(-3.6, 3.6), ty + 8.4 + rng.range(0, 2.4), z + rng.range(-3, 3), 2.3, 2.3, 2.3, 3, fc); }
    else if (k === 2) for (let j = 0; j < 3; j++) pm.box(x - 7, ty + j * 3.2, z - 5, x + 7, ty + j * 3.2 + 2.9, z + 5, lin(rng.pick(CLOTH)));
    else pm.lathe(x, z, [[2.6, ty], [4.6, ty + 3], [2, ty + 9], [1.6, ty + 13], [2.4, ty + 14]], 6, lin(rng.pick(PAINT)));
  }
  // a lamp under the cloth
  const lx = (X0 + X1) / 2, ly = Y - 22;
  mb.limb(lx, Y - 2, -36, lx, ly + 5, -36, 0.4, 0.4, 4, wood);
  B.mb('glow', lx).lathe(lx, -36, [[0.8, ly - 6], [3.6, ly - 3], [4.4, ly + 1], [1.6, ly + 5]], 6, hdr(b.lamp, 2.4));
  w.lamps.push({ x: lx, y: ly - 4, z: -22, r: 250, i: 0.7 });
}
function boat(w, bt) {
  const { p, b, batch: B, lvl } = w, rng = new RNG(bt.seed), X0 = bt.x * T - 14, X1 = (bt.x + bt.len) * T + 14, Y = -bt.y * T, mb = B.mb('wood', X0), pm = B.mb('plain', X0);
  const wood = lin(p.wood), hi = lin(p.woodHi), stripe = lin(rng.pick(CLOTH)), zc = -8, N = 12, st = [];
  for (let i = 0; i <= N; i++) { const t = i / N, e = Math.sin(t * Math.PI), hw = 4 + 21 * Math.pow(e, 0.55), rise = Math.pow(Math.abs(t - 0.5) * 2, 3) * 13; st.push({ x: lerp(X0, X1, t), hw, top: Y + 2 + rise, keel: Y - 9 - 24 * Math.pow(e, 0.6) }); }
  for (let i = 0; i < N; i++) {
    const a = st[i], c = st[i + 1];
    for (const sd of [1, -1]) {
      const za = zc + sd * a.hw, zb = zc + sd * c.hw, q = sd > 0 ? [[a.x, a.keel, zc], [c.x, c.keel, zc], [c.x, c.top, zb], [a.x, a.top, za]] : [[c.x, c.keel, zc], [a.x, a.keel, zc], [a.x, a.top, za], [c.x, c.top, zb]];
      mb.quad(q[0], q[1], q[2], q[3], [0, -0.45, sd * 0.89], mul(wood, 0.7), null, mul(wood, 0.7), hi, hi);
      const s0 = sd > 0 ? [[a.x, a.top - 3.4, za + 0.3], [c.x, c.top - 3.4, zb + 0.3], [c.x, c.top, zb + 0.3], [a.x, a.top, za + 0.3]] : [[c.x, c.top - 3.4, zb - 0.3], [a.x, a.top - 3.4, za - 0.3], [a.x, a.top, za - 0.3], [c.x, c.top, zb - 0.3]];
      pm.quad(s0[0], s0[1], s0[2], s0[3], [0, 0, sd], stripe);
    }
    mb.quad([a.x, Y, zc + a.hw - 1.5], [c.x, Y, zc + c.hw - 1.5], [c.x, Y, zc - c.hw + 1.5], [a.x, Y, zc - a.hw + 1.5], [0, 1, 0], hi);
  }
  for (let x = X0 + 30; x < X1 - 20; x += 34) mb.box(x - 2.5, Y - 0.2, zc - 20, x + 2.5, Y + 2.6, zc + 20, wood);
  { const wt = lvl.water.find((q) => (X0 + X1) / 2 > q.x0 && (X0 + X1) / 2 < q.x1); if (wt) { const wy = -wt.y + 0.5; for (const sd of [1, -1]) B.mb('contact', X0).quad(sd > 0 ? [X0 + 8, wy, zc + 46] : [X1 - 8, wy, zc - 46], sd > 0 ? [X1 - 8, wy, zc + 46] : [X0 + 8, wy, zc - 46], sd > 0 ? [X1 - 8, wy, zc] : [X0 + 8, wy, zc], sd > 0 ? [X0 + 8, wy, zc] : [X1 - 8, wy, zc], [0, 1, 0], [0, 0, 0], [0, 1, 1, 1, 1, 0, 0, 0]); } }
  // a lantern on a staff at the prow
  const lx = X1 - 3, ly = Y + 30;
  mb.limb(lx - 8, Y + 6, zc, lx, ly, zc, 1.3, 1, 5, wood);
  B.mb('glow', lx).ball(lx, ly + 4, zc, 3.6, 4.4, 3.6, 5, hdr(b.tech, 2.6));
  w.lamps.push({ x: lx, y: ly + 4, z: zc + 12, r: 230, i: 0.55, color: b.tech });
}

// ---- the streets behind: two more rows of the city, simpler with distance -----------------------------
function groundRow(lvl, tx) { // the row of the street at a column: the first earth from the top
  tx = clamp(tx, 0, lvl.w - 1);
  for (let ty = 0; ty < lvl.h; ty++) if (lvl.get(tx, ty) === SOLID && lvl.matAt(tx, ty) === MAT.earth) return ty;
  return lvl.h;
}
function wetAt(lvl, x) { for (const wt of lvl.water) if (x > wt.x0 - 20 && x < wt.x1 + 20) return true; return false; }
function backRows(w) {
  const { p, b, batch: B, lvl } = w, rng = new RNG(lvl.seed * 3 + 17), W = lvl.w;
  B.far = true;
  if (p.stone) { stoneBackRow(w, rng, groundRow, wetAt); B.far = false; return; }
  for (const row of [{ z: -470, d: 200, hMin: 5, hMax: 10, gap: [14, 120] }, { z: -800, d: 280, hMin: 7, hMax: 15, gap: [30, 220] }]) {
    let tx = -18;
    while (tx < W + 18) {
      const wt = rng.int(4, 9), cx = (tx + wt / 2) * T;
      if (!wetAt(lvl, tx * T) && !wetAt(lvl, (tx + wt) * T)) {
        let gy = 0; for (let i = 0; i <= wt; i++) gy = Math.max(gy, groundRow(lvl, tx + i));
        const z1 = row.z - rng.range(0, 90);
        if (rng.chance(0.22)) tower(w, cx, -gy * T, z1 - 40, rng.range(300, 520) * (row.z < -600 ? 1.25 : 1), rng);
        else { const hh = rng.int(row.hMin, row.hMax); clayHouse(w, { x: tx, y: gy, w: wt, h: hh, seed: rng.int(1, 1e6) }, { simple: true, z1, depth: row.d, pad: 2 }); if (rng.chance(0.3)) w.smokes.push({ x: cx + rng.range(-30, 30), y: -gy * T + hh * T - 6, z: z1 - row.d * 0.5, h: rng.range(260, 420), w: rng.range(16, 26) }); }
        if (rng.chance(0.3)) tree(w, { x: tx + wt + 1, y: gy, kind: rng.chance(0.5) ? 'baobab' : 'acacia', s: rng.range(220, 330), seed: rng.int(1, 1e6) }, { z: z1 + rng.range(10, 60) });
      }
      tx += wt + Math.round(rng.range(row.gap[0], row.gap[1]) / T);
    }
  }
  // Furthest back, on the shore, stand the city's great works: tall towers in twos and threes, some joined high up
  // by a lit bridge, and between them the long wall of a great hall.
  {
    const z = -1040, g = B.mb('glow', 0);
    let tx = -30 + rng.int(0, 20);
    while (tx < W + 30) {
      if (wetAt(lvl, tx * T) || wetAt(lvl, (tx + 12) * T)) { tx += 14; continue; }
      const gy = groundRow(lvl, clamp(tx, 0, W - 1)), yg = -gy * T, x = tx * T, kind = rng.next();
      if (kind < 0.55) { // towers, and now and then a bridge between two of them
        const h1 = rng.range(620, 900), x2 = x + rng.range(230, 330), h2 = rng.range(560, 860);
        tower(w, x, yg, z, h1, rng, 1.9); tower(w, x2, yg, z - 30, h2, rng, 1.7);
        if (rng.chance(0.6)) {
          const yb = yg + Math.min(h1, h2) * rng.range(0.48, 0.62), mb = B.mb('plaster', x), c = mixLin(p.houseLow, p.houses[0], 0.5);
          mb.box(x + 30, yb, z - 22, x2 - 30, yb + 34, z - 2, c, { top: mixLin(p.houseLow, p.houses[0], 0.8) });
          for (let bx = x + 46; bx < x2 - 50; bx += 22) g.quad([bx, yb + 11, z - 1.4], [bx + 11, yb + 11, z - 1.4], [bx + 11, yb + 24, z - 1.4], [bx, yb + 24, z - 1.4], [0, 0, 1], hdr(b.windowLit, 2.4));
        }
        tx += Math.round((x2 - x) / T) + rng.int(14, 30);
      } else { // a great hall: one long high wall with a row of lit openings and pinnacles
        const wt = rng.int(16, 24), hh = rng.int(11, 16);
        clayHouse(w, { x: tx, y: gy, w: wt, h: hh, seed: rng.int(1, 1e6) }, { simple: true, z1: z, depth: 300, pad: 2 });
        w.smokes.push({ x: x + wt * T * 0.5, y: yg + hh * T - 6, z: z - 150, h: rng.range(420, 600), w: rng.range(30, 44) });
        tx += wt + rng.int(16, 34);
      }
    }
  }
  B.far = false;
}
// ---- the country beyond the last street --------------------------------------------------------------
// Three more rows of the city stand on the far ground, each larger and fainter than the one before. Each river is
// bridged twice while it still runs straight and carries a few craft; and where it has drawn aside, something tall
// stands on the bank that faces the lens and closes the view down the water.
function farLit(w, cx, cz, r, h, yg) { // a spiral of lit openings up a tower, and a watch fire on its head
  const g = w.batch.mb('glow', cx), n = 5 + Math.floor(h / 150);
  for (let i = 0; i < n; i++) { const t = 0.16 + (i / n) * 0.66, a = -0.9 + (i % 4) * 0.6, rr = r * (1 - 0.3 * t) + 1.5, wx = cx + Math.sin(a) * rr, wz = cz + Math.cos(a) * rr, wy = yg + h * t; g.quad([wx - 6, wy, wz], [wx + 6, wy, wz], [wx + 6, wy + 20, wz], [wx - 6, wy + 20, wz], [Math.sin(a), 0, Math.cos(a)], [3.2, 1.9, 0.75]); }
  g.ball(cx, yg + h * 1.03, cz, 11, 15, 11, 6, [4.2, 1.7, 0.45]);
}
function bridge(w, r, z) {
  const { p, b, batch: B } = w, F = w.far, xa = r.tx0 * T - 16, xb = r.tx1 * T + 16, N = 14, hw = 17;
  const yL = F.land(r.tx0 - 2, r.tx0 - 1, z, z), yR = F.land(r.tx1, r.tx1 + 1, z, z), rise = (xb - xa) * 0.15, yMid = (yL + yR) / 2 + rise, spring = r.y + 6;
  const mb = B.mb(p.stone ? 'stone' : 'plaster', xa), g = B.mb('glow', xa), wd = B.mb('wood', xa), c = mixLin(p.wall, p.wallLow, 0.35), cl = mixLin(p.wall, p.wallLow, 0.7), ct = lin(p.wallTop), cp = mixLin(p.wall, p.lip, 0.3);
  const deck = (t) => lerp(yL, yR, t) + Math.sin(t * Math.PI) * rise, under = (t) => spring + Math.pow(Math.sin(t * Math.PI), 0.7) * (yMid - 16 - spring);
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, x0 = lerp(xa, xb, t0), x1 = lerp(xa, xb, t1), d0 = deck(t0), d1 = deck(t1), u0 = Math.min(under(t0), d0 - 10), u1 = Math.min(under(t1), d1 - 10);
    mb.quad([x0, d0, z + hw], [x1, d1, z + hw], [x1, d1, z - hw], [x0, d0, z - hw], [0, 1, 0], ct);                                   // the way across
    mb.quad([x0, u0, z + hw], [x1, u1, z + hw], [x1, d1, z + hw], [x0, d0, z + hw], [0, 0, 1], cl, null, cl, c, c);                 // its face, down to the arch
    mb.quad([x0, d0, z + hw + 0.6], [x1, d1, z + hw + 0.6], [x1, d1 + 9, z + hw + 0.6], [x0, d0 + 9, z + hw + 0.6], [0, 0, 1], cp); // the parapet
  }
  // lamps along it, and a thread of light under the parapet's coping, so that it reads as a bridge by night and through haze
  for (const t of [0.08, 0.29, 0.5, 0.71, 0.92]) { const x = lerp(xa, xb, t), y = deck(t) + 9; wd.limb(x, y, z + hw, x, y + 26, z + hw, 1.6, 1.2, 5, lin(p.wood)); g.ball(x, y + 30, z + hw, 4.6, 5.6, 4.6, 5, hdr(t === 0.5 ? b.tech : b.lamp, 3.0)); }
  for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N, x0 = lerp(xa, xb, t0), x1 = lerp(xa, xb, t1), d0 = deck(t0) + 9, d1 = deck(t1) + 9; g.quad([x0, d0 - 2.2, z + hw + 1], [x1, d1 - 2.2, z + hw + 1], [x1, d1, z + hw + 1], [x0, d0, z + hw + 1], [0, 0, 1], hdr(b.lamp, 1.15)); }
}
// a domed hall: a drum, a dome, a spike, and lit arches round the drum
function domeHall(w, x, yg, z, r, h, rng) {
  const { p, b, batch: B } = w, mb = B.mb('plaster', x), c0 = lin(rng.pick(p.houses)), cl = mixLin(p.houseLow, p.houses[0], 0.4);
  mb.lathe(x, z, [[r * 1.05, yg - 30], [r, yg + h * 0.5], [r * 1.03, yg + h * 0.53], [r * 0.97, yg + h * 0.6], [r * 0.86, yg + h * 0.74], [r * 0.62, yg + h * 0.88], [r * 0.3, yg + h * 0.97], [r * 0.07, yg + h], [r * 0.03, yg + h * 1.14]], 12, (t) => mixLin(cl, c0, 0.25 + t * 0.75), { capTop: true });
  const g = B.mb('glow', x);
  for (let i = 0; i < 5; i++) { const a = -1.0 + i * 0.5, wx = x + Math.sin(a) * (r + 1.5), wz = z + Math.cos(a) * (r + 1.5), wy = yg + h * 0.16, hw2 = r * 0.075; if (rng.chance(0.8)) g.quad([wx - hw2, wy, wz], [wx + hw2, wy, wz], [wx + hw2, wy + h * 0.17, wz], [wx - hw2, wy + h * 0.17, wz], [Math.sin(a), 0, Math.cos(a)], hdr(b.windowLit, 2.3)); }
}
function farCountry(w) {
  const { p, b, batch: B, lvl } = w, F = w.far; if (!F) return;
  const rng = new RNG(lvl.seed * 5 + 29), W = lvl.w, lean = w.stage && w.stage.tier >= 2;
  B.far = true;
  // each row has its own cast, so the rows read as rows: houses with a few domes; then towers and domes; then great works
  const rows = [{ z: -1300, d: 200, hMin: 9, hMax: 16, gap: [50, 260], tw: 0.16, dm: 0.22, big: 1.5 }, { z: -1720, d: 220, hMin: 11, hMax: 20, gap: [80, 360], tw: 0.42, dm: 0.3, big: 1.9 }, { z: -2150, d: 240, hMin: 13, hMax: 24, gap: [110, 460], tw: 0.5, dm: 0.25, big: 2.3 }];
  for (const row of (lean ? rows.slice(0, 2) : rows)) {
    let tx = -76 + rng.int(0, 16);
    while (tx < W + 76) {
      const wt = rng.int(6, 12), z1 = row.z - rng.range(0, 70);
      if (!F.wet(tx - 2, tx + wt + 2, z1 + 20, z1 - row.d - 20)) {
        const yg = F.land(tx, tx + wt, z1, z1 - row.d), cx = (tx + wt / 2) * T, k = rng.next();
        if (p.stone) {
          if (k < 0.42) { const r = rng.range(52, 84) * row.big * 0.62, h = rng.range(320, 620) * row.big * 0.7; conicalTower(w, cx, yg, z1 - 70, r, h, rng); farLit(w, cx, z1 - 70, r, h, yg); }
          else if (k < 0.72) stoneWall(w, tx * T, (tx + wt) * T, yg, rng.range(150, 260) * row.big * 0.6, z1, 70, rng, true);
          else kopje(w, cx, yg, z1 - 60, rng.range(150, 230) * row.big * 0.7, rng);
        } else if (k < row.tw) tower(w, cx, yg, z1 - 70, rng.range(380, 640) * row.big * 0.75, rng, row.big * 0.9);
        else if (k < row.tw + row.dm) domeHall(w, cx, yg, z1 - 90, rng.range(70, 110) * row.big * 0.8, rng.range(230, 360) * row.big * 0.8, rng);
        else {
          const hh = rng.int(row.hMin, row.hMax); clayHouse(w, { x: tx, y: -yg / T, w: wt, h: hh, seed: rng.int(1, 1e6) }, { simple: true, z1, depth: row.d, pad: 2 });
          if (rng.chance(0.22)) w.smokes.push({ x: cx + rng.range(-30, 30), y: yg + hh * T - 6, z: z1 - row.d * 0.5, h: rng.range(320, 520), w: rng.range(22, 34) });
        }
        if (rng.chance(0.25)) tree(w, { x: tx + wt + 2, y: -yg / T, kind: p.stone ? 'baobab' : rng.chance(0.5) ? 'baobab' : 'acacia', s: rng.range(280, 420), seed: rng.int(1, 1e6) }, { z: z1 + rng.range(10, 60) });
      }
      tx += wt + Math.round(rng.range(row.gap[0], row.gap[1]) / T);
    }
  }
  for (const r of F.rivers) {
    const xa = r.tx0 * T, xb = r.tx1 * T, mid = (xa + xb) / 2;
    bridge(w, r, F.zNear(0) - 104); if (!lean) bridge(w, r, F.zNear(0) - 400);
    for (let i = 0; i < 3; i++) { // craft on the water, each with a lamp at the masthead
      const z = F.zNear(0) - 200 - i * 120 - rng.range(0, 50), x = mid + rng.range(-0.28, 0.28) * (xb - xa), y = r.y, s = rng.range(1.3, 1.9), dir = rng.chance(0.5) ? 1 : -1;
      const mb = B.mb('plain', x), hull = lin(p.wood), sail = mixLin(p.lip, p.houses[2 % p.houses.length], 0.4);
      mb.prism([[x - 26 * s, y + 5 * s], [x + 30 * s, y + 6.5 * s], [x + 22 * s, y - 2 * s], [x - 20 * s, y - 2 * s]], z - 5 * s, z + 5 * s, hull, lin(p.dark));
      mb.limb(x - 2 * s, y + 5 * s, z, x + 4 * s * dir, y + 52 * s, z, 0.9 * s, 0.6 * s, 4, hull);
      mb.quad([x - 2 * s, y + 9 * s, z + 0.5], [x + 4 * s * dir, y + 50 * s, z + 0.5], [x + (4 + 26 * dir) * s, y + 13 * s, z + 0.5], [x + (4 + 26 * dir) * s, y + 13 * s, z + 0.5], [0, 0, 1], sail);
      B.mb('glow', x).ball(x + 4 * s * dir, y + 54 * s, z, 2.2 * s, 2.2 * s, 2.2 * s, 4, hdr(b.lamp, 3.2));
    }
    // where the river has left its first line altogether, the bank that faces the lens carries the tallest thing in sight
    let k = 0; while (k < F.N - 1) { const sp = F.span(r, k); if (sp[0] >= r.tx1 || sp[1] <= r.tx0) break; k++; }
    const zl = F.zNear(k) - 90, yg = F.land(r.tx0, r.tx1, zl, zl - 60);
    if (p.stone) { conicalTower(w, mid, yg, zl, 120, 860, rng); farLit(w, mid, zl, 120, 860, yg); stoneWall(w, mid - 330, mid + 330, yg, 190, zl + 60, 70, rng, true); }
    else { tower(w, mid, yg, zl, 940, rng, 2.5); tower(w, mid + (r.dir > 0 ? -1 : 1) * 250, yg, zl - 40, 620, rng, 1.8); }
  }
  B.far = false;
}
// a tall tapering tower of earth, bristling with toron, a ring aerial alight at its head
function tower(w, x, yg, z, h, rng, girth = 1) {
  const { p, b, batch: B } = w, mb = B.mb('plaster', x), c = lin(rng.pick(p.houses)), r = rng.range(34, 52) * girth;
  mb.lathe(x, z, [[r, yg - 40], [r * 0.86, yg + h * 0.3], [r * 0.66, yg + h * 0.72], [r * 0.52, yg + h * 0.9], [r * 0.3, yg + h * 0.97], [r * 0.12, yg + h * 1.02]], 10, (t) => mixLin(p.houseLow, p.houses[0], 0.3 + t * 0.7), { capTop: true });
  const wd = B.mb('wood', x), wood = lin(p.wood);
  for (let k = 0; k < 5; k++) { const t = 0.2 + k * 0.15, rr = lerp(r * 0.92, r * 0.56, t), y = yg + h * t; for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + k; wd.limb(x + Math.cos(a) * rr * 0.9, y, z + Math.sin(a) * rr * 0.9, x + Math.cos(a) * (rr + 9), y - 1, z + Math.sin(a) * (rr + 9), 1.9, 1.5, 4, wood); } }
  const g = B.mb('glow', x);
  for (let k = 0; k < 4; k++) if (rng.chance(0.7)) { const y = yg + h * (0.3 + k * 0.14), rr = lerp(r * 0.9, r * 0.6, 0.3 + k * 0.14); g.quad([x - 4, y, z + rr + 0.6], [x + 4, y, z + rr + 0.6], [x + 4, y + 13, z + rr + 0.6], [x - 4, y + 13, z + rr + 0.6], [0, 0, 1], hdr(b.windowLit, 1.8)); }
  g.torus(x, yg + h * 0.93, z, r * 0.75, 1.5, 'y', 26, 5, hdr(b.tech, 2.2));
  g.ball(x, yg + h * 1.04, z, 3.5, 3.5, 3.5, 4, hdr(b.tech, 3.4));
}

// ---- the buildings of the plane of play: what their cut faces carry ------------------------------------
// ---- the spire: a slender tower just behind the way that reaches its balconies out over it. The balconies are
// the ledges of the level; the tower is what holds them up, and its lit doors say there is a way to each.
function spire(w, d) {
  const { p, b, batch: B, lvl } = w, rng = new RNG(lvl.seed * 31 + d.x), x = d.x + T / 2, yg = -d.y, top = -d.rows[d.rows.length - 1] * T;
  const h = top - yg + 5 * T, z = -152, r0 = 70, rAt = (y) => lerp(r0, r0 * 0.5, clamp((y - yg) / h, 0, 1));
  if (p.stone) conicalTower(w, x, yg, z, r0, h * 1.02, rng);
  else {
    const mb = B.mb('plaster', x), wd = B.mb('wood', x), wood = lin(p.wood), g = B.mb('glow', x);
    mb.lathe(x, z, [[r0 * 1.12, yg - 40], [r0, yg + 30], [rAt(yg + h * 0.5), yg + h * 0.5], [rAt(yg + h * 0.88), yg + h * 0.88], [r0 * 0.34, yg + h * 0.97], [r0 * 0.12, yg + h * 1.03]], 12, (t) => mixLin(p.houseLow, p.houses[0], 0.25 + t * 0.75), { capTop: true });
    for (let k = 0; k < 9; k++) { const y = yg + h * (0.1 + k * 0.095), rr = rAt(y); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + k * 0.7; wd.limb(x + Math.cos(a) * rr * 0.9, y, z + Math.sin(a) * rr * 0.9, x + Math.cos(a) * (rr + 11), y - 1, z + Math.sin(a) * (rr + 11), 2.1, 1.6, 4, wood); } }
    g.torus(x, yg + h * 0.93, z, r0 * 0.62, 1.7, 'y', 28, 5, hdr(b.tech, 2.2));
    g.ball(x, yg + h * 1.05, z, 4, 4, 4, 5, hdr(b.tech, 3.4));
  }
  // at each balcony: a lit doorway in the tower, a corbel table under the deck, and two raking struts
  const wd = B.mb('wood', x), wood = lin(p.wood), hi = lin(p.woodHi), g = B.mb('glow', x);
  d.rows.forEach((row, i) => {
    const y = -row * T, zf = z + rAt(y) - 1, half = (i === d.rows.length - 1 ? 3.5 : 2.5) * T;
    archPane(g, x, y, 22, 40, zf + 2.2, hdr(b.windowLit, 0.5), hdr(b.windowLit, 1.6));
    archFrame(B.mb(p.stone ? 'stone' : 'plaster', x), x, y, 22, 40, zf + 2.6, 4, lin(p.trim));
    wd.box(x - half + 6, y - 19, zf - 4, x + half - 6, y - 12, -60, wood, { top: hi });
    for (const sx of [-1, 1]) { const bx = x + sx * (half - 20); wd.limb(bx, y - 14, 6, bx, y - 78, zf - 6, 3.2, 3.6, 6, wood, hi); wd.limb(bx, y - 14, -30, bx, y - 46, zf - 4, 2.6, 2.8, 6, wood); }
    w.lamps.push({ x, y: y + 34, z: zf + 24, r: 230, i: 0.55 });
  });
  // From the crown a rope of lamps hangs down the tower's face, far enough to be seen from the street: there is
  // something up there, and this is the way to it.
  {
    const rows = d.rows, yTop = -rows[rows.length - 1] * T - 14, yLow = -rows[rows.length - 2] * T + 150, xr = x + 62, zr = 8, rope = B.mb('plain', x), lit = B.mb('glow', x);
    rope.limb(xr, yTop, zr, xr, yLow, zr, 0.8, 0.8, 4, lin(p.dark));
    for (let y = yTop - 26, i = 0; y > yLow; y -= 46, i++) lit.ball(xr, y, zr, 3.4, 4.4, 3.4, 5, hdr(i % 2 ? b.tech : b.lamp, 2.6));
    lit.ball(xr, yLow - 8, zr, 5.5, 5.5, 5.5, 6, hdr(b.lamp, 3.2));
  }
}

function dressMasses(w) {
  const { p, b, batch: B, lvl } = w, A = lvl.art, W = lvl.w, H = lvl.h, wood = lin(p.wood), woodHi = lin(p.woodHi), top = lin(p.wallTop);
  const adobe = (x, y) => x >= 0 && x < W && y >= 0 && y < H && lvl.get(x, y) === SOLID && lvl.matAt(x, y) !== MAT.earth;
  const bay = (x) => { const m = x % 11; return m === 2 || m === 7 || (m === 9 && hash2(Math.floor(x / 11), 5, lvl.seed) < 0.35); }; // where a buttress stands: bays of five and six, now and then a narrow one
  const roomAt = (x, y) => lvl.rooms.some((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
  const inner = (x, y, n) => { for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) if (!adobe(x + dx, y + dy)) return false; return true; };
  for (let ty = 1; ty < H - 1; ty++) for (let tx = 1; tx < W - 1; tx++) {
    if (!adobe(tx, ty)) continue;
    const x0 = tx * T, yT = -ty * T, hsh = hash2(tx, ty, lvl.seed), d0 = ty - A.runTop[ty * W + tx], open = lvl.get(tx, ty - 1) !== SOLID;
    // corners of an open roof carry a pinnacle; the wall below the roof line carries toron
    if (open && lvl.get(tx, ty - 1) === 0) {
      const l = !adobe(tx - 1, ty) && lvl.get(tx - 1, ty) !== SOLID, r = !adobe(tx + 1, ty) && lvl.get(tx + 1, ty) !== SOLID;
      if (!p.stone) { if (l) pinnacle(B.mb('plaster', x0), x0 + 6, yT, ZF - 7, 0.7, top); if (r) pinnacle(B.mb('plaster', x0), x0 + T - 6, yT, ZF - 7, 0.7, top); }
    }
    // a coping along every open top: the wall's own shadow line
    if (open && lvl.get(tx, ty - 1) === 0) B.mb(p.stone ? 'stone' : 'plaster', x0).box(x0 - (adobe(tx - 1, ty) ? 0 : 1.5), yT - 5, ZF - 1, x0 + T + (adobe(tx + 1, ty) ? 0 : 1.5), yT + 1.2, ZF + 3, lin(p.lip), { top: lin(p.wallTop) });
    // toron in two staggered rows, the lower sticks longer
    if (!p.stone && adobe(tx - 1, ty) && adobe(tx + 1, ty) && adobe(tx, ty + 1)) {
      if (d0 === 1) B.mb('wood', x0).limb(x0 + 16, yT - 12, ZF - 3, x0 + 16, yT - 13.8, ZF + 15, 2.7, 2.2, 6, wood, woodHi, true);
      if (d0 === 4 && !bay(tx)) B.mb('wood', x0).limb(x0, yT - 10, ZF - 3, x0, yT - 12, ZF + 19, 2.9, 2.3, 6, wood, woodHi, true);
    }
    // a string course every few tiles down: a low raised band the light can catch
    if (!p.stone && (d0 === 2 || d0 === 6) && adobe(tx, ty + 1)) B.mb('plaster', x0).box(x0, yT - T - 2.2, ZF - 1, x0 + T, yT - T + 2.2, ZF + 1.5, mixLin(p.wall, p.lip, 0.3), { top: lin(p.lip) });
    if (!p.stone && !bay(tx) && ty <= A.street[tx] - 1 && inner(tx, ty, 1) && d0 >= 2 && hsh < 0.1 && !inner(tx, ty, 3)) windowAt(w, x0 + 16, yT - 27, ZF, 13, 21, hash2(tx, ty, 7) < 0.6, new RNG((hsh * 1e6) | 0), !p.stone);
    // pilasters every few tiles tie the big walls together from ground to parapet
    if (!p.stone && bay(tx) && adobe(tx - 1, ty) && adobe(tx + 1, ty)) { const mbp = B.mb('plaster', x0), out = Math.min(6.5, 2.6 + d0 * 0.5); mbp.box(x0 + 9, yT - T, ZF - 1, x0 + 23, yT, ZF + out, mixLin(p.wall, p.wallLow, clamp(d0 / 8, 0, 1) * 0.6), { top: lin(p.wallTop) }); if (open && lvl.get(tx, ty - 1) === 0 && !roomAt(tx, ty - 1)) pinnacle(mbp, x0 + 16, yT, ZF + 0.5, 1.0, top, lin(p.lip)); } // each buttress stands further out towards its foot
    // where the wall is cut open on a room, the cut is dressed with a pale reveal
    if (lvl.get(tx, ty + 1) === 0 && adobe(tx, ty)) B.mb('plaster', x0).box(x0, yT - T - 0.5, ZF - 2, x0 + T, yT - T + 5, ZF + 2.6, lin(p.lip));
    if (lvl.get(tx + 1, ty) === 0 && tx + 1 < W && roomAt(tx + 1, ty)) B.mb('plaster', x0).box(x0 + T - 5, yT - T, ZF - 2, x0 + T + 0.5, yT, ZF + 2.6, lin(p.lip));
    if (lvl.get(tx - 1, ty) === 0 && tx - 1 >= 0 && roomAt(tx - 1, ty)) B.mb('plaster', x0).box(x0 - 0.5, yT - T, ZF - 2, x0 + 5, yT, ZF + 2.6, lin(p.lip));
    if (!p.stone && d0 === 3 && inner(tx, ty, 1) && hash2(Math.floor(tx / 5), ty, 3) < 0.3 && tx % 5 === 0) { let n = 0; while (n < 5 && inner(tx + n, ty, 1)) n++; if (n >= 3) paintBand(B.mb('plain', x0), x0, x0 + n * T, yT - 22, 12, ZF + 0.5, new RNG((hsh * 1e6) | 0)); }
  }
}

// ---- rooms: the insides of halls and towers, seen through the cut ---------------------------------------
function room(w, r) {
  const { p, b, batch: B, lvl } = w, rng = new RNG(r.x0 * 131 + r.y0 * 17 + lvl.seed), zb = Z_MASS + 46;
  const x0 = r.x0 * T, x1 = (r.x1 + 1) * T, yc = -r.y0 * T, yf = -(r.y1 + 1) * T, mb = B.mb(p.stone ? 'stone' : 'plaster', x0), cT = lin(p.room), cB = lin(p.roomLow);
  const wood = lin(p.wood), hi = lin(p.woodHi), pools = []; // where lamp light falls on the back wall: [x, y, reach, strength]
  const wallAt = () => { // the back wall, laid as a grid so that each lamp's pool of light can be worked into it
    const warm = lin(b.lamp), g = 16, tone = (x, y) => { const t = (y - yf) / Math.max(1, yc - yf), c = [lerp(cB[0], cT[0], t), lerp(cB[1], cT[1], t), lerp(cB[2], cT[2], t)]; let k = 0; for (const q of pools) { const d = Math.hypot(x - q[0], (y - q[1]) * 1.15) / q[2]; if (d < 1) k += (1 - d) * (1 - d) * q[3]; } k = Math.min(k, 1.5); return [c[0] * (1 + k * 1.6) + warm[0] * k * 0.1, c[1] * (1 + k * 1.2) + warm[1] * k * 0.07, c[2] * (1 + k * 0.7) + warm[2] * k * 0.03]; };
    for (let x = x0; x < x1; x += g) for (let y = yf; y < yc; y += g) { const xe = Math.min(x1, x + g), ye = Math.min(yc, y + g); B.mb(p.stone ? 'stone' : 'plaster', x).quad([x, y, zb], [xe, y, zb], [xe, ye, zb], [x, ye, zb], [0, 0, 1], tone(x, y), null, tone(xe, y), tone(xe, ye), tone(x, ye)); }
  };
  const roofed = lvl.get((r.x0 + r.x1) >> 1, r.y0 - 1) === SOLID, wallKey = p.stone ? 'stone' : 'plaster';
  // The wall that the cut has taken away still keeps the sun out: a sheet that draws nothing but throws shadow.
  B.mb('proxy', x0).quad([x0 - T, yf, ZF + 1], [x1 + T, yf, ZF + 1], [x1 + T, yc, ZF + 1], [x0 - T, yc, ZF + 1], [0, 0, 1], [0, 0, 0]);
  // darkness gathers along the foot of the back wall, and under the ceiling where it meets the wall
  for (let x = x0; x < x1; x += 4 * T) { const xe = Math.min(x1, x + 4 * T); B.mb('contact', x).quad([x, yf + 0.6, zb + 36], [xe, yf + 0.6, zb + 36], [xe, yf + 0.6, zb], [x, yf + 0.6, zb], [0, 1, 0], [0, 0, 0], [0, 1, 1, 1, 1, 0, 0, 0]); if (roofed) B.mb('contact', x).quad([x, yc - 26, zb + 0.6], [xe, yc - 26, zb + 0.6], [xe, yc, zb + 0.6], [x, yc, zb + 0.6], [0, 0, 1], [0, 0, 0], [0, 1, 1, 1, 1, 0, 0, 0]); }
  // roof beams run from front to back: their sawn ends show in the cut (only where there is a roof to carry)
  if (roofed) for (let x = x0 + 24; x < x1 - 8; x += 56) B.mb('wood', x).limb(x, yc - 5.5, zb, x, yc - 5.5, ZF - 2, 4.6, 4.6, 7, wood, hi, true);
  // where a doorway opens at an end of the room, the end wall stands behind the lane as a pier, so what is above rests on something
  for (const [col, xw] of [[r.x0 - 1, x0], [r.x1 + 1, x1]]) {
    if (lvl.get(col, r.y1) === SOLID) continue;
    const m2 = B.mb(wallKey, xw), cw = mixLin(p.wall, p.wallLow, 0.35), ct = lin(p.wall);
    m2.box(xw - 10, yf, zb, xw + 10, yc, -42, cw, { front: ct, top: ct });
    m2.box(xw - 11.5, yf, -44, xw + 11.5, yc, -40, lin(p.lip));
    // and from the pier a beam runs out under the storey above, with a raking strut beneath it: nothing overhead hangs on air
    // (only where a storey does stand above this end: a bracket that carries nothing is worse than none)
    if (lvl.get(xw === x0 ? r.x0 : r.x1, r.y0 - 1) !== SOLID) continue;
    const wd2 = B.mb('wood', xw); wd2.box(xw - 5.5, yc - 12, -42, xw + 5.5, yc, ZF - 1.5, wood, { top: hi }); wd2.limb(xw, yc - 86, -40, xw, yc - 12, ZF - 12, 4.4, 4.0, 6, wood, hi, true);
  }
  // a painted dado along the foot of the back wall
  if (!p.stone && x1 - x0 > 5 * T) paintBand(B.mb('plain', x0), x0 + 6, x1 - 6, yf + 20, 11, zb + 0.5, rng);
  const hgt = yc - yf;
  for (let x = x0 + rng.range(50, 90); x < x1 - 50; x += rng.range(104, 156)) {
    const k = rng.int(0, 3), y = yf + Math.min(hgt - 60, rng.range(46, 70));
    if (k === 0) { // a niche with a lamp in it
      archPane(B.mb('plain', x), x, y, 20, 30, zb + 0.4, mixLin(p.dark, b.lamp, 0.3), mixLin(p.dark, b.lamp, 0.12));
      archFrame(B.mb(p.stone ? 'stone' : 'plaster', x), x, y, 20, 30, zb, 2.6, lin(p.trim));
      B.mb('glow', x).lathe(x, zb + 4, [[0.7, y + 2], [3.2, y + 4.5], [3.6, y + 8], [1.2, y + 12]], 6, hdr(b.lamp, 2.5));
      w.lamps.push({ x, y: y + 8, z: zb + 26, r: 260, i: 0.7 }); pools.push([x, y + 12, 70, 0.9]);
    } else if (k === 1) { // a window on the dusk
      archPane(B.mb('glow', x), x, y, 26, 44, zb + 0.4, hdr(b.ambient, 0.75), hdr(b.windowLit, 0.5)); archFrame(B.mb(p.stone ? 'stone' : 'plaster', x), x, y, 26, 44, zb, 3.2, lin(p.trim));
      const wd = B.mb('wood', x); for (const f of [-0.25, 0, 0.25]) wd.box(x + f * 26 - 0.8, y, zb + 1, x + f * 26 + 0.8, y + 36, zb + 2.2, wood); for (const f of [0.3, 0.6]) wd.box(x - 13, y + 44 * f, zb + 1, x + 13, y + 44 * f + 1.6, zb + 2.2, wood);
    } else if (k === 2) { // a woven hanging
      const cl = B.mb('cloth', x), ww = rng.range(26, 38), hh = rng.range(44, 64), c = [lin(rng.pick(CLOTH)), lin(rng.pick(CLOTH)), lin(rng.pick(CLOTH))], n = 6;
      for (let i = 0; i < n; i++) cl.quad([x - ww / 2, y + (i * hh) / n, zb + 1.2], [x + ww / 2, y + (i * hh) / n, zb + 1.2], [x + ww / 2, y + ((i + 1) * hh) / n, zb + 1.2], [x - ww / 2, y + ((i + 1) * hh) / n, zb + 1.2], [0, 0, 1], c[i % 3]);
      B.mb('wood', x).limb(x - ww / 2 - 4, y + hh, zb + 1.6, x + ww / 2 + 4, y + hh, zb + 1.6, 1.2, 1.2, 5, wood);
    } else { // a shelf of jars
      const sm = B.mb('wood', x), pm = B.mb('plain', x); sm.box(x - 26, y + 10, zb, x + 26, y + 12.6, zb + 13, hi, { front: wood }); for (const sx of [-19, 19]) sm.prism([[x + sx - 1.5, y + 10], [x + sx + 1.5, y + 10], [x + sx + 1.5, y + 1], [x + sx - 1.5, y + 3]], zb, zb + 10, wood); // brackets
      for (let j = -1; j <= 1; j++) { const s = rng.range(0.75, 1.15), jx = x + j * 16; pm.lathe(jx, zb + 7, [[2.8 * s, y + 12.6], [5.6 * s, y + 17 * s + 0], [5.9 * s, y + 12.6 + 9 * s], [3 * s, y + 12.6 + 14 * s], [2.4 * s, y + 12.6 + 16 * s], [3.2 * s, y + 12.6 + 17.4 * s]], 7, mixLin(p.houses[(j + 2) % p.houses.length], p.trim, 0.35)); }
    }
  }
  // lanterns hang from the beams
  for (let x = x0 + rng.range(70, 120); roofed && x < x1 - 60; x += rng.range(180, 260)) {
    const z = -70, ly = yc - Math.min(46, hgt * 0.28);
    B.mb('wood', x).limb(x, yc - 4, z, x, ly + 6, z, 0.4, 0.4, 4, wood);
    B.mb('glow', x).lathe(x, z, [[0.8, ly - 8], [4.2, ly - 5], [5.6, ly], [4.2, ly + 4.4], [1.4, ly + 6.6]], 7, (t) => hdr(b.lamp, 1.5 + t * 1.5));
    w.lamps.push({ x, y: ly, z: z + 10, r: 330, i: 0.9 }); pools.push([x, ly - 10, 190, 1.15]);
    lightCone(w, x, ly - 8, z, yf, 0.75);
  }
  if (!roofed) for (let x = x0 + rng.range(90, 150); x < x1 - 70; x += rng.range(210, 300)) { brazier(w, x, yf, zb + 34); pools.push([x, yf + 40, 150, 0.7]); } // a court open to the sky is lit by fire bowls along its wall
  wallAt();
  // rugs on the floor: thin from here, but they colour the ground of the room
  for (let x = x0 + rng.range(40, 100); x < x1 - 90; x += rng.range(150, 240)) { const kq = p.stone ? 0.3 : 0.55, cl = B.mb('cloth', x), c1 = mul(lin(rng.pick(CLOTH.slice(0, 4))), kq), c2 = mul(lin(rng.pick(CLOTH.slice(0, 4))), kq * 1.25), ww = rng.range(60, 90); cl.quad([x, yf + 0.5, -40], [x + ww, yf + 0.5, -40], [x + ww, yf + 0.5, -150], [x, yf + 0.5, -150], [0, 1, 0], c1); cl.quad([x + 6, yf + 0.7, -52], [x + ww - 6, yf + 0.7, -52], [x + ww - 6, yf + 0.7, -138], [x + 6, yf + 0.7, -138], [0, 1, 0], c2); }
}

export function dressWorld(w) {
  const { lvl, p } = w, A = lvl.art;
  const crng = new RNG(lvl.seed + 5);
  const spires = lvl.decor.filter((d) => d.type === 'spire'), nearSpire = (xa, xb) => spires.some((d) => xb > d.x - 120 && xa < d.x + 150);
  // (no house stands in a canal: the water runs back clear between its quays)
  for (const f of A.facades) { if (nearSpire(f.x * T, (f.x + f.w) * T) || f.wet) continue; const h = (p.stone ? stoneBuilding : clayHouse)(w, f); if (h) clutter(w, h.x0, h.x1, h.z1 + 16, crng, h.door); }
  for (const d of lvl.decor) if (d.type === 'roofdress') roofDress(w, d); else if (d.type === 'spire') spire(w, d);
  conduits(w);
  foreground(w);
  if (p.stone) { // fire bowls along the open ground
    let last = -99;
    for (let tx = 3; tx < lvl.w - 3; tx++) { const s2 = A.surf[tx]; if (tx - last < 9 || s2 !== A.surf[tx - 1] || s2 !== A.surf[tx + 1] || lvl.matAt(tx, s2) !== MAT.earth || lvl.get(tx, s2 - 1) !== 0 || lvl.get(tx, s2 - 4) !== 0 || wetAt(lvl, tx * T) || A.trees.some((t) => Math.abs(t.x - tx) < 3.4)) continue; if (crng.chance(0.55)) { brazier(w, tx * T + 16, -s2 * T, -58); last = tx; } }
  }
  // a tree by a canal stands back from the lip, so its foot never hangs over the water
  const offLip = (tr) => { let x = tr.x * T; for (const wt of lvl.water) { if (x > wt.x0 - 86 && x < wt.x0 + 24) x = wt.x0 - 90; else if (x < wt.x1 + 86 && x > wt.x1 - 24) x = wt.x1 + 90; } if (x === tr.x * T) return tr; const tx = Math.floor(x / T); return A.surf[tx] === A.surf[Math.floor(tr.x)] ? { ...tr, x: x / T } : null; };
  for (const tr0 of A.trees) { const tr = offLip(tr0); if (tr && !(lvl.biome === 'boss' && tr.kind === 'euphorbia') && !nearSpire(tr.x * T - 70, tr.x * T + 70)) tree(w, tr); }
  for (const po of A.posts) lampPost(w, po);
  for (const s of A.stalls) stall(w, s);
  for (const bt of A.boats) boat(w, bt);
  backRows(w);
  farCountry(w);
  dressMasses(w);
  for (const r of lvl.rooms) room(w, r);
  // strings of lamps from house to house across the street behind
  if (!p.stone) { const rng = new RNG(lvl.seed + 91); for (let i = 0; i + 1 < A.facades.length; i++) { const a = A.facades[i], c = A.facades[i + 1]; if (c.x - (a.x + a.w) > 9 || !rng.chance(0.6)) continue; lampString(w, (a.x + a.w) * T - 12, -a.y * T + a.h * T - 14, -70, c.x * T + 12, -c.y * T + c.h * T - 14, -74, 9, rng); } }
}
