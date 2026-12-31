// Geometry helpers: everything in the 3D build is assembled in code from a few primitives.
// World space: x to the right, y up (the simulation's y is down, so y3d = -y), z towards the camera.
import * as THREE from '../lib/three.js';

const tmpC = new THREE.Color();
// A colour as linear components, cached: vertex colours are written by the thousand.
const colCache = new Map();
export function lin(c) {
  // a colour already converted (a triple of linear values) passes straight through, so mixes can be nested
  if (typeof c !== 'string') return c;
  let v = colCache.get(c);
  if (!v) { tmpC.set(c); v = [tmpC.r, tmpC.g, tmpC.b]; colCache.set(c, v); }
  return v;
}
export function mixLin(a, b, t) { const A = lin(a), B = lin(b); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]; }

// Accumulates triangles with position, normal, colour and uv; build() turns them into one BufferGeometry.
export class MB {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.idx = []; this.n = 0; }
  vert(x, y, z, nx, ny, nz, c, u = 0, v = 0) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.col.push(c[0], c[1], c[2]); this.uv.push(u, v);
    return this.n++;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  // a, b, c, d anticlockwise seen from the side the normal points to; ca..cd optional per-corner colours
  quad(a, b, c, d, n, col, uvs, cb, cc, cd) {
    const i0 = this.vert(a[0], a[1], a[2], n[0], n[1], n[2], col, uvs ? uvs[0] : 0, uvs ? uvs[1] : 0);
    const i1 = this.vert(b[0], b[1], b[2], n[0], n[1], n[2], cb || col, uvs ? uvs[2] : 1, uvs ? uvs[3] : 0);
    const i2 = this.vert(c[0], c[1], c[2], n[0], n[1], n[2], cc || col, uvs ? uvs[4] : 1, uvs ? uvs[5] : 1);
    const i3 = this.vert(d[0], d[1], d[2], n[0], n[1], n[2], cd || col, uvs ? uvs[6] : 0, uvs ? uvs[7] : 1);
    this.idx.push(i0, i1, i2, i0, i2, i3);
  }
  // an axis-aligned box; `faces` picks which sides exist (default all but none hidden), colours may differ per side
  box(x0, y0, z0, x1, y1, z1, col, o = {}) {
    const top = o.top || col, side = o.side || col, front = o.front || col, bottom = o.bottom || side, sk = o.skip || '';
    const s = o.uvScale || 0;
    const uv = (ax, ay, bx, by) => (s ? [ax * s, ay * s, bx * s, ay * s, bx * s, by * s, ax * s, by * s] : null);
    if (!sk.includes('f')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], front, uv(x0, y0, x1, y1));
    if (!sk.includes('b')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], o.back || side, uv(x1, y0, x0, y1));
    if (!sk.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], top, uv(x0, z1, x1, z0));
    if (!sk.includes('u')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], bottom, uv(x0, z0, x1, z1));
    if (!sk.includes('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], side, uv(z0, y0, z1, y1));
    if (!sk.includes('r')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], side, uv(z1, y0, z0, y1));
  }
  // A solid of revolution about a vertical axis through (cx, cz): `profile` is a list of [radius, y] from the
  // bottom up. Smooth around, faceted or smooth along the profile. Optional squash in z makes it an oval.
  lathe(cx, cz, profile, seg, col, o = {}) {
    const sz = o.squashZ === undefined ? 1 : o.squashZ, a0 = o.a0 || 0, a1 = o.a1 === undefined ? Math.PI * 2 : o.a1;
    const colAt = typeof col === 'function' ? col : () => col;
    const rows = [];
    for (let j = 0; j < profile.length; j++) {
      const [r, y] = profile[j];
      // slope of the profile gives the normal's tilt
      const p0 = profile[Math.max(0, j - 1)], p1 = profile[Math.min(profile.length - 1, j + 1)];
      let dr = p1[0] - p0[0], dy = p1[1] - p0[1]; const dl = Math.hypot(dr, dy) || 1; dr /= dl; dy /= dl;
      const row = [];
      for (let i = 0; i <= seg; i++) {
        const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = Math.sin(a);
        const rr = o.wobble ? r * o.wobble(j / (profile.length - 1), i / seg) : r; // flutes, dents: a trunk is not turned on a lathe
        row.push(this.vert(cx + c * rr, y, cz + s * rr * sz, c * dy, -dr, s * dy, colAt(j / (profile.length - 1), i / seg, y), i / seg, j / (profile.length - 1)));
      }
      rows.push(row);
    }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < seg; i++) {
      const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i + 1], d = rows[j + 1][i];
      this.idx.push(a, c, b, a, d, c);
    }
    if (o.capTop) { const [r, y] = profile[profile.length - 1]; const ci = this.vert(cx, y, cz, 0, 1, 0, colAt(1, 0, y)); const row = rows[rows.length - 1]; for (let i = 0; i < seg; i++) this.idx.push(ci, row[i + 1], row[i]); }
  }
  // A tube between two points with a radius at each end (a tapered cylinder), any direction.
  limb(ax, ay, az, bx, by, bz, ra, rb, seg, col, colB, cap) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len, ty = dy / len, tz = dz / len;
    // two axes perpendicular to the limb
    let ux = -ty, uy = tx, uz = 0; let ul = Math.hypot(ux, uy, uz);
    if (ul < 1e-4) { ux = 1; uy = 0; uz = 0; ul = 1; }
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
    const r0 = [], r1 = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
      r0.push(this.vert(ax + nx * ra, ay + ny * ra, az + nz * ra, nx, ny, nz, col, i / seg, 0));
      r1.push(this.vert(bx + nx * rb, by + ny * rb, bz + nz * rb, nx, ny, nz, colB || col, i / seg, 1));
    }
    for (let i = 0; i < seg; i++) this.idx.push(r0[i], r0[i + 1], r1[i + 1], r0[i], r1[i + 1], r1[i]);
    if (cap) { // a flat lid on the far end
      const c = this.vert(bx, by, bz, tx, ty, tz, colB || col), lid = [];
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, cc = Math.cos(a), s = Math.sin(a); lid.push(this.vert(bx + (ux * cc + vx * s) * rb, by + (uy * cc + vy * s) * rb, bz + (uz * cc + vz * s) * rb, tx, ty, tz, colB || col)); }
      for (let i = 0; i < seg; i++) this.idx.push(c, lid[i], lid[i + 1]);
    }
  }
  // A ball (or an egg, with separate radii).
  ball(cx, cy, cz, rx, ry, rz, seg, col) {
    const rows = [];
    const colAt = typeof col === 'function' ? col : () => col;
    for (let j = 0; j <= seg; j++) {
      const v = j / seg, ph = (v - 0.5) * Math.PI, cp = Math.cos(ph), sp = Math.sin(ph);
      const row = [];
      for (let i = 0; i <= seg * 2; i++) {
        const u = i / (seg * 2), th = u * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        const nx = cp * c, ny = sp, nz = cp * s;
        // normal of an ellipsoid: position scaled by the inverse squares
        let ex = nx / rx, ey = ny / ry, ez = nz / rz; const el = Math.hypot(ex, ey, ez) || 1; ex /= el; ey /= el; ez /= el;
        row.push(this.vert(cx + nx * rx, cy + ny * ry, cz + nz * rz, ex, ey, ez, colAt(u, v), u, v));
      }
      rows.push(row);
    }
    for (let j = 0; j < seg; j++) for (let i = 0; i < seg * 2; i++) {
      const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i + 1], d = rows[j + 1][i];
      this.idx.push(a, c, b, a, d, c);
    }
  }
  // one triangle, anticlockwise seen from the side its normal points to
  face(a, b, c, n, col, cb, cc) {
    const i0 = this.vert(a[0], a[1], a[2], n[0], n[1], n[2], col), i1 = this.vert(b[0], b[1], b[2], n[0], n[1], n[2], cb || col), i2 = this.vert(c[0], c[1], c[2], n[0], n[1], n[2], cc || col);
    this.idx.push(i0, i1, i2);
  }
  // a box whose top is drawn in: the battered walls of earth building. in* are the insets of the top on each side.
  taper(x0, y0, z0, x1, y1, z1, inX, inF, inB, col, colTop, o = {}) {
    const X0 = x0 + inX, X1 = x1 - inX, Z1 = z1 - inF, Z0 = z0 + inB, ct = colTop || col, sk = o.skip || '', side = o.side || col, sideT = o.sideTop || ct;
    const nrm = (ax, ay, az) => { const l = Math.hypot(ax, ay, az) || 1; return [ax / l, ay / l, az / l]; }, h = y1 - y0;
    if (!sk.includes('f')) this.quad([x0, y0, z1], [x1, y0, z1], [X1, y1, Z1], [X0, y1, Z1], nrm(0, inF, h), col, null, col, ct, ct);
    if (!sk.includes('b')) this.quad([x1, y0, z0], [x0, y0, z0], [X0, y1, Z0], [X1, y1, Z0], nrm(0, inB, -h), side, null, side, sideT, sideT);
    if (!sk.includes('l')) this.quad([x0, y0, z0], [x0, y0, z1], [X0, y1, Z1], [X0, y1, Z0], nrm(-h, inX, 0), side, null, side, sideT, sideT);
    if (!sk.includes('r')) this.quad([x1, y0, z1], [x1, y0, z0], [X1, y1, Z0], [X1, y1, Z1], nrm(h, inX, 0), side, null, side, sideT, sideT);
    if (!sk.includes('t')) this.quad([X0, y1, Z1], [X1, y1, Z1], [X1, y1, Z0], [X0, y1, Z0], [0, 1, 0], o.top || ct);
  }
  // a flat fan in a plane of constant z, facing +z: pts are [x, y] around the centre
  fanZ(cx, cy, z, pts, col, colC) {
    const c = this.vert(cx, cy, z, 0, 0, 1, colC || col), ids = pts.map((p) => this.vert(p[0], p[1], z, 0, 0, 1, col));
    for (let i = 0; i < ids.length - 1; i++) this.idx.push(c, ids[i], ids[i + 1]);
  }
  // a ring (torus) around an axis: 'y' lies flat, 'z' faces the camera, 'x' faces along the street
  torus(cx, cy, cz, R, r, axis, segR, segT, col) {
    const rows = [];
    for (let i = 0; i <= segR; i++) {
      const a = (i / segR) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), row = [];
      for (let j = 0; j <= segT; j++) {
        const b = (j / segT) * Math.PI * 2, cb = Math.cos(b), sb = Math.sin(b);
        // in the ring's own frame: u, v span the ring's plane, w is its axis
        const pu = (R + r * cb) * ca, pv = (R + r * cb) * sa, pw = r * sb, nu = cb * ca, nv = cb * sa, nw = sb;
        const P = axis === 'y' ? [pu, pw, pv] : axis === 'z' ? [pu, pv, pw] : [pw, pu, pv], Nn = axis === 'y' ? [nu, nw, nv] : axis === 'z' ? [nu, nv, nw] : [nw, nu, nv];
        row.push(this.vert(cx + P[0], cy + P[1], cz + P[2], Nn[0], Nn[1], Nn[2], col));
      }
      rows.push(row);
    }
    const flip = axis === 'y'; // keeps the faces turned outward whichever way the ring lies
    for (let i = 0; i < segR; i++) for (let j = 0; j < segT; j++) {
      const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1];
      if (flip) this.idx.push(a, c, b, a, d, c); else this.idx.push(a, b, c, a, c, d);
    }
  }
  // a closed hull lofted along x from stations [x, top, bottom, halfWidth]; e > 2 squares the section off.
  // col(i, ang, x) picks colours: ang runs from 0 on the top line to PI on the bottom line.
  hull(st, K, e, col) {
    const rows = [], TAU = Math.PI * 2, n = st.length;
    for (let i = 0; i < n; i++) {
      const [x, top, bot, hw] = st[i], cy = (top + bot) / 2, hy = Math.max(0.01, (top - bot) / 2), row = [];
      const end = n < 3 ? 0 : i === 0 ? -0.8 : i === n - 1 ? 0.8 : 0, kk = 1 - Math.abs(end);
      for (let k = 0; k <= K; k++) {
        const a = (k / K) * TAU, c = Math.cos(a), s = Math.sin(a);
        const py = Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * hy, pz = Math.sign(s) * Math.pow(Math.abs(s), 2 / e) * hw;
        let ny = c / hy, nz = s / Math.max(hw, 0.01); const nl = Math.hypot(ny, nz) || 1; ny /= nl; nz /= nl;
        row.push(this.vert(x, cy + py, pz, end, ny * kk, nz * kk, typeof col === 'function' ? col(i, a > Math.PI ? TAU - a : a, x) : col));
      }
      rows.push(row);
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < K; k++) { const a = rows[i][k], b = rows[i][k + 1], c = rows[i + 1][k + 1], d = rows[i + 1][k]; this.idx.push(a, b, d, b, c, d); }
  }
  // a flat polygon [x, y] given thickness between z0 and z1
  prism(pts, z0, z1, col, colSide) {
    let area = 0; const n = pts.length;
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    if (area < 0) pts = pts.slice().reverse();
    let cx = 0, cy = 0; for (const p of pts) { cx += p[0] / n; cy += p[1] / n; }
    const f0 = this.vert(cx, cy, z1, 0, 0, 1, col), fr = pts.map((p) => this.vert(p[0], p[1], z1, 0, 0, 1, col));
    for (let i = 0; i < n; i++) this.idx.push(f0, fr[i], fr[(i + 1) % n]);
    const b0 = this.vert(cx, cy, z0, 0, 0, -1, col), bk = pts.map((p) => this.vert(p[0], p[1], z0, 0, 0, -1, col));
    for (let i = 0; i < n; i++) this.idx.push(b0, bk[(i + 1) % n], bk[i]);
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; let nx = b[1] - a[1], ny = -(b[0] - a[0]); const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; this.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], [nx, ny, 0], colSide || col); }
  }
  // a tube through points [x, y, z] with a radius at each: horns, tusks, pipes
  pipe(pts, radii, seg, col) {
    const n = pts.length, rows = [];
    let px = 0, py = 0, pz = 1; // the last frame normal, carried along so the tube does not twist
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const d = px * tx + py * ty + pz * tz; let ux = px - tx * d, uy = py - ty * d, uz = pz - tz * d; let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-3) { ux = -ty; uy = tx; uz = 0; ul = Math.hypot(ux, uy, uz) || 1; }
      ux /= ul; uy /= ul; uz /= ul; px = ux; py = uy; pz = uz;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux, r = typeof radii === 'number' ? radii : radii[i], row = [];
      const c = typeof col === 'function' ? col(i / (n - 1)) : col, tilt = i === 0 ? -0.7 : i === n - 1 ? 0.7 : 0, kk = 1 - Math.abs(tilt);
      for (let k = 0; k <= seg; k++) { const an = (k / seg) * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an), nx = ux * cs + vx * sn, ny = uy * cs + vy * sn, nz = uz * cs + vz * sn; row.push(this.vert(pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx * kk + tx * tilt, ny * kk + ty * tilt, nz * kk + tz * tilt, c)); }
      rows.push(row);
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const a = rows[i][k], b = rows[i][k + 1], c = rows[i + 1][k + 1], d = rows[i + 1][k]; this.idx.push(a, b, d, b, c, d); }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  get empty() { return this.n === 0; }
}
