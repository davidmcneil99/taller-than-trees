// The giraffe, in the round. Nothing here decides how she moves: the 2D rig still solves every joint, every
// point of the neck and every link of the cloth, exactly as the combat needs them. This module wraps that
// skeleton in solid form: a barrel for the body, tubes for legs, neck and tail, a modelled head, ribbons.
import * as THREE from '../lib/three.js';
import { RIG_S } from '../rig.js';
import { Dyn, loft, lin } from './dyn.js';
import { makeCanvas, RNG, clamp, lerp, TAU, heartbeat } from '../util.js';
import { halo, setHalo } from './machines.js';

const PAL = { cream: '#f1dcae', creamHi: '#fbeecb', creamLo: '#d9b98a', patch: '#b25f28', patchHi: '#c8742f', patchLo: '#96481c', line: '#2c150d', mane: '#7c3a16', hoof: '#2b211c', tuft: '#24160f', muzzle: '#6b4430', earIn: '#f0c8b4', eye: '#170d0a', leg: '#ecd9b0', legLo: '#f4e7c6', wrap: '#2fe6d6', sash: '#1f6f86', sashLo: '#123f58', sashHi: '#e9b35a' };
const C = {}; for (const k in PAL) C[k] = lin(PAL[k]);
C.shank = lin('#dcc49a'); C.sock = lin('#b79a74');
const COAT_UNITS = 96; // one repeat of the coat texture covers this many rig units
const LEAN = 0.24;     // she stands turned a little towards the camera, so the far legs and the chest show
let COAT = null;       // one coat texture serves every copy of her

// ---- the coat: a tiling net of chestnut patches on cream
function clipPoly(poly, mx, my, nx, ny) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = (a[0] - mx) * nx + (a[1] - my) * ny, db = (b[0] - mx) * nx + (b[1] - my) * ny;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
function coatTexture() {
  const S = 512, G = 8, cell = S / G, c = makeCanvas(S, S), x = c.getContext('2d'), rng = new RNG(4711);
  x.fillStyle = PAL.cream; x.fillRect(0, 0, S, S);
  const sites = [];
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) sites.push([(i + 0.5 + (j % 2 ? 0.5 : 0) + rng.range(-0.3, 0.3)) * cell, (j + 0.5 + rng.range(-0.3, 0.3)) * cell, rng.range(-1, 1)]);
  const gap = 13;
  for (const s of sites) {
    const R = cell * 1.7;
    let poly = [[s[0] - R, s[1] - R], [s[0] + R, s[1] - R], [s[0] + R, s[1] + R], [s[0] - R, s[1] + R]];
    for (const o of sites) for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      if (o === s && !ox && !oy) continue;
      const dx = o[0] + ox * S - s[0], dy = o[1] + oy * S - s[1], d = Math.hypot(dx, dy);
      if (d > cell * 3.4 || poly.length < 3) continue;
      const nx = dx / d, ny = dy / d;
      poly = clipPoly(poly, s[0] + nx * (d / 2 - gap / 2), s[1] + ny * (d / 2 - gap / 2), nx, ny);
    }
    if (poly.length < 3) continue;
    const col = s[2] > 0.35 ? PAL.patchHi : s[2] < -0.45 ? PAL.patchLo : PAL.patch;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      x.save(); x.translate(ox * S, oy * S);
      x.beginPath();
      const n = poly.length;
      for (let i = 0; i < n; i++) { // corners rounded off: each is cut a third of the way along its two edges
        const p0 = poly[(i + n - 1) % n], p1 = poly[i], p2 = poly[(i + 1) % n], f = 0.3;
        const ax = p1[0] + (p0[0] - p1[0]) * f, ay = p1[1] + (p0[1] - p1[1]) * f, bx = p1[0] + (p2[0] - p1[0]) * f, by = p1[1] + (p2[1] - p1[1]) * f;
        if (i === 0) x.moveTo(ax, ay); else x.lineTo(ax, ay);
        x.quadraticCurveTo(p1[0], p1[1], bx, by);
      }
      x.closePath(); x.fillStyle = col; x.fill();
      const g = x.createRadialGradient(s[0], s[1], 0, s[0], s[1], cell * 0.75); // a darker heart to each patch
      g.addColorStop(0, 'rgba(120,52,18,0.42)'); g.addColorStop(1, 'rgba(120,52,18,0)');
      x.fillStyle = g; x.fill();
      x.restore();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

// ---- shapes, in rig units, y up. [x, top, bottom, half-width]
const BODY_ST = [ // the back climbs steeply from a low croup to high withers; the chest is deep, the belly tucks up behind
  [-34.9, 0.4, -0.4, 0.5], [-33.7, 4.2, -4.2, 4.8], [-31, 6.6, -7.2, 8.6], [-26, 9.2, -10.2, 11.4], [-18, 10.4, -11, 12.4], [-9, 12.6, -12.2, 12.9], [0, 16.8, -14.2, 13.2],
  [8, 22.6, -16.8, 13.6], [15, 28.2, -18.6, 13.4], [21, 30.6, -18.2, 12.6], [27, 27.8, -15.4, 11], [31.5, 19.8, -11, 8.4], [34, 10.6, -2.4, 4.6], [35.1, 6, 5, 0.5],
];
const HEAD_ST = [ // a long tapering face: cranium, a narrow bridge, the bulb of the muzzle
  [-8.9, -0.6, -1.4, 0.5], [-8.2, 3.6, -4.6, 4.2], [-5.6, 8.4, -7.8, 6.4], [0, 9.9, -10.4, 7.4], [6, 11.1, -10.6, 7.6], [11, 10.7, -9.9, 7.3], [15, 8.5, -9.7, 6.7],
  [22.5, 6.2, -9.2, 5.6], [30, 4.3, -9.3, 4.9], [36.5, 2.9, -9.2, 5.2], [41, 1.7, -8.2, 5.1], [43.8, -0.4, -6.4, 3.8], [45.2, -3, -4.4, 0.5],
];
const HEAD_E = 2.3;
function stationAt(st, x) {
  let i = 0; while (i < st.length - 2 && st[i + 1][0] < x) i++;
  const a = st[i], b = st[i + 1], f = clamp((x - a[0]) / (b[0] - a[0]), 0, 1);
  return { cy: (lerp(a[1], b[1], f) + lerp(a[2], b[2], f)) / 2, hy: (lerp(a[1], b[1], f) - lerp(a[2], b[2], f)) / 2, hz: lerp(a[3], b[3], f) };
}
// how far the skull's surface stands out from its middle plane at a point on its side
function headZ(x, y) { const s = stationAt(HEAD_ST, x), q = Math.min(1, Math.abs((y - s.cy) / s.hy)); return s.hz * Math.pow(1 - Math.pow(q, HEAD_E), 1 / HEAD_E); }

// a small ellipsoid as a tube of rings along x
function ball(dyn, cx, cy, cz, rx, ry, rz, col, K = 8, R = 6, patch = 0) {
  const h = dyn.tube(R, K, { col: () => col, patch: () => patch, uv: (i, k) => [(cx + 40 - rx + (i / (R - 1)) * rx * 2) / COAT_UNITS, 0.2 + cz * 0.01 + (k / K) * ((ry + rz) * 3.2) / COAT_UNITS] });
  return () => { for (let j = 0; j < R; j++) { const a = (j / (R - 1)) * Math.PI, s = Math.max(0.04, Math.sin(a)); dyn.ring(h, j, cx - Math.cos(a) * rx, cy, cz, 1, 0, 0, 0, 1, 0, ry * s, rz * s, -Math.cos(a) * 0.95); } };
}
// a static tube through points [x, y, z]
function wire(dyn, pts, r, col, K = 6, patch = 0, rb) {
  const h = dyn.tube(pts.length, K, { col: typeof col === 'function' ? col : () => col, patch: () => patch });
  return () => dyn.path(h, pts.map((p) => ({ x: p[0], y: p[1], z: p[2] })), r, rb === undefined ? r : rb);
}

export class Hero3D {
  constructor(stage) {
    const mats = stage.mats;
    this.coat = COAT || (COAT = coatTexture());
    this.mat = mats.actor({ coat: this.coat, rim: 0.75, far: 0.56, neutral: 0.62, glow: 1.25 });
    this.line = mats.outline(1.15);
    this.group = new THREE.Group();
    this.meshes = [];
    const add = (geo, parent = this.group, outline = true) => {
      const g = new THREE.Group(); parent.add(g);
      const m = new THREE.Mesh(geo, this.mat); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; g.add(m); this.meshes.push(m);
      if (outline) { const o = new THREE.Mesh(geo, this.line); o.frustumCulled = false; g.add(o); this.meshes.push(o); }
      return g;
    };
    // ---- body
    {
      const d = new Dyn(), n = BODY_ST.length;
      const L = loft(d, BODY_ST, 20, {
        phase: Math.PI, e: 2.25,
        col: (i, k, a) => (a > Math.PI * 0.6 ? C.creamHi : C.cream),
        patch: (i, k, a) => 1 - clamp((a - Math.PI * 0.6) / (Math.PI * 0.24), 0, 1),
        uv: (i, k) => [(BODY_ST[i][0] + 40) / COAT_UNITS, (k / 20) * 0.92],
      });
      // the masses the legs hang from: haunches behind, shoulders in front, both under the coat
      const W = [];
      for (const sd of [1, -1]) {
        W.push(ball(d, -19, -1.5, sd * 8.2, 13.5, 14.5, 6.6, C.cream, 10, 7, 1));
        W.push(ball(d, 19.5, -1, sd * 8.4, 10.5, 15, 6, C.cream, 10, 7, 1));
      }
      W.push(ball(d, 30, 8, 0, 8, 12, 9.6, C.cream, 10, 7, 1)); // the breast, under the root of the neck
      d.build(false); L.write(); for (const w of W) w(); this.body = add(d.geo);
    }
    // ---- head
    this.head = new THREE.Group(); this.group.add(this.head);
    {
      const d = new Dyn(), W = [];
      const L = loft(d, HEAD_ST, 16, {
        e: HEAD_E,
        col: (i, k, a) => {
          const x = HEAD_ST[i][0];
          let c = a > Math.PI * 0.72 ? C.creamLo : C.cream;
          if (a < Math.PI * 0.3 && x > -1 && x < 39) c = C.patch;        // brow ridge and nasal bridge carry the chestnut
          const m = clamp((x - 27) / 15, 0, 1) * 0.95;                    // the muzzle darkens
          return [lerp(c[0], C.muzzle[0], m), lerp(c[1], C.muzzle[1], m), lerp(c[2], C.muzzle[2], m)];
        },
      });
      W.push(() => L.write());
      for (const sd of [1, -1]) {
        const z = (x, y, lift = 0) => sd * (headZ(x, y) + lift);
        // cheek spots
        for (const s of [[-3, 3, 3.2, 2.6], [3.4, -3.2, 3.4, 2.7], [-3.2, -4.2, 2.6, 2.4], [10, -5.6, 3, 2.2], [16.5, -5.2, 2.6, 1.9], [23.5, -5.4, 2.3, 1.6], [7.5, -0.6, 2.2, 1.7], [-6, -0.4, 1.8, 2.2]]) W.push(ball(d, s[0], s[1], z(s[0], s[1], -0.25), s[2], s[3], 0.55, C.patch, 8, 5));
        // eye: pale socket, dark ball, a bright point, a heavy lid and a level brow
        const ex = 12.6, ey = 2.6;
        W.push(ball(d, ex - 0.2, ey - 0.3, z(ex, ey, -0.5), 5.4, 4.3, 0.9, C.creamHi, 10, 6));
        W.push(ball(d, ex + 0.2, ey - 0.1, z(ex, ey, -0.1), 4.2, 3.5, 1.9, C.eye, 10, 6));
        W.push(ball(d, ex + 1.6, ey + 1.3, z(ex, ey, 1.45), 1.15, 1.15, 0.7, [2.4, 2.3, 2.0], 6, 4));
        W.push(wire(d, [[ex - 5.2, ey + 2.2, z(ex - 5.2, ey + 2.2, 0.5)], [ex - 2, ey + 3.7, z(ex - 2, ey + 3.7, 1.2)], [ex + 2, ey + 3.5, z(ex + 2, ey + 3.5, 1.3)], [ex + 5.2, ey + 1.2, z(ex + 5.2, ey + 1.2, 0.6)]], [0.4, 0.85, 0.85, 0.4], C.line, 6));
        W.push(wire(d, [[ex - 6.6, ey + 7.4, z(ex - 6.6, ey + 7.4, 0.1)], [ex - 0.5, ey + 6.6, z(ex - 0.5, ey + 6.6, 0.3)], [ex + 6.6, ey + 3.0, z(ex + 6.6, ey + 3.0, 0.15)]], [0.6, 1.2, 0.6], C.line, 6)); // the brow drops towards the nose: a set, level look
        // nostril and the line of the mouth
        W.push(ball(d, 40, 0.2, z(40, 0.2, -0.2), 1.9, 1.1, 0.6, C.line, 6, 5));
        W.push(wire(d, [[44.4, -4.7, z(44.4, -4.7) * 0.4], [42, -5, z(42, -5, 0.1)], [36.5, -5.5, z(36.5, -5.5, 0.15)], [30, -6.9, z(30, -6.9, 0.1)]], [0.4, 0.55, 0.55, 0.3], C.line, 5));
        // ossicone: wrapped like a fighter's fists, a dark tuft on the tip
        const ts = [0, 0.28, 0.3, 0.4, 0.42, 0.5, 0.52, 0.62, 0.64, 1], wr = [0, 0, 1, 1, 0, 0, 1, 1, 0, 0];
        const bx = 4.4, by = 9.0, bz = sd * 3.2, tx = 0.8, ty = 22.4, tz = sd * 5.6;
        const h = d.tube(ts.length, 8, { col: (i) => (wr[i] ? C.wrap : C.patch), patch: (i) => (wr[i] ? -1 : 0) });
        W.push(() => d.path(h, ts.map((t) => ({ x: lerp(bx, tx, t), y: lerp(by, ty, t), z: lerp(bz, tz, t) })), ts.map((t, i) => lerp(2.7, 2.15, t) + (wr[i] ? 0.45 : 0)), ts.map((t, i) => lerp(2.7, 2.15, t) + (wr[i] ? 0.45 : 0)), null, false, false));
        W.push(ball(d, tx - 0.2, ty + 1.2, tz + sd * 0.2, 3.0, 3.3, 2.9, C.tuft, 8, 5));
      }
      // the wrap: a band over the poll, knotted at the nape
      {
        const pts = [], nr = [];
        for (let i = 0; i <= 10; i++) {
          const a = lerp(-1.95, 1.95, i / 10), x = 2.6 - 6.9 * (1 - Math.cos(a)), s = stationAt(HEAD_ST, x);
          pts.push([x, s.cy + Math.cos(a) * (s.hy + 0.45), Math.sin(a) * (s.hz + 0.45)]); nr.push({ x: 0.25, y: Math.cos(a), z: Math.sin(a) });
        }
        const h = d.tube(pts.length, 6, { col: (i, k) => (k % 3 === 0 ? C.sash : C.sashLo) });
        W.push(() => d.path(h, pts.map((p) => ({ x: p[0], y: p[1], z: p[2] })), 0.75, 1.7, nr, false, false));
        W.push(ball(d, -8.5, 1.5, 0, 2.5, 3.0, 2.8, C.sash, 8, 5));
      }
      d.build(false); for (const w of W) w();
      this.headMesh = add(d.geo, this.head);
    }
    // ---- ears: one leaf, used twice
    {
      const d = new Dyn(), xs = [0, 1.6, 5.2, 9.6, 13.8, 16.6], hs = [1.7, 3.8, 6.3, 5.6, 3.1, 0.3], ws = [1.1, 1.3, 1.2, 1.0, 0.75, 0.2];
      const h = d.tube(xs.length, 8, { col: (i, k) => (k >= 1 && k <= 3 && i > 0 && i < 5 ? C.earIn : C.patch) });
      d.build(false); d.path(h, xs.map((x) => ({ x, y: 0, z: 0 })), hs, ws);
      this.ears = [1, -1].map((sd) => { const g = add(d.geo, this.head); g.position.set(-4.3, 5.4, sd * 5.4); g.scale.set(1, 1, sd); g.userData.sd = sd; return g; });
    }
    // ---- eyelids, for the blink: they sit flat until they are needed
    {
      const d = new Dyn(), W = [];
      for (const sd of [1, -1]) W.push(ball(d, 12.7, 2.5, sd * (headZ(12.6, 2.6) - 0.1), 5.0, 4.0, 2.15, C.cream, 10, 6));
      d.build(false); for (const w of W) w();
      this.lids = add(d.geo, this.head, false); this.lids.visible = false;
    }
    // ---- the glint on the crown when the pause window opens: an eight-point star that the glow pass catches
    {
      const g = new THREE.BufferGeometry(), v = [0, 0, 0], ix = [];
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, r = i % 2 ? 0.16 : 1; v.push(Math.cos(a) * r, Math.sin(a) * r, 0); }
      for (let i = 0; i < 8; i++) ix.push(0, 1 + i, 1 + ((i + 1) % 8));
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix);
      this.glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false, side: THREE.DoubleSide });
      this.glint = new THREE.Mesh(g, this.glintMat); this.glint.visible = false; this.glint.renderOrder = 50; this.glint.frustumCulled = false; this.head.add(this.glint);
    }
    // ---- everything that bends: legs, neck, mane, tail, sash and ribbons, rewritten every frame
    {
      const d = this.skin = new Dyn();
      this.legs = [0, 1, 2, 3].map((i) => d.tube(13, 12, {
        col: (r) => (r <= 3 ? C.cream : r <= 5 ? C.creamLo : r <= 7 ? C.shank : r <= 9 ? C.sock : C.hoof),
        patch: (r) => (r <= 1 ? 1 : r === 2 ? 0.95 : r === 3 ? 0.8 : r === 4 ? 0.55 : r === 5 ? 0.35 : r === 6 ? 0.16 : 0),
        uv: (r, k) => [0.07 + i * 0.23 + (k / 12) * 0.4, r * 0.1],
      }));
      this.NR = 25;
      this.neck = d.tube(this.NR + 1, 14, {
        phase: Math.PI,
        col: (i, k, a) => (a > Math.PI * 0.7 ? C.creamHi : C.cream),
        patch: (i, k, a) => 1 - clamp((a - Math.PI * 0.68) / (Math.PI * 0.2), 0, 1),
        uv: (i, k) => [0.11 + (i / 24) * (86 / COAT_UNITS), 0.31 + (k / 14) * 0.6],
      });
      this.MR = 22;
      this.mane = d.tube(this.MR, 6, { col: (i, k) => (k === 0 || k === 6 ? C.patchLo : C.mane) });
      this.tail = d.tube(11, 6, { col: (i) => (i >= 7 ? C.tuft : C.patchLo) });
      const stripes = [C.sash, C.sash, C.sashHi, C.sashLo, C.sashHi, C.sash, C.sash];
      this.band = d.tube(7, 12, { col: (i) => stripes[i] });
      const ribbon = (n, a, b) => d.tube(n + 1, 8, { col: (i, k) => (k === 2 || k === 6 ? b : a) });
      this.scarfA = ribbon(5, C.sash, C.sashHi); this.scarfB = ribbon(4, C.sashLo, C.sash);
      this.wrapA = ribbon(6, C.sash, C.sashHi); this.wrapB = ribbon(5, C.sashLo, C.sash);
      d.build(true);
      this.skinMesh = add(d.geo);
    }
    this.stage = stage; this.theta = -LEAN; this.lastT = -1; this.np = []; for (let i = 0; i <= this.NR; i++) this.np.push({ x: 0, y: 0, z: 0, nx: 0, ny: 1, w: 1 });
    stage.actors.add(this.group);
    this.strikeGlow = halo(stage.actors);
    { // The whirling neck seen as the eye sees a rotor: a faint dish of blur with a bright rim where the head runs.
      // It is a shallow cone, tipped a little to the lens exactly as the rig tips the neck, so the two agree.
      const N = 56, R = 122, a = 13 * Math.PI / 180, c = Math.cos(a), pos = [], pr = [], idx = [];
      for (let i = 0; i <= N; i++) { const ph = (i / N) * TAU; for (const k of [0.06, 0.5, 1]) { pos.push(Math.cos(ph) * c * R * k, Math.sin(a) * R * k - Math.sin(ph) * c * R * k * 0.24, Math.sin(ph) * c * R * k); pr.push(k, ph); } }
      for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) { const p0 = i * 3 + j, p1 = p0 + 3; idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aPR', new THREE.Float32BufferAttribute(pr, 2)); g.setIndex(idx);
      this.rotorMat = new THREE.ShaderMaterial({
        uniforms: { uK: { value: 0 }, uT: { value: 0 }, uAz: { value: 0 }, uFuel: { value: 1 }, uHaze: { value: 0 }, uSweep: { value: 0.3 }, uTint: { value: new THREE.Vector3(1, 1, 1) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: 'attribute vec2 aPR; varying vec2 vPR; void main() { vPR = aPR; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vPR; uniform float uK, uT, uAz, uFuel, uHaze, uSweep; uniform vec3 uTint;
          void main() {
            const float TAU = 6.2831853;
            float r = vPR.x, a = vPR.y;
            // What the eye holds of a neck turning too fast to follow, laid in the dish it sweeps: the wedge it has
            // crossed since the last picture, densest where the neck is now, and a thin veil all the way round.
            // (The neck itself, and the last places it stood, are solid things drawn with her.)
            float back = mod(uAz - a, TAU);                  // how far behind the neck this point lies, round the circle
            float fr = fwidth(r);
            float sw = max(uSweep, 0.12);
            float smear = 1.0 - smoothstep(0.0, sw * 1.15 + 0.08, back);
            float trail = exp(-back / (0.3 + 1.5 * uSweep));
            float span = smoothstep(0.03, 0.11, r) * (1.0 - smoothstep(0.985 - fr, 1.0, r));
            // the coat, spun: each patch smears round its own circle, so the dish is ringed in chestnut and cream
            float line = 1.0 - smoothstep(0.05, 0.13, 0.5 - abs(fract(r * 8.5) - 0.5));
            vec3 col = mix(vec3(0.34, 0.078, 0.016), vec3(0.89, 0.6, 0.27), 0.22 + 0.62 * line);
            col = mix(col, vec3(0.1, 0.032, 0.014), smoothstep(0.9, 0.96, r) * 0.6);      // the muzzle runs round the edge
            col *= (0.85 + 0.3 * smear) * uTint;
            float whirl = smear * 0.6 + trail * 0.14 + 0.15 + 0.1 * line;
            float whip = smear * 0.5 + trail * 0.4;
            float al = span * min(0.97, mix(whip, whirl, uHaze));
            // Round the rim runs the lift that is left: bright while there is breath, burning down to red, and a
            // dark track where it has been spent. The gauge is part of the rotor, so the eye never leaves her.
            // The line is the same few pixels wide all the way round, however the dish is turned to the eye.
            float rw = max(0.012, 1.7 * fr);
            float rim = 1.0 - smoothstep(rw * 0.55, rw, abs(r - 0.95));
            float left = step(a / TAU, uFuel);
            vec3 live = mix(vec3(1.5, 0.3, 0.22), vec3(0.3, 1.45, 1.25), smoothstep(0.16, 0.36, uFuel));
            col = mix(col, mix(vec3(0.05, 0.03, 0.07), live, left), rim * uHaze);
            al = mix(al, mix(0.5, 1.0, left), rim * uHaze);
            gl_FragColor = vec4(col, al * uK);
          }`,
      });
      this.rotor = new THREE.Mesh(g, this.rotorMat); this.rotor.visible = false; this.rotor.renderOrder = 46; this.rotor.frustumCulled = false; this.group.add(this.rotor);
    }
    { // The last places the whirling neck stood, as the eye still holds them: three pale copies of neck and head,
      // each fainter. One shape serves all three: a neck one unit long with the skull at its end.
      const prof = [[0, 7.6], [0.12, 7], [0.26, 6.2], [0.4, 5.6], [0.55, 5.2], [0.7, 4.8], [0.85, 4.6], [1, 4.6], [1.05, 7.4], [1.13, 8.6], [1.23, 7.8], [1.33, 6], [1.41, 4.6], [1.46, 2.4], [1.48, 0.3]];
      const K = 8, pos = [], col = [], idx = [], brown = [0.34, 0.078, 0.016], cream = [0.89, 0.6, 0.27], muzzle = [0.1, 0.032, 0.014];
      for (let i = 0; i < prof.length; i++) for (let k = 0; k <= K; k++) {
        const a = (k / K) * TAU, [x, r] = prof[i];
        pos.push(x, Math.sin(a) * r, Math.cos(a) * r * 0.76);
        // chestnut patches parted by cream, cream along the underside; the skull paler, the muzzle dark
        const under = Math.sin(a) < -0.55, c = x > 1.36 ? muzzle : x > 1.02 ? (k % 4 === 1 ? brown : cream) : under || (i * 2 + k) % 3 === 0 ? cream : brown;
        col.push(c[0], c[1], c[2]);
      }
      for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < K; k++) { const p0 = i * (K + 1) + k, p1 = p0 + K + 1; idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
      this.ghostGeo = g; this.neckWas = []; this.gX = new THREE.Vector3(1, 0, 0); this.gV = new THREE.Vector3();
      this.neckGhosts = [0.62, 0.42, 0.24].map((o) => {
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide }));
        m.visible = false; m.renderOrder = 45; m.frustumCulled = false; m.userData.o = o; this.group.add(m); return m;
      });
    }
    { // the guard: a crescent of light held in front of the breast, which flares when a blow lands on it
      const N = 20, pos = [], col = [], idx = [];
      // a tall shallow arc: its inner edge fades to nothing, so it reads as a pane of force and not as a slash
      for (let i = 0; i <= N; i++) { const u = i / N, an = (u - 0.5) * 2.5, e = Math.pow(Math.sin(u * Math.PI), 0.6), r0 = 36, r1 = 52 + 3 * e; pos.push(Math.cos(an) * r0, Math.sin(an) * r0 * 1.25, 0, Math.cos(an) * r1, Math.sin(an) * r1 * 1.25, 0); col.push(0.06 * e, 0.06 * e, 0.06 * e, e, e, e); }
      for (let i = 0; i < N; i++) { const p0 = i * 2; idx.push(p0, p0 + 2, p0 + 1, p0 + 1, p0 + 2, p0 + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
      this.guardMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      this.guard = new THREE.Mesh(g, this.guardMat); this.guard.visible = false; this.guard.renderOrder = 47; this.guard.frustumCulled = false; this.group.add(this.guard);
    }
    // afterimages for the dash and the lunge: three pale copies of the whole figure, sharing its geometry
    this.nodes = []; this.group.traverse((n) => this.nodes.push(n));
    this.ghosts = [0, 1, 2].map((i) => {
      const g = this.group.clone(true), nodes = [], mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.8, 0.74), transparent: true, opacity: 0.13 - i * 0.035, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      g.traverse((n) => { nodes.push(n); if (n.isMesh) { if (n.material === this.mat) { n.material = mat; n.castShadow = false; n.receiveShadow = false; n.renderOrder = 12; } else n.visible = false; } });
      g.visible = false; stage.actors.add(g);
      return { g, nodes, mat };
    });
  }

  update(p, time) {
    const rig = p.rig, S = RIG_S, f = p.facing, d = this.skin;
    const px = p.x + (rig.wallShift || 0);
    // ---- facing: a real turn about the vertical, passing head-on to the camera
    const dt = this.lastT < 0 ? 1 : clamp(time - this.lastT, 0, 0.1); this.lastT = time;
    const target = f > 0 ? -LEAN : -Math.PI + LEAN;
    const step = dt * 26;
    this.theta = Math.abs(target - this.theta) <= step || dt >= 0.1 ? target : this.theta + Math.sign(target - this.theta) * step;
    const sz = Math.cos(this.theta) >= 0 ? 1 : -1; // which way local z faces the camera
    const sq = rig.squash || 0;
    this.group.position.set(px, -(p.y + (p.stepLift > 0 ? p.stepLift : 0)), 0); this.group.rotation.y = this.theta;
    this.group.scale.set(S * (1 + sq * 0.55), S * (1 - sq), S * (1 + sq * 0.55));
    const toL = (q) => ({ x: ((q.x - px) * f) / S, y: -(q.y - p.y) / S, z: 0 });

    // ---- body
    const B = rig.body;
    this.body.position.set(B.x, -B.y, 0); this.body.rotation.z = -B.rot;

    // ---- legs
    for (let i = 0; i < 4; i++) {
      const J = rig.joints[i], hind = i < 2, sd = (i % 2 ? 1 : -1);
      const hx = J.hx, hy = -J.hy, kx = J.kx, ky = -J.ky, fx = J.fx, fy = -J.fy;
      let ux = kx - hx, uy = ky - hy; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
      let vx = fx - kx, vy = fy - ky; const vl = Math.hypot(vx, vy) || 1; vx /= vl; vy /= vl;
      const ax = fx - vx * 6.5, ay = fy - vy * 6.5; // the top of the hoof
      const z0 = sd * (hind ? 6.6 : 6.2), z1 = sd * (hind ? 6.8 : 6.2), z2 = sd * (hind ? 7.2 : 6.6);
      const L1 = (t) => ({ x: hx + (kx - hx) * t, y: hy + (ky - hy) * t, z: z0 + (z1 - z0) * t }), L2 = (t) => ({ x: kx + (ax - kx) * t, y: ky + (ay - ky) * t, z: z1 + (z2 - z1) * t });
      // thigh, a knee that stands proud, a thin cannon bone, a fetlock, the hoof
      const pts = [{ x: hx - ux * 5, y: hy - uy * 5, z: z0 }, L1(0), L1(0.36), L1(0.72), L1(0.93), L2(0.06), L2(0.24), L2(0.62), L2(0.9), { x: ax, y: ay, z: z2 }, { x: ax + vx * 0.7, y: ay + vy * 0.7, z: z2 }, { x: fx, y: fy, z: z2 }, { x: fx + vx * 0.25, y: fy + vy * 0.25, z: z2 }];
      d.path(this.legs[i], pts,
        hind ? [5.8, 8.6, 7.4, 5.0, 4.9, 4.6, 3.5, 3.1, 3.5, 3.9, 4.7, 5.6, 0.4] : [5.0, 7.0, 6.2, 4.7, 4.8, 4.5, 3.4, 3.0, 3.4, 3.8, 4.6, 5.5, 0.4],
        hind ? [4.6, 6.0, 5.3, 4.2, 4.3, 4.1, 3.2, 2.9, 3.3, 3.6, 4.2, 4.9, 0.4] : [4.2, 5.4, 4.9, 4.1, 4.2, 4.0, 3.1, 2.8, 3.2, 3.5, 4.1, 4.8, 0.4]);
    }

    // ---- neck: the rig's thirteen points, doubled, with the depth of the swing put back
    const N = rig.neck, NR = this.NR, np = this.np;
    const zEnd = (rig.depth || 0) * 86 * ((rig.pose && rig.pose.r) || 1) * sz; // the full swing: anything less and the neck would look short when it points at the lens
    for (let j = 0; j <= NR; j++) {
      const s = Math.min(12, j / 2), i = Math.min(11, Math.floor(s)), fr = s - i, a = N[i], b = N[i + 1], t = j / 24, q = np[j];
      q.x = lerp(a.x, b.x, fr); q.y = -lerp(a.y, b.y, fr); q.nx = lerp(a.nx, b.nx, fr); q.ny = -lerp(a.ny, b.ny, fr); q.w = lerp(a.w, b.w, fr);
      q.z = zEnd * Math.pow(Math.min(1, t), 1.25);
    }
    { // a last ring pushed on past the tip, so the neck ends rounded inside the skull
      const a = np[23], b = np[24], q = np[25]; q.x = b.x + (b.x - a.x) * 1.2; q.y = b.y + (b.y - a.y) * 1.2; q.z = b.z + (b.z - a.z) * 1.2; q.nx = b.nx; q.ny = b.ny; q.w = b.w * 0.55;
    }
    for (let j = 0; j <= NR; j++) {
      const a = np[Math.max(0, j - 1)], b = np[Math.min(NR, j + 1)], q = np[j];
      let tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      q.tx = tx; q.ty = ty; q.tz = tz;
      const fl = j < 5 ? 1 + (5 - j) * 0.055 : 1; // the neck widens into the withers
      d.ring(this.neck, j, q.x, q.y, q.z, tx, ty, tz, q.nx, q.ny, 0, q.w * fl, q.w * 0.68 * (1 + (fl - 1) * 2.4), j === NR ? 0.8 : 0);
    }
    // mane: a stiff brush standing on the dorsal edge
    for (let m = 0; m < this.MR; m++) {
      const j = m + 2, q = np[j], t = j / 24, end = m === 0 || m === this.MR - 1;
      const hgt = end ? 0.6 : lerp(6.8, 4.2, t) * (m % 2 ? 0.7 : 1) * (t < 0.14 ? 0.55 : 1);
      const o = q.w * 0.9 + hgt / 2;
      d.ring(this.mane, m, q.x + q.nx * o, q.y + q.ny * o, q.z, q.tx, q.ty, q.tz, q.nx, q.ny, 0, hgt / 2 + 0.9, end ? 0.3 : 1.35, m === 0 ? -0.6 : m === this.MR - 1 ? 0.6 : 0);
    }
    // the sash around the root of the neck
    for (let r = 0; r < 7; r++) {
      const s = [-0.5, 0.5, 1.2, 2, 2.8, 3.5, 4.5][r], j = clamp(Math.round(s), 0, 24), q = np[j], fr = s - j;
      const fl = j < 5 ? 1 + (5 - j) * 0.055 : 1, grow = r === 0 || r === 6 ? 0.4 : 1.7;
      d.ring(this.band, r, q.x + q.tx * fr * 3.6, q.y + q.ty * fr * 3.6, q.z + q.tz * fr * 3.6, q.tx, q.ty, q.tz, q.nx, q.ny, 0, q.w * fl + grow, q.w * 0.68 * (1 + (fl - 1) * 2.4) + grow, r === 0 ? -0.7 : r === 6 ? 0.7 : 0);
    }

    // ---- tail and its tuft
    {
      const pts = rig.tail.p.map(toL), n = pts.length, e = pts[n - 1], e1 = pts[n - 2];
      let dx = e.x - e1.x, dy = e.y - e1.y; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      for (let i = 1; i < n; i++) { const k = (i / (n - 1)) * 3.2 * Math.sin(time * 7 + i * 0.95); pts[i].x += -dy * k; pts[i].y += dx * k; pts[i].z = Math.sin(time * 5 + i * 0.7) * 2.2 * (i / (n - 1)); } // a tail is never still
      for (const o of [1.5, 7, 13, 16.5]) pts.push({ x: e.x + dx * o, y: e.y + dy * o, z: pts[n - 1].z });
      d.path(this.tail, pts, [2.7, 2.5, 2.3, 2.1, 1.9, 1.7, 1.5, 2.9, 3.6, 2.3, 0.3], [2.4, 2.2, 2.0, 1.9, 1.7, 1.5, 1.3, 2.4, 2.9, 1.9, 0.3]);
    }
    // ---- ribbons: the sash tails behind the shoulder, the head-wrap tails behind the poll
    // While the neck whirls the head rides a circle. The chain that carries the wrap's tails only knows the flat
    // picture, and left alone they would stick straight out of the skull like a horn.
    const sw = Math.max(rig.spinK || 0, this.whipK || 0, rig.spinning ? 1 : 0);
    const tr = sw > 0.02 ? { k: Math.min(1, sw * 1.3) } : null;
    const ribbon = (h, chain, w0, w1, z, flutter, lift) => {
      const pts = chain.p.map(toL), n = pts.length, rn = [], rb = [];
      for (let i = 0; i < n; i++) { pts[i].z = z; rn.push(lerp(w0, w1, i / (n - 1)) * (flutter ? 0.8 + 0.2 * Math.sin(i * 1.3 + time * 7) : 1)); rb.push(0.6); }
      if (tr && lift !== undefined) for (let i = 0; i < n; i++) {
        // At that speed a thin tail is lost in its own blur, and the smear of the swing stands for it: the tails
        // thin away and tuck in along the neck's own line, where nothing of them can show.
        const u = 0.25 + i * 0.09, q = pts[i], a = np[24], b2 = np[22];
        q.x += (a.x + (b2.x - a.x) * u - q.x) * tr.k; q.y += (a.y + (b2.y - a.y) * u - q.y) * tr.k; q.z += (a.z + (b2.z - a.z) * u - q.z) * tr.k;
        rn[i] *= 1 - tr.k; rb[i] *= 1 - tr.k;
      }
      const e = pts[n - 1], e1 = pts[n - 2];
      const thin = tr && lift !== undefined ? 1 - tr.k : 1;
      pts.push({ x: e.x + (e.x - e1.x) * 0.5, y: e.y + (e.y - e1.y) * 0.5, z: e.z + (e.z - e1.z) * 0.5 }); rn.push(0.3 * thin); rb.push(0.2 * thin);
      d.path(h, pts, rn, rb);
    };
    ribbon(this.scarfB, rig.scarfB, 3.2, 1.5, -2.4 * sz, true);
    ribbon(this.scarfA, rig.scarfA, 3.5, 1.7, 4.2 * sz, true);
    const hz = np[24].z;
    ribbon(this.wrapB, rig.wrapB, 2.3, 1.0, hz - 6.2 * sz, false, -1.6);
    ribbon(this.wrapA, rig.wrapA, 2.7, 1.2, hz + 6.4 * sz, false, 1.6);
    d.touch();

    // ---- head: at the tip of the neck, turned a little to the camera, more as the neck swings out of the plane
    const H = rig.head;
    this.head.position.set(H.x, -H.y, hz);
    if (rig.spinning) { const q = np[23]; this.head.rotation.set(0, -Math.atan2(q.tz, q.tx), Math.atan2(q.ty, Math.hypot(q.tx, q.tz)) + ((rig.pose && rig.pose.hp) || 0) * Math.PI / 180, 'YZX'); }
    else this.head.rotation.set(0, -sz * (0.14 + 0.34 * (rig.depth || 0)), -H.ang, 'ZYX');
    {
      // the dish shows whole while she whirls; on a jump's whip only its comet shows, as the smear of the swing
      const hz2 = rig.spinK || 0; this.whipK = (this.whipK || 0) + ((rig.spinning && p.state !== 'heli' ? 1 : 0) - (this.whipK || 0)) * 0.45;
      const sk = Math.max(hz2, this.whipK * 0.85);
      this.rotor.visible = sk > 0.02;
      if (sk > 0.02) {
        const ru = this.rotorMat.uniforms, az = ((((rig.pose && rig.pose.az) || 0) * Math.PI / 180) % TAU + TAU) % TAU;
        // how fast the neck is turning, by the game's own clock (a picture drawn twice must not read as a neck
        // standing still): what it crosses in a sixtieth of a second is the wedge one picture's blur covers
        if (this.lastAz === undefined) { this.lastAz = az; this.lastAzT = time; this.turnRate = 22; }
        else if (time - this.lastAzT > 1e-4) { this.turnRate = (((az - this.lastAz) % TAU + TAU) % TAU) / (time - this.lastAzT); this.lastAz = az; this.lastAzT = time; }
        this.rotor.position.set(np[0].x, np[0].y, 0); this.rotor.scale.set(1, 1, sz); ru.uK.value = sk; ru.uHaze.value = hz2; ru.uSweep.value = clamp(this.turnRate / 60, 0.06, 1.1);
        ru.uFuel.value = clamp(p.stamina === undefined ? 1 : p.stamina / (p.maxStamina || 100), 0, 1); ru.uT.value = time; ru.uAz.value = az;
        const look = this.stage.lookName; if (look === 'stone') ru.uTint.value.set(0.5, 0.6, 0.82); else if (look === 'boss') ru.uTint.value.set(0.8, 0.62, 0.6); else ru.uTint.value.set(1, 0.95, 0.9);
      } else this.lastAz = undefined;
      // the pale copies stand where the neck stood one, two and three pictures ago
      const was = Math.max(hz2, this.whipK * 0.6);
      // (kept by the game's clock, a sixtieth of a second apart, however often the picture is drawn)
      if (!rig.spinning) this.neckWas.length = 0;
      else if (!this.neckWas.length || time - this.neckWas[0].t > 1e-4) { const b = np[0], t = np[24]; this.neckWas.unshift({ t: time, x: t.x - b.x, y: t.y - b.y, z: t.z - b.z }); if (this.neckWas.length > 14) this.neckWas.length = 14; }
      let from = 1;
      for (let i = 0; i < 3; i++) {
        const m = this.neckGhosts[i]; let w = null;
        for (let j = from; j < this.neckWas.length; j++) if (this.neckWas[j].t <= time - (i + 1) / 60 + 1e-4) { w = this.neckWas[j]; from = j + 1; break; }
        m.visible = !!w && was > 0.03;
        if (!m.visible) continue;
        const L = Math.hypot(w.x, w.y, w.z) || 1, tn = this.rotorMat.uniforms.uTint.value;
        m.position.set(np[0].x, np[0].y, np[0].z); m.quaternion.setFromUnitVectors(this.gX, this.gV.set(w.x / L, w.y / L, w.z / L)); m.scale.set(L, 1, 1);
        m.material.opacity = m.userData.o * was; m.material.color.setRGB(tn.x, tn.y, tn.z);
      }
      const gk = rig.guardK || 0, gf = rig.guardFlash || 0;
      this.guard.visible = gk > 0.02;
      if (gk > 0.02) { this.guard.position.set(B.x + 20, -B.y + 2, 0); this.guard.scale.setScalar(0.72 + 0.28 * gk + 0.1 * gf); const v = (0.5 + 0.12 * Math.sin(time * 7) + 1.1 * gf) * gk; this.guardMat.color.setRGB(0.3 * v, 0.95 * v, 1.1 * v); }
    }
    this.head.scale.setScalar(H.s);
    const lag = rig.earLag || 0;
    for (const e of this.ears) e.rotation.set(0, e.userData.sd * (0.62 + 0.5 * (rig.weak || 0)), Math.PI - 0.3 - lag * (e.userData.sd > 0 ? 1 : 0.6) + 0.55 * (rig.weak || 0), 'YZX'); // badly hurt, her ears hang
    const blink = rig.blink || 0;
    this.lids.visible = blink > 0.3;
    const gl = rig.glint || 0;
    this.glint.visible = gl > 0.01;
    if (gl > 0.01) { const r = 10 + (1 - gl) * 12; this.glint.position.set(-1, 21, sz * 9); this.glint.scale.setScalar(r); this.glint.rotation.z = time * 3; this.glintMat.color.setRGB(0.75 * gl * 3.2, 1.0 * gl * 3.2, 0.96 * gl * 3.2); }
    // The head is the hammer: when it is travelling fast it carries a light, so a blow reads against any machine.
    {
      const hw = p.rig.kinHead || null, wx = hw ? hw.x : px + H.x * S * f, wy = hw ? hw.y : p.y + H.y * S;
      const sp = this.hx === undefined || dt <= 0 || dt >= 0.1 ? 0 : Math.hypot(wx - this.hx, wy - this.hy) / dt; this.hx = wx; this.hy = wy;
      const want = p.state === 'attack' ? clamp((sp - 220) / 700, 0, 1) : 0; this.strikeK = (this.strikeK || 0) + (want - (this.strikeK || 0)) * 0.35;
      if (this.strikeGlow) setHalo(this.strikeGlow, wx, -wy, 16, this.strikeK > 0.03 ? 30 + 26 * this.strikeK : 0, 0.5 * this.strikeK, 1.0 * this.strikeK, 0.92 * this.strikeK);
    }
    // hurt flash; while invulnerable she flickers bright instead of going see-through
    const u = this.mat.userData.u;
    u.uFlash.value = Math.max((rig.flash || 0) * 0.85, rig.alpha < 1 ? 0.28 : 0);
    { // badly hurt, she flushes red with each beat of her heart: it shows at any size
      const low = p.maxHp && !p.dead ? clamp((0.34 - p.hp / p.maxHp) / 0.2, 0, 1) : 0, beat = heartbeat(time), flush = low * (0.08 + 0.3 * beat);
      if (flush > u.uFlash.value) { u.uFlash.value = flush; u.uFlashCol.value.setRGB(1.5, 0.2, 0.18); } else u.uFlashCol.value.setRGB(1.5, 1.4, 1.25);
    }
    // her health shows on her hide: the lower it is, the more she is scored and dusty
    { const want = p.maxHp ? Math.pow(clamp(1 - p.hp / p.maxHp, 0, 1), 1.5) : 0; this.wear = (this.wear || 0) + (want - (this.wear || 0)) * 0.12; u.uWear.value = this.wear; }
    const streak = p.state === 'dash' || (p.move && p.move.dashMove && p.moveT < p.move.dashMove.t + 0.04), dir = p.state === 'dash' ? p.dashDir : f;
    for (let i = 0; i < 3; i++) {
      const gh = this.ghosts[i]; gh.g.visible = !!streak; if (!streak) continue;
      for (let k = 0; k < this.nodes.length; k++) { const a = this.nodes[k], c = gh.nodes[k]; c.position.copy(a.position); c.quaternion.copy(a.quaternion); c.scale.copy(a.scale); }
      gh.g.position.x -= dir * (i + 1) * 30;
    }
  }
  dispose() { this.stage.actors.remove(this.group); this.stage.actors.remove(this.strikeGlow); this.strikeGlow.material.dispose(); this.rotor.geometry.dispose(); this.rotorMat.dispose(); this.ghostGeo.dispose(); for (const m of this.neckGhosts) m.material.dispose(); this.guard.geometry.dispose(); this.guardMat.dispose(); for (const gh of this.ghosts) { this.stage.actors.remove(gh.g); gh.mat.dispose(); } for (const m of this.meshes) m.geometry.dispose(); this.mat.dispose(); this.line.dispose(); this.glintMat.dispose(); }
}
