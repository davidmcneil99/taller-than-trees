// Turns a generated level into 3D geometry: the ground and the buildings of the plane of play, cut open
// towards the camera and running back into the picture; platforms; water; and, through arch.js, the streets
// behind. Everything is merged into a few meshes per stretch of level, so off-screen stretches cost nothing.
import * as THREE from '../lib/three.js';
import { TILE } from '../config.js';
import { SOLID, PLAT, MAT } from '../level.js';
import { BIOMES, dress } from '../levelart.js';
import { SKIES } from '../backdrop.js';
import { MB, lin, mixLin } from './geo.js';
import { clamp, hash2 } from '../util.js';
import { dressWorld } from './arch.js';

const T = TILE;
export const ZF = 26;          // how far the cut face stands in front of the plane of play
export const Z_EARTH = -1150;  // the ground runs this far back: it is the street the city stands on
export const Z_MASS = -230;    // walls, towers and roofs of the plane of play are this deep
const CHUNK_W = 24 * T;        // one set of meshes per this much level

// which material each bucket of geometry uses, and whether it throws and takes shadows
const BUCKETS = {
  plaster: ['plaster', 1, 1], earth: ['earth', 1, 1], stone: ['stone', 1, 1], paving: ['paving', 0, 1], wood: ['wood', 1, 1], plain: ['plain', 1, 1],
  cloth: ['cloth', 1, 1], glow: ['glow', 0, 0], holo: ['holo', 0, 0], far: ['plain', 0, 0], proxy: ['proxy', 1, 0], contact: ['contact', 0, 0], flow: ['flow', 0, 0], cone: ['cone', 0, 0], pool: ['pool', 0, 0],
};

export class Batch {
  constructor() { this.map = new Map(); this.far = false; }
  // While `far` is set, geometry goes into meshes of its own that neither throw nor take shadows: the streets
  // behind are out of the sun's shadow box anyway, and this keeps them out of the shadow pass altogether.
  mb(bucket, x) {
    const k = (this.far ? '~' : '') + bucket + '|' + Math.floor(x / CHUNK_W);
    let m = this.map.get(k);
    if (!m) { m = new MB(); m.bucket = bucket; m.far = this.far; this.map.set(k, m); }
    return m;
  }
  build(world) {
    for (const mb of this.map.values()) {
      if (mb.empty) continue;
      const [mat, cast, recv] = BUCKETS[mb.bucket];
      const mesh = new THREE.Mesh(mb.build(), world.mats.bucket(mat));
      mesh.castShadow = !!cast && !mb.far; mesh.receiveShadow = !!recv && !mb.far; mesh.matrixAutoUpdate = false;
      if (mb.bucket === 'holo' || mb.bucket === 'cone') mesh.renderOrder = 20;
      if (mb.bucket === 'pool') mesh.renderOrder = 4;
      if (mb.bucket === 'contact') mesh.renderOrder = 3;
      world.group.add(mesh); world.disposables.push(mesh.geometry);
    }
    this.map.clear();
  }
}

// colours of the district as the 3D build uses them: surface colours (albedo), not finished pixels
const wallKeyOf = (p) => (p.stone ? 'stone' : 'plaster');
// the far country: how deep each slab is, how many columns it runs past either end of the level, and how many tiles
// a river has drawn aside by the far edge of each slab: straight at first, then a curve that tightens (fourteen
// slabs deep, to where the haze is whole)
const FAR_SL = 95, FAR_PAD = 96, FAR_OFF = [0, 0, 0, 0, 0, 1, 2, 4, 6, 9, 13, 17, 22, 28];
export function palette3(biome, b) {
  const stone = b.kind === 'stone';
  if (!stone) return {
    stone, wall: '#a55a40', wallLow: '#6e3a38', wallTop: '#c98c62', roof: '#b9805c', lip: '#e0a878', earth: '#5a322c', earthDeep: '#1c0e16', street: '#a67a52', streetFar: '#8a6050',
    houses: ['#a2583f', '#8a4a40', '#b8875a', '#7c4a56', '#c9a482', '#96463a', '#a86a48'], houseLow: '#4e2a34', trim: '#c79a6e', wood: '#4a2c1e', woodHi: '#8a5a38', dark: '#1e1018',
    room: '#7c4a4a', roomLow: '#4a2a36', leaf: '#40664c', leafHi: '#7c9a5e', bark: '#6e5648', barkHi: '#9c7a60', thatch: '#9a7a4a', grass: '#b79a5c',
  };
  if (biome === 'boss') return {
    stone, wall: '#6a5e70', wallLow: '#2c2434', wallTop: '#a8989a', roof: '#8a7c84', lip: '#c8a890', earth: '#34262e', earthDeep: '#100810', street: '#5a4a50', streetFar: '#46363e',
    houses: ['#665a6c', '#584c60', '#70647a'], houseLow: '#241a2a', trim: '#b09a94', wood: '#3a2a22', woodHi: '#7a5a40', dark: '#0c0608',
    room: '#3e3244', roomLow: '#1e1624', leaf: '#3a2a30', leafHi: '#6a4a40', bark: '#3c2e34', barkHi: '#7a5a50', thatch: '#6a4e3c', grass: '#7a5a48',
  };
  return {
    stone, wall: '#857b76', wallLow: '#3e3a44', wallTop: '#b3a89e', roof: '#9a9088', lip: '#c4b8aa', earth: '#3a3640', earthDeep: '#100e16', street: '#3c3a44', streetFar: '#2b2a34',
    houses: ['#8a8078', '#7a716c', '#958a80', '#827870'], houseLow: '#2e2b36', trim: '#b5aa9c', wood: '#3a2a22', woodHi: '#7a5a40', dark: '#07080e',
    room: '#4a4450', roomLow: '#262430', leaf: '#2f4c4e', leafHi: '#55807a', bark: '#4c4f5c', barkHi: '#7c8290', thatch: '#6e5c42', grass: '#5c6a6e',
  };
}

export class World3D {
  constructor(stage, level) {
    this.stage = stage; this.lvl = level;
    this.b = BIOMES[level.biome] || BIOMES.clay;
    this.p = palette3(level.biome, this.b);
    if (!level.art) dress(level);
    this.group = new THREE.Group();
    this.mats = stage.mats;
    this.disposables = []; this.lamps = []; this.anim = []; this.smokes = [];
    this.batch = new Batch();
    this.buildSolids();
    this.buildPlatforms();
    this.buildWater();
    this.buildFar();
    dressWorld(this);
    this.batch.build(this);
    stage.world.add(this.group);
    stage.lampList = this.lamps;
  }
  depthOf(tx, ty) { return this.lvl.matAt(tx, ty) === MAT.earth ? Z_EARTH : Z_MASS; }

  buildSolids() {
    const lvl = this.lvl, p = this.p, A = lvl.art, W = lvl.w, H = lvl.h, B = this.batch;
    const solid = (x, y) => lvl.get(x, y) === SOLID;
    const zb = (x, y) => (x < 0 || x >= W || y >= H || y < 0 ? Z_EARTH : this.depthOf(x, y));
    const wallKey = p.stone ? 'stone' : 'plaster';
    const cLip = lin(p.lip), cRoof = lin(p.roof), cStreet = lin(p.street), cStreetFar = lin(p.streetFar);
    // the street's level at each column boundary, averaged over a few columns: earth darkens with depth below it
    const gRow = (c) => { c = clamp(c, 0, W - 1); for (let y = 0; y < H; y++) if (solid(c, y) && lvl.matAt(c, y) === MAT.earth) return y; return H; };
    const sm = new Float32Array(W + 1); for (let c = 0; c <= W; c++) { let a = 0; for (let k = -3; k <= 2; k++) a += gRow(c + k); sm[c] = a / 6; }
    const eSh = (c, row) => mixLin(p.earth, p.earthDeep, clamp((row - sm[c]) / 5, 0, 1));
    for (let tx = 0; tx < W; tx++) for (let ty = 0; ty < H; ty++) {
      if (!solid(tx, ty)) continue;
      const earth = lvl.matAt(tx, ty) === MAT.earth;
      const x0 = tx * T, x1 = x0 + T, yT = -ty * T, yB = yT - T, back = zb(tx, ty);
      const top = A.runTop[ty * W + tx], d0 = ty - top, d1 = d0 + 1;
      // a wall is darker towards its foot, where damp rises and feet scuff: count the wall tiles still below this one
      let below = 0; if (!earth) while (below < 3 && solid(tx, ty + 1 + below) && lvl.matAt(tx, ty + 1 + below) !== MAT.earth) below++;
      const foot = (k) => (earth ? 1 : 0.74 + 0.26 * clamp(k / 2.2, 0, 1));
      const shade = (d, k, cx, cy) => { const c = mixLin(p.wall, p.wallLow, clamp(d / 8, 0, 1) * 0.75), f = foot(k) * (0.9 + 0.2 * hash2(cx, cy, lvl.seed + 21)); return [c[0] * f, c[1] * f, c[2] * f]; }; // hand-laid plaster: each corner a little lighter or darker
      const cT = earth ? eSh(tx, ty) : shade(d0, below + 1, tx, ty), cB = earth ? eSh(tx, ty + 1) : shade(d1, below, tx, ty + 1), cT2 = earth ? eSh(tx + 1, ty) : shade(d0, below + 1, tx + 1, ty), cB2 = earth ? eSh(tx + 1, ty + 1) : shade(d1, below, tx + 1, ty + 1);
      const front = B.mb(earth ? 'earth' : wallKey, x0), open = !solid(tx, ty - 1);
      // the cut face towards the camera; where the top is open, a pale lip runs along its upper edge
      if (open) {
        const yl = yT - (earth ? 5 : 7), cl = p.stone ? mixLin(p.lip, earth ? p.earth : p.wall, 0.62) : earth ? mixLin(p.lip, p.earth, 0.25) : cLip; // in granite the edge is a worn arris, not a white line
        front.quad([x0, yl, ZF], [x1, yl, ZF], [x1, yT, ZF], [x0, yT, ZF], [0, 0, 1], cl);
        front.quad([x0, yB, ZF], [x1, yB, ZF], [x1, yl, ZF], [x0, yl, ZF], [0, 0, 1], cB, null, cB2, cT2, cT);
      } else front.quad([x0, yB, ZF], [x1, yB, ZF], [x1, yT, ZF], [x0, yT, ZF], [0, 0, 1], cB, null, cB2, cT2, cT);
      if (earth) { // stones bedded in the cut, and dry grass along the lip of the street
        const h1 = hash2(tx, ty, lvl.seed + 3);
        if (h1 < 0.13 && !open && solid(tx, ty + 1)) { const rx = 6 + h1 * 80, k = clamp((ty - sm[tx]) / 5, 0, 1), cs = mixLin(mixLin(p.earth, p.earthDeep, k), p.lip, 0.1), ct = mixLin(mixLin(p.earth, p.earthDeep, k), p.lip, 0.26); front.ball(x0 + 6 + hash2(tx, ty, 5) * 20, yT - 8 - hash2(tx, ty, 9) * 16, ZF - 2.6, rx, rx * (0.5 + h1 * 2), 4.4, 5, (u, v) => (v > 0.6 ? ct : cs)); }
        if (open && lvl.get(tx, ty - 1) === 0 && h1 > 0.62) { const gm = B.mb('plain', x0), gc = lin(p.grass), gd = mixLin(p.grass, p.earth, 0.5), gx = x0 + 4 + hash2(tx, 2, 7) * 22; for (let i = 0; i < 5; i++) { const a = (hash2(tx, i, 11) - 0.5) * 1.3, hh = 6 + hash2(tx, i, 13) * 11; gm.limb(gx + i * 1.6, yT + 1.2, ZF - 2.5, gx + i * 1.6 + Math.sin(a) * hh * 0.6, yT + 1.2 + hh, ZF - 2.5 + (hash2(tx, i, 17) - 0.5) * 4, 0.95, 0.12, 4, gd, gc); } }
      }
      // a face towards each neighbour that does not cover it: all of it where the neighbour is air, the part
      // behind a shallower neighbour otherwise
      const side = (nx, ny, emit) => { if (!solid(nx, ny)) emit(back, ZF); else { const nb = zb(nx, ny); if (nb > back) emit(back, nb); } };
      const sideCol = earth ? mixLin(p.earth, p.earthDeep, 0.3) : mixLin(p.wall, p.wallLow, 0.25 + clamp(d0 / 8, 0, 1) * 0.5);
      side(tx, ty - 1, (z0, z1) => {
        if (earth) { // the street: it runs back a long way, so it is cut in strips that fade towards the haze
          const tp = B.mb(p.stone ? 'stone' : 'paving', x0); let za = z1;
          // each corner takes a little of its own tone from where it stands, so the ground is worn, not printed
          const tone = (x, z) => (p.stone ? 0.55 + 0.6 * hash2(Math.round(x / T), Math.round(z / 40), lvl.seed) : 0.86 + 0.26 * hash2(Math.round(x / T), Math.round(z / 40), lvl.seed)), col = (x, z) => { const c = mixLin(p.street, p.streetFar, clamp(-z / 700, 0, 1)), k = tone(x, z); return [c[0] * k, c[1] * k, c[2] * k]; };
          for (const zc of [-10, -64, -120, -420, z0]) { if (zc >= za) continue; tp.quad([x0, yT, za], [x1, yT, za], [x1, yT, zc], [x0, yT, zc], [0, 1, 0], col(x0, za), null, col(x1, za), col(x1, zc), col(x0, zc)); za = zc; }
          // kerb stones along the lip of the cut, none quite like its neighbour
          const kb = B.mb('stone', x0); for (let i = 0; i < 2; i++) { const h1 = hash2(tx * 2 + i, 91, lvl.seed), xa = x0 + i * 16 + 0.7, xb = xa + 14.6; kb.box(xa, yT - 3, ZF - 5.5 - h1 * 2, xb, yT + 1.6 + h1 * 1.4, ZF + 0.9, mixLin(p.lip, p.street, 0.35 + h1 * 0.4), { top: mixLin(p.lip, p.street, 0.15 + h1 * 0.3) }); }
        } else if (p.stone) { // granite tops: flags laid edge to edge, each a little apart in tone, darker than the wall face catches the moon
          const tn = (x, z) => { const k = 0.34 + 0.4 * hash2(Math.round(x / T), Math.round(z / 46), lvl.seed + 7); return [cRoof[0] * k, cRoof[1] * k, cRoof[2] * k]; }; let za = z1;
          const tp = B.mb('stone', x0); // laid stone, like the faces: seen from above its courses are flags
          for (const zc of [-20, -66, -112, -160, z0]) { if (zc >= za) continue; tp.quad([x0, yT, za], [x1, yT, za], [x1, yT, zc], [x0, yT, zc], [0, 1, 0], tn(x0, za), null, tn(x1, za), tn(x1, zc), tn(x0, zc)); za = zc; }
        } else B.mb(wallKey, x0).quad([x0, yT, z1], [x1, yT, z1], [x1, yT, z0], [x0, yT, z0], [0, 1, 0], cRoof);
      });
      side(tx, ty + 1, (z0, z1) => B.mb(earth ? 'earth' : wallKey, x0).quad([x0, yB, z0], [x1, yB, z0], [x1, yB, z1], [x0, yB, z1], [0, -1, 0], mixLin(p.wallLow, p.dark, 0.3)));
      // The faces that run back from the lens. In granite they are laid stone like the fronts. Where one looks onto
      // water it is a quay: walled in the district's own masonry down to the bed, with a row of coping stones on top.
      const quay = (xf) => lvl.water.some((wt) => Math.abs(wt.x0 - xf) < 2 || Math.abs(wt.x1 - xf) < 2);
      const sideFace = (xf, nx, z0, z1) => {
        const q = earth && quay(xf), key = q || (earth && p.stone) ? wallKey : earth ? 'earth' : wallKey;
        const cA = q ? mixLin(p.wall, p.wallLow, 0.35 + clamp(d0 / 5, 0, 1) * 0.4) : earth && p.stone ? mixLin(p.wallLow, p.earth, 0.35) : sideCol;
        const m = B.mb(key, x0); let za = z1;
        // cut in strips so each takes its own tone, and the far ones sink towards the haze
        for (const zc of [-40, -120, -260, -520, z0]) {
          if (zc >= za) continue;
          const tn = (z) => { const k = 0.8 + 0.34 * hash2(Math.round(z / 40), ty, lvl.seed + tx); return [cA[0] * k, cA[1] * k, cA[2] * k]; };
          if (nx < 0) m.quad([xf, yB, zc], [xf, yB, za], [xf, yT, za], [xf, yT, zc], [-1, 0, 0], tn(zc), null, tn(za), tn(za), tn(zc));
          else m.quad([xf, yB, za], [xf, yB, zc], [xf, yT, zc], [xf, yT, za], [1, 0, 0], tn(za), null, tn(zc), tn(zc), tn(za));
          za = zc;
        }
        if (q && open) { const kb = B.mb('stone', x0); for (let z = ZF - 6, i = 0; z > -760; z -= 34, i++) { const h1 = hash2(tx + i * 3, 57, lvl.seed); kb.box(xf - 7, yT - 4, z - 31 - h1 * 2, xf + 7, yT + 2.2 + h1 * 1.6, z, mixLin(p.lip, p.wall, 0.3 + h1 * 0.4), { top: mixLin(p.lip, p.wall, 0.1 + h1 * 0.3) }); } }
      };
      side(tx - 1, ty, (z0, z1) => sideFace(x0, -1, z0, z1));
      side(tx + 1, ty, (z0, z1) => sideFace(x1, 1, z0, z1));
    }
    // under the lowest row the earth goes on down, so the picture can follow her onto the lowest streets and keep her
    // feet clear of its foot
    B.mb('earth', 0).quad([0, -(H + 8) * T, ZF], [W * T, -(H + 8) * T, ZF], [W * T, -H * T, ZF], [0, -H * T, ZF], [0, 0, 1], lin(p.earthDeep));
    // beyond the two ends of the level the ground simply carries on, so the far streets never run out
    for (const [tx, xa, xb] of [[0, -2600, 0], [W - 1, W * T, W * T + 2600]]) {
      let ty = 0; while (ty < H && !solid(tx, ty)) ty++;
      const yT = -ty * T, yB = -(H + 8) * T, m = B.mb('earth', tx * T), tp = B.mb('paving', tx * T);
      m.quad([xa, yB, ZF], [xb, yB, ZF], [xb, yT, ZF], [xa, yT, ZF], [0, 0, 1], lin(p.earthDeep), null, lin(p.earthDeep), lin(p.earth), lin(p.earth));
      tp.quad([xa, yT, ZF], [xb, yT, ZF], [xb, yT, Z_EARTH], [xa, yT, Z_EARTH], [0, 1, 0], cStreet, null, cStreet, cStreetFar, cStreetFar);
    }
  }

  buildPlatforms() {
    const lvl = this.lvl, p = this.p, A = lvl.art, W = lvl.w, H = lvl.h, B = this.batch;
    const plank = lin(p.woodHi), wood = lin(p.wood), hi = mixLin(p.woodHi, p.lip, 0.35);
    for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
      if (lvl.get(tx, ty) !== PLAT || A.platKind[ty * W + tx]) continue;
      let x1 = tx; while (x1 + 1 < W && lvl.get(x1 + 1, ty) === PLAT && !A.platKind[ty * W + x1 + 1]) x1++;
      const X0 = tx * T, X1 = (x1 + 1) * T, y = -ty * T, mb = B.mb('wood', X0);
      // a deck of planks on two beams
      for (let x = X0; x < X1 - 1; x += 16) mb.box(x + 0.8, y - 5, -64, Math.min(X1, x + 16) - 0.8, y, 24, plank, { top: hi, side: wood, front: mixLin(p.woodHi, p.wood, 0.35) });
      for (const z of [-46, 12]) mb.box(X0 - 3, y - 12, z - 3.5, X1 + 3, y - 5, z + 3.5, wood);
      if (p.stone) {
        // In the granite quarter a deck of dark timber is lost against dark stone by night: a pale stone nosing
        // along its front edge, and a thread of lamplight under it, say where the footing is.
        B.mb('plain', X0).box(X0 - 1.5, y - 2.4, 21.6, X1 + 1.5, y + 0.6, 25, lin(p.wallTop), { top: lin(p.lip) });
        const lg = lin(this.b.lamp); B.mb('glow', X0).box(X0 + 2, y - 4.3, 24.7, X1 - 2, y - 3.1, 25.3, [lg[0] * 0.95, lg[1] * 0.95, lg[2] * 0.95]);
      }
      // what holds it: joists let into the back wall of a room; posts down to the ground behind the lane where it
      // is near; otherwise ropes up to whatever is overhead
      const inRoom = lvl.rooms.some((r) => tx >= r.x0 && x1 <= r.x1 && ty >= r.y0 && ty <= r.y1 + 1), yS = ty * T;
      const onSpire = lvl.decor.some((d) => d.type === 'spire' && d.rows.includes(ty) && Math.abs(tx * T - d.x) < 6 * T); // a tower's balcony: the tower carries it
      if (onSpire) { /* held by the spire's own corbels */ }
      else if (inRoom) { for (let x = X0 + 10; x <= X1 - 6; x += 40) mb.limb(x, y - 9, -62, x, y - 9, Z_MASS + 44, 2.7, 2.7, 6, wood); }
      else for (const px of [X0 + 5, X1 - 5]) {
        const dn = lvl.groundBelow(px, yS + T, 9 * T), up = lvl.ceilingAbove(px, yS - 2, 9 * T);
        if (dn < 9 * T) mb.limb(px, y - 12, -58, px, y - T - dn - 4, -58, 2.5, 2.9, 6, wood, hi);
        else if (up < 9 * T) for (const z of [-58, 18]) mb.limb(px, y - 2, z, px, y + up + 2, z, 0.6, 0.6, 4, lin(p.dark));
      }
      tx = x1;
    }
  }

  // ---- the country beyond the city's last street -------------------------------------------------------
  // From there the ground runs on in slabs, each further into the haze, and each canal runs on through them as a
  // river: straight for a while, then drawing away to one side, until its own bank and what stands on it hide it.
  // Nothing here is one sheet of water behind the whole city: every river is its own, and each goes its own way.
  buildFar() {
    const lvl = this.lvl, p = this.p, B = this.batch, W = lvl.w, H = lvl.h;
    this.far = null;
    if (lvl.biome === 'boss') return; // the arena keeps its own distance, full of smoke
    const N = FAR_OFF.length, SL = FAR_SL, PAD = FAR_PAD, n = W + 2 * PAD, wallKey = p.stone ? 'stone' : 'plaster';
    const solid = (x, y) => lvl.get(x, y) === SOLID;
    const gRow = (c) => { c = clamp(c, 0, W - 1); for (let y = 0; y < H; y++) if (solid(c, y) && lvl.matAt(c, y) === MAT.earth) return y; return H; };
    // the street's height at each column (a canal's own columns take their banks' height), and the same smoothed:
    // far off, the city's terraces are lost in the general lie of the land
    const exact = new Float32Array(n), smooth = new Float32Array(n);
    for (let i = 0; i < n; i++) exact[i] = -gRow(i - PAD) * T;
    const rivers = lvl.water.map((wt, i) => {
      const tx0 = Math.round(wt.x0 / T), tx1 = Math.round(wt.x1 / T), bank = Math.max(exact[clamp(tx0 - 1 + PAD, 0, n - 1)], exact[clamp(tx1 + PAD, 0, n - 1)]);
      for (let tx = tx0; tx < tx1; tx++) exact[clamp(tx + PAD, 0, n - 1)] = bank;
      return { wt, tx0, tx1, y: -wt.y, dir: hash2(i + 3, 7, lvl.seed) < 0.5 ? -1 : 1 };
    });
    for (let i = 0; i < n; i++) { let a = 0; for (let k = -12; k <= 12; k++) a += exact[clamp(i + k, 0, n - 1)]; smooth[i] = a / 25; }
    // the columns a river covers in slab k: where it was at the near edge, where it is at the far edge, and all between
    const span = (r, k) => { const a = FAR_OFF[Math.max(0, k - 1)] * r.dir, b2 = FAR_OFF[k] * r.dir; return [r.tx0 + Math.min(a, b2), r.tx1 + Math.max(a, b2)]; };
    const riverCol = (tx, k) => { for (const r of rivers) { const sp = span(r, k); if (tx >= sp[0] && tx < sp[1]) return r; } return null; };
    const land = (tx, k) => {
      const i = clamp(tx + PAD, 0, n - 1); let y = k <= 0 ? exact[i] : k === 1 ? (exact[i] + smooth[i]) / 2 : smooth[i];
      for (const r of rivers) { const sp = span(r, Math.max(0, k)); if (tx >= sp[0] - 7 && tx < sp[1] + 7) y = Math.max(y, r.y + 28); } // a river keeps to its bed: the ground beside it stands above the water
      return Math.round(y / 4) * 4;
    };
    const slab = (z) => Math.floor((Z_EARTH - z) / SL);
    this.far = {
      N, SL, rivers, span, slab, zNear: (k) => Z_EARTH - k * SL,
      // the ground under a footprint (tiles across, z from near to far): the highest it stands on, so nothing floats
      land: (ta, tb, zn, zf) => { let y = -1e9; for (let k = Math.max(0, slab(zn)); k <= Math.min(N - 1, slab(zf)); k++) for (let tx = Math.floor(ta); tx <= Math.ceil(tb); tx++) y = Math.max(y, land(tx, k)); return y === -1e9 ? land(Math.round((ta + tb) / 2), N - 1) : y; },
      // is any of that footprint river?
      wet: (ta, tb, zn, zf) => { for (let k = Math.max(0, slab(zn)); k <= Math.min(N - 1, slab(zf)); k++) for (const r of rivers) { const sp = span(r, k); if (tb >= sp[0] && ta < sp[1]) return true; } return false; },
    };
    B.far = true;
    const prev = new Float32Array(n), ys = new Float32Array(n), wet = new Uint8Array(n), rects = rivers.map(() => []);
    for (let i = 0; i < n; i++) { const r = riverCol(i - PAD, 0); prev[i] = r ? r.y : exact[i]; }
    const cLand = mixLin(p.streetFar, p.earth, 0.3), cBank = mixLin(p.wall, p.wallLow, 0.55), cBankTop = mixLin(p.wall, p.lip, 0.3), cCliff = mixLin(p.earth, p.earthDeep, 0.35);
    for (let k = 0; k < N; k++) {
      const z0 = Z_EARTH - k * SL, z1 = z0 - SL;
      for (let i = 0; i < n; i++) { const r = riverCol(i - PAD, k); wet[i] = r ? 1 : 0; ys[i] = r ? r.y : land(i - PAD, k); }
      for (let ri = 0; ri < rivers.length; ri++) { const sp = span(rivers[ri], k); rects[ri].push([sp[0] * T, sp[1] * T, z0, z1]); }
      for (let i = 0; i < n;) {
        let j = i + 1; while (j < n && wet[j] === wet[i] && ys[j] === ys[i]) j++;
        const xa = (i - PAD) * T, xb = (j - PAD) * T, y = ys[i];
        if (!wet[i]) { // the ground itself, each stretch a little apart in tone
          const kk = 0.8 + 0.34 * hash2(i, k, lvl.seed + 31), kf = 0.8 + 0.34 * hash2(i, k + 1, lvl.seed + 31);
          B.mb(p.stone ? 'stone' : 'paving', xa).quad([xa, y, z0], [xb, y, z0], [xb, y, z1], [xa, y, z1], [0, 1, 0], [cLand[0] * kk, cLand[1] * kk, cLand[2] * kk], null, [cLand[0] * kk, cLand[1] * kk, cLand[2] * kk], [cLand[0] * kf, cLand[1] * kf, cLand[2] * kf], [cLand[0] * kf, cLand[1] * kf, cLand[2] * kf]);
        }
        if (j < n && ys[j] !== y) { // where one stretch stands above the next: a bank, walled where it meets water
          const lo = Math.min(y, ys[j]), hi = Math.max(y, ys[j]), bank = wet[i] || wet[j], m = B.mb(bank ? wallKey : 'earth', xb), c = bank ? cBank : cCliff, ct = bank ? cBankTop : c;
          if (ys[j] < y) m.quad([xb, lo, z0], [xb, lo, z1], [xb, hi, z1], [xb, hi, z0], [1, 0, 0], c, null, c, ct, ct);
          else m.quad([xb, lo, z1], [xb, lo, z0], [xb, hi, z0], [xb, hi, z1], [-1, 0, 0], c, null, c, ct, ct);
        }
        i = j;
      }
      for (let i = 0; i < n;) { // and the faces towards the lens, where this slab stands above the one in front of it
        if (ys[i] <= prev[i] + 0.5) { i++; continue; }
        let j = i + 1; while (j < n && ys[j] === ys[i] && prev[j] === prev[i]) j++;
        const xa = (i - PAD) * T, xb = (j - PAD) * T;
        B.mb(wallKey, xa).quad([xa, prev[i], z0], [xb, prev[i], z0], [xb, ys[i], z0], [xa, ys[i], z0], [0, 0, 1], cBank, null, cBank, cBankTop, cBankTop);
        i = j;
      }
      prev.set(ys);
    }
    B.far = false;
    // the rivers' water: one sheet per river, laid slab by slab along its course
    for (let ri = 0; ri < rivers.length; ri++) {
      const pos = [], nor = [], uv = [], idx = [], y = rivers[ri].y;
      rects[ri].forEach(([xa, xb, z0, z1], q) => { pos.push(xa, y, z0, xb, y, z0, xb, y, z1, xa, y, z1); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3); });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      const m = new THREE.Mesh(g, this.mats.water(this.b, this.stage.lookName)); m.renderOrder = 5; m.frustumCulled = false; this.group.add(m); this.disposables.push(g);
    }
  }

  buildWater() {
    const lvl = this.lvl, b = this.b;
    for (const w of lvl.water) {
      const g = new THREE.PlaneGeometry(w.x1 - w.x0, ZF - Z_EARTH, 1, 1);
      g.rotateX(-Math.PI / 2); g.translate((w.x0 + w.x1) / 2, -w.y, (ZF + Z_EARTH) / 2);
      const m = new THREE.Mesh(g, this.mats.water(b, this.stage.lookName));
      m.receiveShadow = false; m.castShadow = false; m.renderOrder = 5; this.group.add(m); this.disposables.push(g);
      // the cut face of the water: see-through at the surface, dark at the bed
      const sk = SKIES[this.stage.lookName] || SKIES.clay, hz = sk.stops[sk.stops.length - 3][1];
      // the cut face takes the sky's colour at the top, as the surface does, and goes down into the water's own dark
      // Its body is the district's own water, a little towards teal; just under the surface it takes some of the
      // sky's light, and it darkens quickly on the way down, so the face has depth and is not one flat slab.
      // At the top it is the colour the surface itself shows there (the sky it mirrors), and it is no brighter than
      // the hour allows: a lit pane under a dark river would look like a tank let into the ground.
      const night = !!this.p.stone, dim = night ? 0.6 : 0.92, sc = (c) => [c[0] * dim, c[1] * dim, c[2] * dim], body = mixLin(b.waterMid, '#3f96a8', night ? 0.16 : 0.5);
      const mb = new MB(), top = sc(mixLin(mixLin(body, b.waterTop, night ? 0.07 : 0.46), hz, 0.05)), mid = sc(mixLin(body, mixLin(b.waterDeep, '#081c2c', 0.5), 0.3)), deep = sc(mixLin(b.waterDeep, '#081c2c', 0.5)), yb = -(w.bed || w.y + 120), line = mixLin(b.waterTop, b.waterGlint, night ? 0.3 : 0.5);
      const ym = -w.y + (yb + w.y) * 0.3;
      { // where the quays stand in the water: a dark wet band up the wall and a pale line of scum along it
        const wet = this.batch.mb(wallKeyOf(this.p), w.x0), cw = mixLin(this.p.wallLow, this.p.dark, 0.5), foam = mixLin(b.waterTop, '#ffffff', 0.25);
        for (const [xq, nx] of [[w.x0 + 0.6, 1], [w.x1 - 0.6, -1]]) for (let za = ZF - 1; za > Z_EARTH + 10; za -= 96) {
          const zc = Math.max(Z_EARTH, za - 96), q = (y0, y1, c) => (nx > 0 ? wet.quad([xq, y0, zc], [xq, y0, za], [xq, y1, za], [xq, y1, zc], [1, 0, 0], c) : wet.quad([xq, y0, za], [xq, y0, zc], [xq, y1, zc], [xq, y1, za], [-1, 0, 0], c));
          q(-w.y - 2, -w.y + 11, cw); q(-w.y - 1, -w.y + 1.6, foam);
        }
      }
      for (let x = w.x0; x < w.x1; x += 10) { // strips: the top corners (uv.y = 1) rise and fall in the material
        const xe = Math.min(w.x1, x + 10);
        mb.quad([x, yb, ZF - 0.5], [xe, yb, ZF - 0.5], [xe, ym, ZF - 0.5], [x, ym, ZF - 0.5], [0, 0, 1], deep, [0, 0, 1, 0, 1, 0, 0, 0], deep, mid, mid);
        mb.quad([x, ym, ZF - 0.5], [xe, ym, ZF - 0.5], [xe, -w.y, ZF - 0.5], [x, -w.y, ZF - 0.5], [0, 0, 1], mid, null, mid, top, top);
        mb.quad([x, -w.y - 2.4, ZF - 0.3], [xe, -w.y - 2.4, ZF - 0.3], [xe, -w.y + 0.4, ZF - 0.3], [x, -w.y + 0.4, ZF - 0.3], [0, 0, 1], line, [0, 1, 1, 1, 1, 1, 0, 1]); // the bright line where the surface meets the cut
      }
      const cut = new THREE.Mesh(mb.build(), this.mats.waterCut); cut.renderOrder = 6; this.group.add(cut); this.disposables.push(cut.geometry);
    }
  }

  dispose() {
    this.stage.world.remove(this.group);
    for (const g of this.disposables) g.dispose();
    this.disposables.length = 0; this.stage.lampList = [];
  }
}
