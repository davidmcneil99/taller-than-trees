// Tile level, collision queries and the procedural generator.
// Levels are assembled left to right from hand-shaped segment builders (street, stairs, rooftops, hall,
// tower, well, canal) so every jump is known to be doable, while order and dimensions vary per seed.
import { TILE } from './config.js';
import { RNG, clamp } from './util.js';

export const EMPTY = 0, SOLID = 1, PLAT = 2;
export const MAT = { earth: 1, adobe: 2, stone: 3 };

export class Level {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.t = new Uint8Array(w * h);
    this.mat = new Uint8Array(w * h);
    this.rooms = [];   // interior back-wall rectangles {x0,y0,x1,y1,kind}
    this.decor = [];   // props {type,x,y,...} in world units
    this.spawns = [];  // enemies {type,x,y}
    this.items = [];   // pickups, chests, pots {type,x,y}
    this.water = [];   // {x0,x1,y} surfaces in world units
    this.segments = []; // {kind,x0,x1,y} for art dressing
    this.start = { x: 0, y: 0 };
    this.exit = { x: 0, y: 0 };
    this.biome = 'clay';
    this.seed = 1;
  }
  get(tx, ty) {
    if (tx < 0 || tx >= this.w) return SOLID;
    if (ty < 0) return EMPTY;
    if (ty >= this.h) return SOLID;
    return this.t[ty * this.w + tx];
  }
  matAt(tx, ty) { if (tx < 0 || tx >= this.w || ty < 0 || ty >= this.h) return MAT.earth; return this.mat[ty * this.w + tx]; }
  set(tx, ty, v, mat = 0) {
    if (tx < 0 || tx >= this.w || ty < 0 || ty >= this.h) return;
    this.t[ty * this.w + tx] = v; if (v === SOLID) this.mat[ty * this.w + tx] = mat || MAT.earth; else this.mat[ty * this.w + tx] = mat;
  }
  solid(tx, ty) { return this.get(tx, ty) === SOLID; }
  solidAt(x, y) { return this.get(Math.floor(x / TILE), Math.floor(y / TILE)) === SOLID; }
  // True when the box (centre x, feet y, half width hw, height h) overlaps no solid tile.
  boxFree(x, y, hw, h) {
    const x0 = Math.floor((x - hw) / TILE), x1 = Math.floor((x + hw - 0.001) / TILE);
    const y0 = Math.floor((y - h) / TILE), y1 = Math.floor((y - 0.001) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (this.get(tx, ty) === SOLID) return false;
    return true;
  }
  // Distance to the first standable surface below (x, y), or Infinity within maxDist.
  // How far (in units, up to `half`) there is footing at height y to the left and right of x: lets a
  // ground shadow stop at a ledge instead of hanging in the air.
  supportSpan(x, y, half = 44) {
    const ok = (px) => this.groundBelow(px, y - 3, 12) < 8;
    let l = 0, r = 0;
    while (l < half && ok(x - l - 6)) l += 6;
    while (r < half && ok(x + r + 6)) r += 6;
    return [l, r];
  }
  groundBelow(x, y, maxDist = 600) {
    const tx = Math.floor(x / TILE);
    let ty = Math.floor(y / TILE);
    const end = Math.floor((y + maxDist) / TILE);
    for (; ty <= end; ty++) { const t = this.get(tx, ty); if (t === SOLID || t === PLAT) { const top = ty * TILE; if (top >= y - 0.01) return top - y; } }
    return Infinity;
  }
  ceilingAbove(x, y, maxDist = 400) {
    const tx = Math.floor(x / TILE);
    let ty = Math.floor(y / TILE);
    const end = Math.floor((y - maxDist) / TILE);
    for (; ty >= end; ty--) if (this.get(tx, ty) === SOLID) return y - (ty + 1) * TILE;
    return Infinity;
  }
}

// Moves a body through the tile grid. Body: {x, y (feet), hw, h, vx, vy, grounded, drop}
export function moveBody(lvl, e, dt) {
  e.hitWall = 0; e.hitCeil = false;
  const wasGrounded = e.grounded;
  // Horizontal
  let dx = e.vx * dt;
  if (dx !== 0) {
    const dir = dx > 0 ? 1 : -1;
    const prevEdge = e.x + dir * e.hw;
    const newEdge = prevEdge + dx;
    const c0 = Math.floor(prevEdge / TILE), c1 = Math.floor(newEdge / TILE);
    const r0 = Math.floor((e.y - e.h) / TILE), r1 = Math.floor((e.y - 0.001) / TILE);
    let blocked = false, bx = 0;
    for (let c = c0; dir > 0 ? c <= c1 : c >= c1; c += dir) {
      for (let r = r0; r <= r1; r++) if (lvl.get(c, r) === SOLID) { blocked = true; break; }
      if (blocked) { bx = dir > 0 ? c * TILE - e.hw - 0.001 : (c + 1) * TILE + e.hw + 0.001; break; }
    }
    if (blocked) {
      // Step up small ledges (one tile) when walking on the ground.
      if (e.stepUp && wasGrounded && lvl.boxFree(e.x + dx, e.y - TILE - 0.01, e.hw, e.h) && !lvl.boxFree(e.x + dx, e.y, e.hw, e.h)) {
        e.y -= TILE; e.x += dx; e.stepLift = (e.stepLift || 0) + TILE;
      } else { e.x = bx; e.hitWall = dir; e.vx = 0; }
    } else e.x += dx;
  }
  // Vertical
  let dy = e.vy * dt;
  e.grounded = false;
  if (dy >= 0) {
    const prevB = e.y, newB = e.y + dy;
    const r0 = Math.floor((prevB - 0.001) / TILE), r1 = Math.floor(newB / TILE);
    const c0 = Math.floor((e.x - e.hw) / TILE), c1 = Math.floor((e.x + e.hw - 0.001) / TILE);
    let landed = false;
    for (let r = r0; r <= r1 && !landed; r++) {
      const top = r * TILE;
      if (top < prevB - 0.01) continue;
      for (let c = c0; c <= c1; c++) {
        const t = lvl.get(c, r);
        if (t === SOLID || (t === PLAT && !(e.drop > 0))) { landed = true; break; }
      }
      if (landed) { e.y = top; e.vy = 0; e.grounded = true; }
    }
    if (!landed) e.y = newB;
  } else {
    const prevT = e.y - e.h, newT = prevT + dy;
    const r0 = Math.floor(prevT / TILE), r1 = Math.floor(newT / TILE);
    const c0 = Math.floor((e.x - e.hw) / TILE), c1 = Math.floor((e.x + e.hw - 0.001) / TILE);
    let bumped = false;
    for (let r = r0; r >= r1 && !bumped; r--) {
      for (let c = c0; c <= c1; c++) if (lvl.get(c, r) === SOLID) { bumped = true; break; }
      if (bumped) { e.y = (r + 1) * TILE + e.h + 0.001; e.vy = 0; e.hitCeil = true; }
    }
    if (!bumped) e.y += dy;
  }
  return e;
}

// ------------------------------------------------------------------ generator

class Builder {
  constructor(lvl, rng) { this.l = lvl; this.rng = rng; this.x = 0; this.y = 0; this.wall = MAT.adobe; this.pool = null; }
  foe(list) { return this.rng.weighted(list.filter((o) => this.pool.includes(o[0]))); }
  col(x, yTop, mat = MAT.earth) { for (let y = yTop; y < this.l.h; y++) this.l.set(x, y, SOLID, mat); }
  rect(x0, y0, x1, y1, v, mat) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.l.set(x, y, v, mat); }
  ground(n, mat = MAT.earth) { for (let i = 0; i < n; i++) this.col(this.x++, this.y, mat); }
  plat(x0, x1, y) { for (let x = x0; x <= x1; x++) if (this.l.get(x, y) === EMPTY) this.l.set(x, y, PLAT); }
  spawn(type, tx, floorRow, extra) { this.l.spawns.push({ type, x: (tx + 0.5) * TILE, y: floorRow * TILE, ...extra }); }
  item(type, tx, floorRow, extra) { this.l.items.push({ type, x: (tx + 0.5) * TILE, y: floorRow * TILE, ...extra }); }
  decor(type, tx, row, extra) { this.l.decor.push({ type, x: tx * TILE, y: row * TILE, ...extra }); }
  seg(kind, x0, extra) { this.l.segments.push({ kind, x0, x1: this.x, y: this.y, ...extra }); }
}

const SEG = {
  start(g) {
    const x0 = g.x;
    g.rect(0, 0, 2, g.l.h - 1, SOLID, g.wall);
    g.x = 3;
    g.ground(16);
    g.ground(18);
    g.l.start = { x: 6.5 * TILE, y: g.y * TILE };
    const sy = (g.y - 6.6) * TILE;
    if (g.tutorial) {
      g.item('post', 16, g.y); g.item('post', 24, g.y); g.item('post', 32, g.y);
      g.l.signs = [
        { x: 16.5 * TILE, y: sy, label: 'THREE GATES', pattern: '...' },
        { x: 24.5 * TILE, y: sy, label: "REAPER'S SWEEP", pattern: '.-.' },
        { x: 32.5 * TILE, y: sy, label: 'CRESCENT WHEEL', pattern: '..-.' },
        { x: 8.6 * TILE, y: sy, label: 'THE NECK-STAFF', text: 'dots: tap.  dashes: wait for the glint', w: 200 },
      ];
    } else g.item('post', 13, g.y);
    g.seg('start', x0);
  },
  street(g, d) {
    const x0 = g.x, n = g.rng.int(16, 26);
    g.ground(n);
    // market awnings double as one-way platforms
    const awn = g.rng.int(0, 2);
    let ax = x0 + g.rng.int(2, 5);
    for (let i = 0; i < awn && ax + 6 < g.x - 2; i++) {
      const len = g.rng.int(4, 6);
      g.plat(ax, ax + len - 1, g.y - 4);
      g.decor('stall', ax, g.y, { len });
      if (g.rng.chance(0.45)) g.item('pot', ax + g.rng.int(0, len - 1), g.y - 4);
      ax += len + g.rng.int(4, 8);
    }
    const count = 1 + Math.floor(n / 11) + (g.rng.chance(d * 0.5) ? 1 : 0);
    for (let i = 0; i < count; i++) g.spawn(g.foe([['hyena', 5], ['drone', d > 0.2 ? 2.5 : 0.5], ['warden', d > 0.3 ? 1.6 : 0], ['scarab', 2], ['tusker', 1.5], ['shrike', 1.0]]), x0 + 5 + Math.floor((n - 8) * (i + g.rng.next()) / count), g.y);
    for (let i = 0; i < g.rng.int(1, 3); i++) g.item('pot', x0 + g.rng.int(1, n - 2), g.y);
    g.seg('street', x0);
  },
  stairs(g, d) {
    const x0 = g.x;
    const up = g.y > 44 ? g.rng.chance(0.7) : g.y < 34 ? g.rng.chance(0.25) : g.rng.chance(0.5);
    const steps = g.rng.int(3, 6);
    g.ground(2);
    for (let i = 0; i < steps; i++) { g.y += up ? -1 : 1; g.ground(g.rng.int(2, 4)); }
    g.ground(2);
    if (g.rng.chance(0.6)) g.spawn(g.foe([['hyena', 3], ['drone', 2]]), g.x - 3, g.y);
    g.seg('stairs', x0, { up });
  },
  rooftops(g, d) {
    // A covered street: arcades at street level, flat roofs above, and open courts between the houses where
    // awnings give a way up. There are two ways through, over the roofs or under them, and nothing is a pit:
    // every court opens into the arcades on both sides.
    const x0 = g.x, base = g.y, roof = base - 9;
    g.ground(3);
    const court = () => {
      const w = g.rng.int(6, 8), cx = g.x, left = g.rng.chance(0.5);
      g.ground(w);
      g.plat(left ? cx : cx + w - 3, left ? cx + 2 : cx + w - 1, base - 3);
      g.plat(left ? cx + w - 3 : cx, left ? cx + w - 1 : cx + 2, base - 6);
      if (g.rng.chance(0.5)) g.item('pot', cx + g.rng.int(1, w - 2), base);
    };
    const wall = () => { for (let i = 0; i < 2; i++) { g.col(g.x, base, g.wall); g.rect(g.x, roof, g.x, base - 7, SOLID, g.wall); g.x++; } };
    court();
    const nb = g.rng.int(2, 3);
    for (let b = 0; b < nb; b++) {
      const bw = g.rng.int(9, 13), bx = g.x;
      wall();
      const ix0 = g.x;
      for (let i = 0; i < bw; i++) { g.col(g.x, base, g.wall); g.rect(g.x, roof, g.x, roof + 1, SOLID, g.wall); g.x++; }
      const ix1 = g.x - 1;
      wall();
      g.l.rooms.push({ x0: ix0 - 2, y0: roof + 2, x1: ix1 + 2, y1: base - 1, kind: 'hall' });
      g.decor('roofdress', bx, roof, { len: bw + 4 });
      if (g.rng.chance(0.8)) g.spawn(g.foe([['hyena', 4], ['warden', d > 0.3 ? 2 : 0.4], ['scarab', 1.5]]), ix0 + Math.floor(bw / 2), base);
      if (g.rng.chance(0.55 + d * 0.3)) g.spawn(g.foe([['drone', 3], ['hyena', 2], ['shrike', 1.2]]), bx + Math.floor(bw / 2) + 2, roof);
      if (g.rng.chance(0.45)) g.item('chest', bx + bw, roof); else if (g.rng.chance(0.7)) g.item('pot', bx + 3, roof);
      court();
    }
    g.ground(3);
    g.seg('rooftops', x0, { roof });
  },
  spire(g, d) {
    // A slender tower stands just behind the way and reaches its balconies out over it. They are set further
    // apart the higher they go: a second jump gains the first, the third jump the next, and only the whirling
    // neck reaches the crown. What waits up there is richer each time.
    const x0 = g.x, base = g.y, n = g.rng.int(15, 19);
    g.ground(n);
    const cx = x0 + Math.floor(n / 2), rows = [base - 5, base - 13, Math.max(11, base - 27)];
    g.plat(cx - 2, cx + 2, rows[0]); g.plat(cx - 2, cx + 2, rows[1]); g.plat(cx - 3, cx + 3, rows[2]);
    g.item('pot', cx - 2, rows[0]); g.item('pot', cx + 2, rows[0]);
    g.item('pot', cx + 1, rows[1]); g.item('pot', cx + 2, rows[1]); g.item('pot', cx - 2, rows[1]); // the chest is kept for the crown: the prize for the climb
    g.item('chest', cx, rows[2]); g.item('pot', cx - 3, rows[2]); g.item('pot', cx - 2, rows[2]); g.item('pot', cx + 2, rows[2]); g.item('pot', cx + 3, rows[2]);
    g.decor('spire', cx, base, { rows });
    g.spawn('shrike', cx + 5, rows[1] + 3); if (d > 0.3 || g.rng.chance(0.5)) g.spawn('shrike', cx - 5, rows[2] + 5);
    if (g.rng.chance(0.6)) g.spawn(g.foe([['hyena', 3], ['scarab', 2], ['warden', d > 0.3 ? 1.5 : 0]]), x0 + 4, base);
    g.item('pot', x0 + n - 3, base);
    g.seg('spire', x0, { rows });
  },
  cliff(g, d) {
    // The old city wall: no leap clears it. Laid only before those who have the whirling neck.
    const x0 = g.x, base = g.y, h = g.rng.int(15, 18);
    g.ground(8);
    g.plat(g.x - 3, g.x - 1, base - 6);
    g.y -= h;
    const n = g.rng.int(12, 16), sx = g.x;
    g.ground(n, g.wall);
    g.spawn('shrike', sx - 4, base - 9); g.spawn(g.foe([['drone', 2], ['hyena', 2], ['scarab', 2]]), sx + Math.floor(n / 2), g.y);
    if (g.rng.chance(0.6)) g.item('chest', sx + 2, g.y); else g.item('pot', sx + 2, g.y);
    g.seg('cliff', x0, { base });
  },
  hall(g, d) {
    const x0 = g.x, n = g.rng.int(18, 28);
    const ceil = g.y - g.rng.int(7, 9); // first empty row is ceil+1
    const wall = (door) => {
      for (let i = 0; i < 2; i++) { g.col(g.x, g.y, g.wall); g.rect(g.x, ceil - 3, g.x, g.y - (door + 1), SOLID, g.wall); g.x++; }
    };
    wall(6);
    const ix0 = g.x;
    for (let i = 0; i < n; i++) { g.col(g.x, g.y, g.wall); g.rect(g.x, ceil - 3, g.x, ceil, SOLID, g.wall); g.x++; }
    const ix1 = g.x - 1;
    wall(6);
    g.l.rooms.push({ x0: ix0 - 2, y0: ceil + 1, x1: ix1 + 2, y1: g.y - 1, kind: 'hall' });
    // mezzanines
    let mx = ix0 + g.rng.int(2, 4);
    while (mx + 5 < ix1 - 2) {
      const len = g.rng.int(4, 7);
      g.plat(mx, Math.min(mx + len - 1, ix1 - 2), g.y - 4);
      if (g.rng.chance(0.35)) g.item('pot', mx + 1, g.y - 4);
      mx += len + g.rng.int(3, 6);
    }
    const count = 2 + Math.floor(n / 12) + (g.rng.chance(d) ? 1 : 0);
    for (let i = 0; i < count; i++) g.spawn(g.foe([['hyena', 4], ['warden', d > 0.2 ? 2.5 : 0.6], ['drone', 1.5]]), ix0 + 3 + Math.floor((n - 6) * (i + g.rng.next()) / count), g.y);
    if (g.rng.chance(0.5)) g.item('chest', ix0 + Math.floor(n / 2), g.y);
    g.seg('hall', x0, { ceil });
  },
  tower(g, d) {
    const x0 = g.x, base = g.y, climb = g.rng.int(10, 14), top = base - climb, iw = 9;
    g.ground(2);
    // left wall with a doorway
    for (let i = 0; i < 2; i++) { g.col(g.x, base, g.wall); g.rect(g.x, top - 10, g.x, base - 7, SOLID, g.wall); g.x++; }
    const ix0 = g.x;
    for (let i = 0; i < iw; i++) { g.col(g.x, base, g.wall); g.rect(g.x, top - 10, g.x, top - 8, SOLID, g.wall); g.x++; }
    // right wall, open at the top
    for (let i = 0; i < 2; i++) { g.col(g.x, top, g.wall); g.rect(g.x, top - 10, g.x, top - 7, SOLID, g.wall); g.x++; }
    g.l.rooms.push({ x0: ix0 - 2, y0: top - 7, x1: ix0 + iw + 1, y1: base - 1, kind: 'tower' });
    let left = true;
    for (let r = base - 3; r > top; r -= 3) {
      if (left) g.plat(ix0, ix0 + 4, r); else g.plat(ix0 + iw - 5, ix0 + iw - 1, r);
      if (g.rng.chance(0.3)) g.item('pot', left ? ix0 + 1 : ix0 + iw - 2, r);
      left = !left;
    }
    // top landing inside the shaft
    g.plat(ix0 + iw - 4, ix0 + iw - 1, top);
    if (g.rng.chance(0.5 + d * 0.3)) g.spawn('drone', ix0 + 4, base - 6);
    g.y = top;
    g.ground(4, g.wall);
    g.seg('tower', x0, { base, top });
  },
  well(g, d) {
    const x0 = g.x, top = g.y, drop = g.rng.int(9, 13), base = top + drop, iw = 9;
    g.ground(3, g.wall);
    for (let i = 0; i < 2; i++) { g.col(g.x, top, g.wall); g.rect(g.x, top - 10, g.x, top - 7, SOLID, g.wall); g.x++; }
    const ix0 = g.x;
    for (let i = 0; i < iw; i++) { g.col(g.x, base, g.wall); g.rect(g.x, top - 10, g.x, top - 8, SOLID, g.wall); g.x++; }
    for (let i = 0; i < 2; i++) { g.col(g.x, base, g.wall); g.rect(g.x, top - 10, g.x, base - 7, SOLID, g.wall); g.x++; }
    g.l.rooms.push({ x0: ix0 - 2, y0: top - 7, x1: ix0 + iw + 1, y1: base - 1, kind: 'tower' });
    g.plat(ix0, ix0 + 3, top);
    let left = false;
    for (let r = top + 3; r < base - 1; r += 3) {
      if (left) g.plat(ix0, ix0 + 4, r); else g.plat(ix0 + iw - 5, ix0 + iw - 1, r);
      left = !left;
    }
    if (g.rng.chance(0.6)) g.spawn(g.foe([['hyena', 3], ['warden', d > 0.3 ? 2 : 0]]), ix0 + 4, base);
    g.item('pot', ix0 + 1, base);
    g.y = base;
    g.ground(3);
    g.seg('well', x0, { base, top });
  },
  canal(g, d) {
    // a water channel crossed on moored boats and planks
    const x0 = g.x, base = g.y, n = g.rng.int(14, 20), bed = base + 4;
    g.ground(3);
    const cx0 = g.x;
    for (let i = 0; i < n; i++) g.col(g.x++, bed);
    g.l.water.push({ x0: cx0 * TILE, x1: g.x * TILE, y: (base + 1.4) * TILE, bed: bed * TILE });
    let px = cx0 + 1;
    while (px + 3 < g.x - 1) {
      const len = g.rng.int(3, 4);
      g.plat(px, px + len - 1, base + 1);
      g.decor('boat', px, base + 1, { len });
      px += len + g.rng.int(1, 2);
    }
    g.plat(cx0, cx0, base + 2); g.plat(g.x - 1, g.x - 1, base + 2);
    if (g.rng.chance(0.7)) g.spawn('drone', cx0 + Math.floor(n / 2), base - 2);
    g.ground(3);
    g.seg('canal', x0, { bed });
  },
  arena(g, d) {
    const x0 = g.x, n = g.rng.int(26, 32);
    g.ground(n);
    g.plat(x0 + 3, x0 + 8, g.y - 4);
    g.plat(x0 + n - 9, x0 + n - 4, g.y - 4);
    g.plat(x0 + Math.floor(n / 2) - 3, x0 + Math.floor(n / 2) + 3, g.y - 7);
    const count = 3 + Math.round(d * 3);
    for (let i = 0; i < count; i++) g.spawn(g.foe([['hyena', 4], ['warden', 2], ['drone', 2], ['tusker', 2], ['scarab', 2], ['shrike', 1.0]]), x0 + 5 + Math.floor((n - 10) * (i + 0.5) / count), g.y);
    g.item('chest', x0 + Math.floor(n / 2), g.y - 7);
    g.seg('arena', x0);
  },
  terraces(g, d) {
    // stepped retaining walls: each lift is a jump or a mantle, with a landing wide enough to fight on
    const x0 = g.x, up = g.y > 40 ? g.rng.chance(0.75) : g.rng.chance(0.3), n = g.rng.int(3, 4);
    g.ground(4, g.wall);
    for (let i = 0; i < n; i++) {
      g.y += (up ? -1 : 1) * g.rng.int(2, 3);
      const len = g.rng.int(6, 9), sx = g.x;
      g.ground(len, g.wall);
      if (g.rng.chance(0.7)) g.spawn(g.foe([['hyena', 3], ['scarab', 3], ['tusker', len > 7 ? 2 : 0], ['drone', 2], ['shrike', 1.2]]), sx + Math.floor(len / 2) + 1, g.y);
      if (g.rng.chance(0.4)) g.item('pot', sx + g.rng.int(1, len - 2), g.y);
    }
    g.ground(3, g.wall);
    g.seg('terraces', x0, { up });
  },
  passage(g, d) {
    // the long walled passage: high walls close in, open to the sky, platforms give a way over
    const x0 = g.x, n = g.rng.int(20, 28), wallH = 9;
    g.ground(2);
    const a = g.x; g.ground(n);
    for (let i = 0; i < n; i += 9) { const px = a + i + g.rng.int(1, 3); if (px + 4 < a + n) { g.plat(px, px + 3, g.y - 4); if (g.rng.chance(0.5)) g.plat(px + 2, px + 5, g.y - 7); } }
    g.l.rooms.push({ x0: a, y0: g.y - wallH, x1: a + n - 1, y1: g.y - 1, kind: 'passage' });
    const count = 2 + Math.floor(n / 11);
    for (let i = 0; i < count; i++) g.spawn(g.foe([['tusker', 3], ['warden', 2], ['hyena', 3], ['scarab', 2]]), a + 4 + Math.floor((n - 8) * (i + g.rng.next()) / count), g.y);
    if (g.rng.chance(0.5)) { const cx = a + Math.floor(n / 2) + 3; g.item('chest', cx, g.l.get(cx, g.y - 7) === PLAT ? g.y - 7 : g.y); }
    g.ground(2);
    g.seg('passage', x0);
  },
  exit(g) {
    const x0 = g.x;
    g.ground(14);
    g.l.exit = { x: (g.x - 6) * TILE, y: g.y * TILE };
    g.rect(g.x, 0, g.x + 2, g.l.h - 1, SOLID, g.wall);
    g.x += 3;
    g.seg('exit', x0);
  },
};

export function generateLevel(seed, biome = 'clay', depth = 0, opts = {}) {
  const rng = new RNG(seed * 7919 + 13);
  const H = 96;
  const lvl = new Level(820, H);
  lvl.biome = biome; lvl.seed = seed;
  const g = new Builder(lvl, rng), ab = opts || {};
  g.y = 52; g.tutorial = depth === 0;
  const tier = Math.floor(depth / 3);
  const d = clamp(0.15 + depth * 0.2 + tier * 0.15, 0, 1);
  if (biome === 'boss') {
    // one wide court under the stele
    g.wall = MAT.stone; g.pool = ['drone'];
    g.rect(0, 0, 2, H - 1, SOLID, g.wall); g.x = 3;
    g.ground(60, g.wall);
    lvl.start = { x: 8.5 * TILE, y: g.y * TILE };
    g.plat(10, 15, g.y - 4); g.plat(47, 52, g.y - 4); g.plat(27, 35, g.y - 7);
    g.spawn('undertaker', 44, g.y);
    lvl.exit = { x: -999, y: 0 };
    g.rect(g.x, 0, g.x + 2, H - 1, SOLID, g.wall); g.x += 3;
    g.seg('court', 3);
    lvl.stele = { x: 33 * TILE, y: g.y * TILE };
  } else {
    const stone = biome === 'stone';
    g.wall = stone ? MAT.stone : MAT.adobe;
    g.pool = stone ? ['hyena', 'drone', 'warden', 'tusker', 'scarab', 'shrike'] : depth > 2 ? ['hyena', 'drone', 'warden', 'scarab', 'shrike'] : ['hyena', 'drone', 'warden'];
    SEG.start(g, d);
    const count = 12 + Math.min(4, depth);
    let last = '', arenaDone = false, spires = 0, cliffDone = false;
    for (let i = 0; i < count; i++) {
      const opts = stone
        ? [['street', 2], ['terraces', 3.5], ['passage', 3], ['hall', 2], ['canal', 2], ['rooftops', 1.5]]
        : [['street', 3], ['stairs', 2], ['rooftops', 3], ['hall', 3], ['canal', 2]];
      if (g.y > 40) opts.push(['tower', 2.2]); else opts.push(['well', 2.6]);
      if (g.y < 46 && g.y > 30) opts.push(['well', 1]);
      if (!arenaDone && i > count * 0.5) opts.push(['arena', 3]);
      if (spires < 2 && i > 1 && g.y >= 38) opts.push(['spire', spires ? 1.2 : 3.2]);
      if (ab.heli && !cliffDone && i > 2 && g.y >= 48) opts.push(['cliff', 2.4]);
      let kind = rng.weighted(opts.filter((o) => o[0] !== last && (o[0] !== 'rooftops' || g.y >= 26)));
      if (i === 0) kind = 'street';
      if (i >= 3 && !spires && g.y >= 38 && last !== 'spire') kind = 'spire'; // every district shows one early: a thing to want the whirling neck for
      if (kind === 'arena') arenaDone = true;
      if (kind === 'spire') spires++;
      if (kind === 'cliff') cliffDone = true;
      SEG[kind](g, d);
      last = kind;
      if (g.x > lvl.w - 100) break;
    }
    SEG.exit(g, d);
  }
  const w = g.x;
  const t = new Uint8Array(w * H), m = new Uint8Array(w * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) { t[y * w + x] = lvl.t[y * lvl.w + x]; m[y * w + x] = lvl.mat[y * lvl.w + x]; }
  lvl.t = t; lvl.mat = m; lvl.w = w;
  lvl.pxW = w * TILE; lvl.pxH = H * TILE;
  return lvl;
}
