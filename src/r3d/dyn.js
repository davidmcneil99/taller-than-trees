// Meshes built from rings. A character here is a set of tubes: each tube is a row of rings, each ring an ellipse
// around a centre with its own frame. Rings can be written once (a skull, a barrel) or again every frame (a neck,
// a leg, a ribbon), which is how the 2D rig's joints become solid limbs without any skeleton in the engine.
import * as THREE from '../lib/three.js';
import { lin, MB } from './geo.js';

const TAU = Math.PI * 2;

export class Dyn {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.patch = []; this.idx = []; this.n = 0; this.geo = null; }
  // Reserve a tube of `rings` rings with K sides. o.col(i, k, ang) gives a vertex colour (array of 3, linear),
  // o.uv(i, k) the texture coordinate, o.patch(i, k, ang) how much of the coat texture shows (0: plain colour).
  // `ang` is the angle from the ring's normal direction, 0..PI. o.phase turns the seam away from the normal side.
  tube(rings, K, o = {}) {
    const base = this.n, phase = o.phase || 0, e = o.e || 2;
    const cs = new Float32Array(K + 1), sn = new Float32Array(K + 1), cn = new Float32Array(K + 1), snn = new Float32Array(K + 1);
    for (let k = 0; k <= K; k++) {
      const a = phase + (k / K) * TAU, c = Math.cos(a), s = Math.sin(a);
      // a superellipse squares the section off a little when e > 2
      cs[k] = Math.sign(c) * Math.pow(Math.abs(c), 2 / e); sn[k] = Math.sign(s) * Math.pow(Math.abs(s), 2 / e); cn[k] = c; snn[k] = s;
    }
    for (let i = 0; i < rings; i++) for (let k = 0; k <= K; k++) {
      let a = (phase + (k / K) * TAU) % TAU; if (a > Math.PI) a = TAU - a;
      const c = o.col ? o.col(i, k, a) : [1, 1, 1], uv = o.uv ? o.uv(i, k) : [0, 0];
      this.pos.push(0, 0, 0); this.nor.push(0, 1, 0); this.col.push(c[0], c[1], c[2]); this.uv.push(uv[0], uv[1]); this.patch.push(o.patch ? o.patch(i, k, a) : 0);
      this.n++;
    }
    for (let i = 0; i < rings - 1; i++) for (let k = 0; k < K; k++) {
      const a = base + i * (K + 1) + k, b = a + 1, d = a + (K + 1), c = d + 1;
      this.idx.push(a, b, d, b, c, d);
    }
    return { base, rings, K, cs, sn, cn, snn };
  }
  build(dynamic) {
    const g = this.geo = new THREE.BufferGeometry();
    this.P = new Float32Array(this.pos); this.N = new Float32Array(this.nor);
    const pa = new THREE.BufferAttribute(this.P, 3), na = new THREE.BufferAttribute(this.N, 3);
    if (dynamic) { pa.setUsage(THREE.DynamicDrawUsage); na.setUsage(THREE.DynamicDrawUsage); }
    g.setAttribute('position', pa); g.setAttribute('normal', na);
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aPatch', new THREE.Float32BufferAttribute(this.patch, 1));
    g.setIndex(this.idx);
    this.pos = this.nor = this.col = this.uv = this.patch = null;
    return g;
  }
  // Write ring i of tube h: centre c, direction of travel t (unit), normal n (unit, need not be exactly square to
  // t), radius rn along n and rb across. tilt leans the shading normals along t, for rounded ends (-1..1).
  ring(h, i, cx, cy, cz, tx, ty, tz, nx, ny, nz, rn, rb, tilt = 0) {
    // square n to t, then b = t x n
    const d = nx * tx + ny * ty + nz * tz; nx -= tx * d; ny -= ty * d; nz -= tz * d;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
    const P = this.P, N = this.N, K = h.K, irn = 1 / Math.max(rn, 1e-3), irb = 1 / Math.max(rb, 1e-3), kt = 1 - Math.abs(tilt);
    let o = (h.base + i * (K + 1)) * 3;
    for (let k = 0; k <= K; k++, o += 3) {
      const c = h.cs[k] * rn, s = h.sn[k] * rb;
      P[o] = cx + nx * c + bx * s; P[o + 1] = cy + ny * c + by * s; P[o + 2] = cz + nz * c + bz * s;
      const c2 = h.cn[k] * irn, s2 = h.snn[k] * irb;
      let mx = nx * c2 + bx * s2, my = ny * c2 + by * s2, mz = nz * c2 + bz * s2; const ml = Math.hypot(mx, my, mz) || 1;
      mx = (mx / ml) * kt + tx * tilt; my = (my / ml) * kt + ty * tilt; mz = (mz / ml) * kt + tz * tilt;
      const m2 = Math.hypot(mx, my, mz) || 1;
      N[o] = mx / m2; N[o + 1] = my / m2; N[o + 2] = mz / m2;
    }
  }
  // Write a whole tube along a path of points {x, y, z} with radii; the frame's normal is given per point or
  // defaults to the in-plane left normal of the path. Used for limbs, tails and ribbons.
  path(h, pts, rn, rb, nrm, capA = true, capB = true) {
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let tx = b.x - a.x, ty = b.y - a.y, tz = (b.z || 0) - (a.z || 0); const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      let nx, ny, nz;
      if (nrm) { nx = nrm[i].x; ny = nrm[i].y; nz = nrm[i].z || 0; } else { nx = -ty; ny = tx; nz = 0; if (Math.abs(nx) + Math.abs(ny) < 1e-4) { nx = 0; ny = 1; } }
      const p = pts[i], tilt = i === 0 && capA ? -0.85 : i === n - 1 && capB ? 0.85 : 0;
      this.ring(h, i, p.x, p.y, p.z || 0, tx, ty, tz, nx, ny, nz, typeof rn === 'number' ? rn : rn[i], typeof rb === 'number' ? rb : rb[i], tilt);
    }
  }
  touch() { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true; }
}

// A machine is rigid pieces on a few bones, plus struts for legs. Each piece is modelled once in its bone's own
// space; every frame the bones are posed (in the plane, with an optional turn about the vertical) and the pieces
// are carried along on the CPU into one mesh. That is one draw call for a whole machine, and no engine skeleton.
export class Parts {
  constructor() { this.dyn = new Dyn(); this.bones = []; this.parts = []; }
  bone() { const b = { x: 0, y: 0, z: 0, rz: 0, ry: 0, s: 1 }; this.bones.push(b); return b; }
  tube(rings, K, o) { return this.dyn.tube(rings, K, o); }
  build() { return this.dyn.build(true); }
  // fn draws the piece into an MB; glow > 0 makes it shine by its own light
  part(bone, fn, glow = 0) {
    const mb = new MB(); fn(mb);
    const d = this.dyn, base = d.n, n = mb.n;
    for (let i = 0; i < n; i++) { d.pos.push(0, 0, 0); d.nor.push(0, 1, 0); d.col.push(mb.col[i * 3], mb.col[i * 3 + 1], mb.col[i * 3 + 2]); d.uv.push(0, 0); d.patch.push(glow ? -glow : 0); }
    for (const i of mb.idx) d.idx.push(base + i);
    d.n += n;
    this.parts.push({ bone, base, n, P: new Float32Array(mb.pos), N: new Float32Array(mb.nor) });
  }
  // put a child bone on its parent: an offset in the parent's plane, a further turn
  attach(child, parent, lx, ly, lz = 0, rz = 0) {
    const c = Math.cos(parent.rz), s = Math.sin(parent.rz), k = parent.s;
    child.x = parent.x + (lx * c - ly * s) * k; child.y = parent.y + (lx * s + ly * c) * k; child.z = parent.z + lz * k; child.rz = parent.rz + rz; child.s = parent.s; child.ry = parent.ry;
  }
  // where a point of a bone's plane lands
  at(bone, lx, ly) { const c = Math.cos(bone.rz), s = Math.sin(bone.rz); return { x: bone.x + (lx * c - ly * s) * bone.s, y: bone.y + (lx * s + ly * c) * bone.s, z: bone.z }; }
  flush() {
    const P = this.dyn.P, N = this.dyn.N;
    for (const pt of this.parts) {
      const b = pt.bone, cz = Math.cos(b.rz), sz = Math.sin(b.rz), cy = Math.cos(b.ry), sy = Math.sin(b.ry), s = b.s;
      const m00 = cz * cy, m01 = -sz, m02 = cz * sy, m10 = sz * cy, m11 = cz, m12 = sz * sy, m20 = -sy, m22 = cy;
      const lp = pt.P, ln = pt.N; let o = pt.base * 3;
      for (let i = 0, e = pt.n * 3; i < e; i += 3, o += 3) {
        const x = lp[i], y = lp[i + 1], z = lp[i + 2], nx = ln[i], ny = ln[i + 1], nz = ln[i + 2];
        P[o] = b.x + (m00 * x + m01 * y + m02 * z) * s; P[o + 1] = b.y + (m10 * x + m11 * y + m12 * z) * s; P[o + 2] = b.z + (m20 * x + m22 * z) * s;
        N[o] = m00 * nx + m01 * ny + m02 * nz; N[o + 1] = m10 * nx + m11 * ny + m12 * nz; N[o + 2] = m20 * nx + m22 * nz;
      }
    }
    this.dyn.touch();
  }
}

// A static closed shape lofted along x from stations [x, top, bottom, halfWidth] (y up), ends rounded off.
export function loft(dyn, st, K, o) {
  const h = dyn.tube(st.length, K, o);
  return { h, write() { for (let i = 0; i < st.length; i++) { const s = st[i], tilt = i === 0 ? -0.9 : i === st.length - 1 ? 0.9 : i === 1 ? -0.35 : i === st.length - 2 ? 0.35 : 0; dyn.ring(h, i, s[0], (s[1] + s[2]) / 2, 0, 1, 0, 0, 0, 1, 0, Math.max(0.05, (s[1] - s[2]) / 2), Math.max(0.05, s[3]), tilt); } } };
}
export { lin };
