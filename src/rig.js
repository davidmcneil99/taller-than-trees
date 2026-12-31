// Procedural giraffe: a skeleton solved every step and drawn as layered vector shapes.
// Rig space: origin at the feet, +x forward (facing), +y down, in rig units (world units / RIG_S).
import { clamp, lerp, damp, DEG, TAU, RNG, frac, smooth, hex, mix, css, rgba } from './util.js';
import { GUARD, CH, samplePose } from './moves.js';

export const RIG_S = 0.84;
const L = 86;            // neck length
const BODY_Y = 77;       // height of the body centre above the ground
const HIP = { x: -21, y: 2 }, SHO = { x: 19, y: 3 };
const NECK_BASE = { x: 22, y: -13 };
const TAIL_BASE = { x: -32, y: -6 };
const LEGS = [ // hind far, hind near, front far, front near
  { hip: HIP, l1: 36, l2: 41, bend: 1, home: -26, far: true, front: false },
  { hip: HIP, l1: 36, l2: 41, bend: 1, home: -19, far: false, front: false },
  { hip: SHO, l1: 35, l2: 39.6, bend: -1, home: 23, far: true, front: true },
  { hip: SHO, l1: 35, l2: 39.6, bend: -1, home: 16, far: false, front: true },
];
const NSEG = 12;
const HEAD_S = 1.02;

// ---------------------------------------------------------------- coat patches (Voronoi cells)
function clipHalf(poly, mx, my, nx, ny) {
  const out = [];
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k], b = poly[(k + 1) % poly.length];
    const da = (a[0] - mx) * nx + (a[1] - my) * ny, db = (b[0] - mx) * nx + (b[1] - my) * ny;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
function voronoi(sites, x0, y0, x1, y1, gap) {
  const cells = [];
  for (let i = 0; i < sites.length; i++) {
    let poly = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const [sx, sy] = sites[i];
    for (let j = 0; j < sites.length && poly.length > 2; j++) {
      if (j === i) continue;
      const [ox, oy] = sites[j];
      const nx = ox - sx, ny = oy - sy, len = Math.hypot(nx, ny) || 1;
      // pull the dividing line toward this site by half the gap so neighbours leave a cream seam
      const mx = (sx + ox) / 2 - (nx / len) * gap * 0.5, my = (sy + oy) / 2 - (ny / len) * gap * 0.5;
      poly = clipHalf(poly, mx, my, nx, ny);
    }
    if (poly.length > 2) cells.push(poly);
  }
  return cells;
}
function jitterGrid(rng, x0, y0, x1, y1, nx, ny, jit = 0.34, brick = true) {
  const pts = [];
  const cw = (x1 - x0) / nx, chh = (y1 - y0) / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const off = brick && j % 2 ? 0.5 : 0;
    pts.push([x0 + (i + 0.5 + off + rng.range(-jit, jit)) * cw, y0 + (j + 0.5 + rng.range(-jit, jit)) * chh]);
  }
  return pts;
}
function blobPath(ctx, poly, map) {
  const n = poly.length;
  const P = map ? poly.map(map) : poly;
  let ax = (P[n - 1][0] + P[0][0]) / 2, ay = (P[n - 1][1] + P[0][1]) / 2;
  ctx.moveTo(ax, ay);
  for (let i = 0; i < n; i++) {
    const b = P[i], c = P[(i + 1) % n];
    // corner rounding: curve through edge midpoints with the vertex as control, pulled in a little
    const mx = (b[0] + c[0]) / 2, my = (b[1] + c[1]) / 2;
    ctx.quadraticCurveTo(b[0], b[1], mx, my);
  }
  ctx.closePath();
}

const prng = new RNG(4242);
const BODY_PATCH = voronoi(jitterGrid(prng, -40, -28, 40, 20, 6, 4), -40, -28, 40, 20, 3.0).map((p) => ({ p, v: prng.range(-1, 1) }));
const NECK_PATCH = voronoi(jitterGrid(prng, -6, -15, L + 6, 15, 8, 2, 0.3), -6, -15, L + 6, 15, 3.0).map((p) => ({ p, v: prng.range(-1, 1) }));
const THIGH_PATCH = [0, 1, 2, 3].map(() => voronoi(jitterGrid(prng, -3, -8, 34, 8, 4, 2, 0.3), -3, -8, 34, 8, 2.0).map((p) => ({ p, v: prng.range(-1, 1) })));

// ---------------------------------------------------------------- helpers
function ik2(hx, hy, fx, fy, l1, l2, bend) {
  let dx = fx - hx, dy = fy - hy;
  let d = Math.hypot(dx, dy);
  const max = l1 + l2 - 0.05, min = Math.abs(l1 - l2) + 0.5;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  if (d < min) { const k = min / (d || 1); dx *= k; dy *= k; d = min; }
  const a = Math.atan2(dy, dx);
  const A = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const ka = a + bend * A;
  return { kx: hx + Math.cos(ka) * l1, ky: hy + Math.sin(ka) * l1, fx: hx + dx, fy: hy + dy };
}

class Chain {
  constructor(n, seg) { this.n = n; this.seg = seg; this.p = []; for (let i = 0; i < n; i++) this.p.push({ x: 0, y: 0, px: 0, py: 0 }); this.ready = false; }
  reset(ax, ay, dx = 0, dy = 1) { for (let i = 0; i < this.n; i++) { const q = this.p[i]; q.x = q.px = ax + dx * this.seg * i; q.y = q.py = ay + dy * this.seg * i; } this.ready = true; }
  update(ax, ay, dt, o) {
    const p = this.p;
    if (!this.ready || Math.hypot(p[0].x - ax, p[0].y - ay) > this.seg * this.n * 1.5) this.reset(ax, ay, o.dirX || 0, o.dirY === undefined ? 1 : o.dirY);
    p[0].x = ax; p[0].y = ay;
    const drag = Math.pow(o.drag || 0.02, dt), g = (o.grav === undefined ? 900 : o.grav) * dt * dt;
    for (let i = 1; i < this.n; i++) {
      const q = p[i];
      const vx = (q.x - q.px) * drag, vy = (q.y - q.py) * drag;
      q.px = q.x; q.py = q.y;
      q.x += vx + (o.windX || 0) * dt * dt; q.y += vy + g + (o.windY || 0) * dt * dt;
      if (o.stiff) { // bias toward a rest direction, strongest at the root
        const k = o.stiff * (1 - i / this.n) * dt;
        q.x += (p[i - 1].x + o.dirX * this.seg - q.x) * k; q.y += (p[i - 1].y + o.dirY * this.seg - q.y) * k;
      }
      if (o.floor !== undefined && q.y > o.floor) q.y = o.floor;
    }
    for (let it = 0; it < 3; it++) for (let i = 1; i < this.n; i++) {
      const a = p[i - 1], b = p[i];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.001;
      const k = (d - this.seg) / d;
      if (i === 1) { b.x -= dx * k; b.y -= dy * k; } else { a.x += dx * k * 0.5; a.y += dy * k * 0.5; b.x -= dx * k * 0.5; b.y -= dy * k * 0.5; }
    }
  }
}

function smoothPath(ctx, pts, move = true) {
  if (move) ctx.moveTo(pts[0][0], pts[0][1]); else ctx.lineTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const l = pts[pts.length - 1];
  ctx.lineTo(l[0], l[1]);
}

export function makePalette(ambient = null, amt = 0) {
  const t = (c) => css(ambient ? mix(c, ambient, amt) : hex(c));
  const base = {
    cream: '#f1dcae', creamHi: '#fbeecb', creamLo: '#d9b98a', patch: '#b25f28', patchHi: '#c8742f', patchLo: '#96481c',
    line: '#2c150d', mane: '#7c3a16', hoof: '#2b211c', tuft: '#24160f', muzzle: '#6b4430', earIn: '#f6e3cf',
    eye: '#170d0a', leg: '#ecd9b0', legLo: '#f4e7c6', far: '#8f6a4a',
    wrap: '#2fe6d6', wrapLo: '#0f8f98', wrapHi: '#b9fff6', sash: '#1f6f86', sashLo: '#123f58', sashHi: '#e9b35a',
  };
  const out = {};
  for (const k in base) out[k] = k.startsWith('wrap') || k.startsWith('sash') ? base[k] : t(base[k]);
  out.raw = base; out.ambient = ambient; out.amt = amt;
  return out;
}

// ---------------------------------------------------------------- the rig
export class GiraffeRig {
  constructor() {
    this.time = 0;
    this.pose = { ...GUARD };
    this.tgt = { ...GUARD };
    this.neck = []; for (let i = 0; i <= NSEG; i++) this.neck.push({ x: 0, y: 0, nx: 0, ny: 0, w: 0 });
    this.head = { x: 0, y: 0, ang: 0, s: 1, lag: 0 };
    this.depth = 0;
    this.body = { x: 0, y: -BODY_Y, rot: 0 };
    this.feet = LEGS.map((l) => ({ x: l.home, y: 0, wx: 0, planted: false, stepping: false, st: 0, sx: 0, tx: 0, lift: 0 }));
    this.joints = LEGS.map(() => ({ hx: 0, hy: 0, kx: 0, ky: 0, fx: 0, fy: 0 }));
    this.phase = 0;
    this.squash = 0; this.squashV = 0;
    this.tail = new Chain(7, 6.5);
    this.scarfA = new Chain(5, 4.8); this.scarfB = new Chain(4, 4.6);
    this.wrapA = new Chain(6, 4.5); this.wrapB = new Chain(5, 4.2); // the tails of the head wrap, knotted at the nape
    this.blink = 0; this.blinkT = 2; this.earLag = 0; this.prevHeadAng = 0;
    this.flash = 0; this.glint = 0; this.alpha = 1;
    this.pal = makePalette();
    this.kinHead = { x: 0, y: 0 }; this.kinCrown = { x: 0, y: 0 }; this.kinMuzzle = { x: 0, y: 0 }; this.kinMid = { x: 0, y: 0 };
    this.trailIn = { x: 0, y: 0 }; this.kinTrail = { x: 0, y: 0 };
    this.lastX = null; this.turn = 0; this.lastFacing = 1;
    this.mode = 'plant';
  }

  normalizeAz() { const p = this.pose; p.az = ((p.az + 180) % 360 + 360) % 360 - 180; if (Math.cos(p.az * DEG) < -0.2) { p.a = 180 - p.a; p.az = 0; } }

  // local rig point -> world
  wx(p, lx) { return p.x + p.facing * lx * RIG_S; }
  wy(p, ly) { return p.y + ly * RIG_S - (p.stepLift || 0) * 0; }

  // The figure is longer than the box that collides with walls. Pressed against one, the whole hero is drawn
  // clear of it (back from a wall ahead, forward from a wall behind) so no part is buried in masonry. Purely
  // visual: the collision box does not move.
  view(p) { if (!this.wallShift) return p; const q = Object.create(p); q.x = p.x + this.wallShift; return q; }

  update(dt, p) {
    this.time += dt;
    {
      const ka = clamp((46 - (p.wallAhead === undefined ? 999 : p.wallAhead)) / 30, 0, 1), kb = clamp((50 - (p.wallBehind === undefined ? 999 : p.wallBehind)) / 34, 0, 1);
      const want = (p.state === 'dash' || p.state === 'mantle' || p.state === 'dead') ? 0 : p.facing * (kb - ka) * 27;
      this.wallShift = damp(this.wallShift || 0, want, 12, dt);
      if (Math.abs(this.wallShift) < 0.05) this.wallShift = 0;
      p = this.view(p);
    }
    const pose = this.pose, tgt = this.tgt;
    const speed = Math.abs(p.vx);
    const grounded = p.grounded;
    // ---- locomotion phase
    const stride = lerp(84, 156, clamp(speed / 330, 0, 1));
    if (grounded && speed > 30) this.phase = frac(this.phase + (speed * dt) / (stride * RIG_S));
    const ph = this.phase * TAU;

    // ---- pose targets
    let mode = 'plant';
    if (p.move) {
      this.sinceMove = 0;
      samplePose(p.move, p.moveT, p.moveStart, pose);
      const aim = (p.aim || 0) * (pose.w || 0);
      if (aim < 0) { // `sink` is how far a move drops its stance to meet a low target rather than tilting down at it
        const sink = p.move.sink === undefined ? 1 : p.move.sink, low = Math.min(1, -aim / 28) * sink;
        pose.a += aim * lerp(1, 0.42, sink); pose.crouch = Math.min(1.1, pose.crouch + low * 0.85); pose.bx += low * 3;
      } else pose.a += aim;
      mode = grounded ? 'plant' : 'air';
    } else {
      const t = this.time;
      let rate = 22;
      Object.assign(tgt, GUARD);
      const st = p.state, whipDur = p.whipN >= 2 ? 0.42 : 0.34;
      this.sinceMove = (this.sinceMove || 0) + dt;
      if (st === 'dash') { tgt.a = 9; tgt.r = 1.03; tgt.hp = -84; tgt.pitch = 5; tgt.crouch = 0.75; tgt.bx = 8; rate = 45; mode = 'dash'; }
      else if (st === 'hurt') { tgt.a = 104; tgt.r = 0.86; tgt.hp = -46; tgt.pitch = -9; tgt.bx = -6; rate = 40; mode = grounded ? 'plant' : 'air'; }
      else if (st === 'charge') { const k = clamp(p.chargeT / 0.4, 0, 1); tgt.a = lerp(60, 74, k); tgt.r = lerp(0.9, 0.6, k); tgt.hp = lerp(-70, -52, k); tgt.bx = -10 * k; tgt.crouch = 0.5 * k; tgt.pitch = -4 * k; rate = 30; }
      else if (st === 'heal') { tgt.a = 78; tgt.r = 0.9; tgt.hp = -30; tgt.pitch = -5; rate = 16; }
      else if (st === 'mantle') { tgt.a = 36; tgt.r = 1.0; tgt.hp = -60; tgt.pitch = -24; tgt.crouch = 0.3; rate = 40; mode = 'air'; }
      else if (st === 'dead') { tgt.a = -20; tgt.r = 0.9; tgt.hp = -30; tgt.pitch = 4; tgt.crouch = 1.4; rate = 6; }
      // the guard: weight back and low, the neck drawn up like a staff held across the body, the brow turned to the blow
      else if (st === 'block') { tgt.a = 84; tgt.r = 0.78; tgt.hp = -116; tgt.bx = -8; tgt.crouch = 0.45; tgt.pitch = 5; rate = 36; }
      // the whirling neck: laid almost flat and thrown round and round, the head in line with it like the tip of a blade
      else if (st === 'heli') { mode = 'air'; tgt.a = 13; tgt.r = 1.03; tgt.hp = -6; tgt.pitch = clamp(p.vx * p.facing * 0.03, -8, 12); tgt.by = 0; rate = 30; }
      else if (!grounded) {
        mode = 'air';
        const up = clamp(-p.vy / 600, -1, 1);
        tgt.a = 60 - up * 14; tgt.r = 0.97; tgt.hp = -70 - up * 6; tgt.pitch = -up * 12; tgt.by = 0; rate = 20;
        if (p.whipT < whipDur) { const wv = Math.sin(Math.PI * clamp(p.whipT / whipDur, 0, 1)); tgt.a = lerp(tgt.a, 18, wv); tgt.r = lerp(tgt.r, 1.02, wv); tgt.hp = lerp(tgt.hp, -14, wv); rate = 34; }
      } else if (speed > 40) {
        mode = 'gait';
        const k = clamp(speed / 330, 0, 1);
        // the neck pumps forward and back once a stride, the head counter-rotates, the trunk rocks
        tgt.a = lerp(54, 40, k) + Math.sin(ph + 0.6) * 15 * k;
        tgt.r = 0.98 + Math.sin(ph + 0.6) * 0.04 * k; tgt.hp = lerp(-70, -56, k) - Math.sin(ph + 0.6) * 13 * k;
        tgt.pitch = (2.5 + Math.sin(ph + 1.9) * 5.2) * k;
        tgt.by = (-2 + Math.cos(ph + 0.4) * 5.2) * k;
        tgt.bx = 3 * k + Math.sin(ph + 0.2) * 2.5 * k; rate = 60;
      } else {
        // guard: neck carried low and forward, weight back, breathing and a slow sway of the point
        const base = p.stance || GUARD;
        if (p.stance) Object.assign(tgt, p.stance);
        tgt.a = base.a + Math.sin(t * 1.3) * 3.4; tgt.hp = base.hp + Math.sin(t * 1.3 + 0.8) * 3.6; tgt.r = base.r + Math.sin(t * 0.8) * 0.02;
        tgt.by = Math.sin(t * 2.2) * 2.1; tgt.pitch = base.pitch + Math.sin(t * 1.1) * 1.0; tgt.bx = base.bx + Math.sin(t * 0.9) * 1.6;
        { const weak = p.maxHp ? clamp((0.36 - p.hp / p.maxHp) / 0.24, 0, 1) : 0; this.weak = weak; if (weak > 0) { tgt.a -= 16 * weak; tgt.hp -= 9 * weak; tgt.by += Math.sin(t * 5.4) * 2.4 * weak; tgt.pitch += 3.5 * weak; tgt.bx -= 2 * weak; } }
        if (p.downHeld) { tgt.crouch = 0.8; tgt.a = 34; tgt.hp = -64; tgt.pitch = 4; }
        // duck under low ceilings
        if (p.headroom !== undefined && p.headroom < 150) { const k = clamp((150 - p.headroom) / 60, 0, 1); tgt.a = lerp(tgt.a, 18, k); tgt.hp = lerp(tgt.hp, -40, k); }
      }
      if (mode === 'gait' && p.headroom !== undefined && p.headroom < 150) { const k = clamp((150 - p.headroom) / 60, 0, 1); tgt.a = lerp(tgt.a, 14, k); }
      // close to a wall the neck comes up and back and the nose lifts, so the head never vanishes into it
      if (p.wallAhead !== undefined && p.wallAhead < 78 && !(p.headroom < 150) && st !== 'dash' && st !== 'dead') {
        const k = clamp((78 - p.wallAhead) / 52, 0, 1);
        tgt.a = lerp(tgt.a, 102, k); tgt.hp = lerp(tgt.hp, -24, k); tgt.r = lerp(tgt.r, 0.86, k); tgt.bx = lerp(tgt.bx, -6, k);
      }
      // coming out of a strike the neck does not leap for the guard: it gathers way over a fifth of a second, so a
      // weapon left trailing behind is carried back, not snapped back (a dash or a blow still takes it at once)
      if (st !== 'dash' && st !== 'hurt' && st !== 'dead') rate *= lerp(0.2, 1, smooth(clamp(this.sinceMove / 0.2, 0, 1)));
      const f = 1 - Math.exp(-rate * dt);
      for (const c of CH) pose[c] += (tgt[c] - pose[c]) * f;
      // The turn of the neck about the vertical is set outright while it whips or whirls: one turn throws the second
      // jump, two faster ones the third, and held flat out it becomes the rotor.
      // the whirl takes the neck over from wherever the last whip left it, so the turn never jumps
      if (st === 'heli') { if (!this.wasHeli) this.spinAz = pose.az || 0; this.spinAz += dt * lerp(1300, 2300, clamp(p.heliT / 0.3, 0, 1)); pose.az = this.spinAz; this.spinning = true; }
      else if (!grounded && st !== 'hurt' && st !== 'dash' && st !== 'dead' && p.whipT < whipDur) { const u = p.whipT / whipDur; pose.az = 360 * (p.whipN >= 2 ? 2 : 1) * (u * u * (3 - 2 * u)); this.spinning = true; }
      else if (this.spinning) { this.spinning = false; this.spinAz = 0; pose.az = ((pose.az + 180) % 360 + 360) % 360 - 180; }
    }
    this.wasHeli = p.state === 'heli';
    this.spinK = damp(this.spinK || 0, p.state === 'heli' ? 1 : 0, p.state === 'heli' ? 12 : 9, dt);
    this.guardK = damp(this.guardK || 0, p.state === 'block' ? 1 : 0, 18, dt);
    this.guardFlash = Math.max(0, (this.guardFlash || 0) - dt * 4.5);
    this.mode = mode;

    // ---- squash and stretch spring
    this.squashV += (-this.squash * 420 - this.squashV * 26) * dt;
    this.squash += this.squashV * dt;

    // ---- body transform
    const crouchDrop = pose.crouch * 21;
    const B = this.body;
    B.x = pose.bx; B.y = -BODY_Y + pose.by + crouchDrop; B.rot = pose.pitch * DEG;
    if (mode === 'air') B.y -= 2;
    const cr = Math.cos(B.rot), sr = Math.sin(B.rot);
    const bp = (lx, ly) => [B.x + lx * cr - ly * sr, B.y + lx * sr + ly * cr];

    // ---- feet
    const turned = p.facing !== this.lastFacing;
    this.lastFacing = p.facing;
    for (let i = 0; i < 4; i++) {
      const leg = LEGS[i], f = this.feet[i], J = this.joints[i];
      const [hx, hy] = bp(leg.hip.x, leg.hip.y);
      let fx, fy;
      if (mode === 'gait') {
        const k = clamp(speed / 330, 0.25, 1);
        const duty = 0.36, off = [0.0, 0.11, 0.44, 0.56][i];
        const u = frac(this.phase + off);
        const amp = lerp(13, 31, k);
        const centre = leg.home + (leg.front ? 6 : 2) * k;
        if (u < duty) { fx = centre + amp * (1 - (2 * u) / duty); fy = 0; }
        else { const s = (u - duty) / (1 - duty); const e = smooth(s); fx = centre - amp + 2 * amp * e; fy = -Math.sin(Math.PI * s) * lerp(9, 24, k) * (leg.front ? 1 : 0.8); }
        f.wx = p.x + p.facing * fx * RIG_S; f.planted = true; f.stepping = false; f.lift = 0;
      } else if (mode === 'plant') {
        const splay = leg.front ? (leg.far ? 15 : -5) : (leg.far ? -9 : 4);
        const homeL = leg.home + pose.bx * (leg.front ? 0.8 : 0.2) + splay * Math.min(1, pose.crouch * 1.4);
        const homeW = p.x + p.facing * homeL * RIG_S;
        if (!f.planted || turned) { f.wx = homeW; f.planted = true; f.stepping = false; f.lift = 0; }
        if (f.stepping) {
          f.st += dt / 0.1;
          const u = Math.min(1, f.st);
          f.wx = lerp(f.sx, f.tx, smooth(u)); f.lift = Math.sin(u * Math.PI) * 7;
          if (u >= 1) { f.stepping = false; f.lift = 0; }
        } else {
          const err = homeW - f.wx;
          const partner = this.feet[i ^ 1];
          if (Math.abs(err) > 11 * RIG_S && !partner.stepping) { f.stepping = true; f.st = 0; f.sx = f.wx; f.tx = homeW + Math.sign(err) * 3; }
        }
        fx = ((f.wx - p.x) * p.facing) / RIG_S; fy = -f.lift;
        if (leg.front && pose.pitch < -7) { fy -= (-pose.pitch - 7) * 1.7; fx -= (-pose.pitch - 7) * 0.5; } // forelegs leave the ground as it rears
      } else if (mode === 'dash') {
        const tx = leg.front ? leg.home + 26 : leg.home - 24, ty = leg.front ? -14 : -10;
        f.x = damp(f.x, tx, 40, dt); f.y = damp(f.y, ty, 40, dt); fx = f.x; fy = f.y; f.planted = false;
      } else { // air
        const up = clamp(-p.vy / 500, -1, 1);
        let tx, ty;
        if (leg.front) { tx = leg.home + lerp(8, 14, (up + 1) / 2); ty = lerp(-8, -38, (up + 1) / 2); }
        else { tx = leg.home + lerp(8, -18, (up + 1) / 2); ty = lerp(-28, -8, (up + 1) / 2); }
        if (leg.far) { tx += leg.front ? 5 : -4; ty += 3; }
        f.x = damp(f.x, tx, 22, dt); f.y = damp(f.y, ty, 22, dt); fx = f.x; fy = f.y; f.planted = false;
      }
      if (mode === 'gait' || mode === 'plant') { f.x = fx; f.y = fy; }
      const s = ik2(hx, hy, fx, fy, leg.l1, leg.l2, leg.bend);
      J.hx = hx; J.hy = hy; J.kx = s.kx; J.ky = s.ky; J.fx = s.fx; J.fy = s.fy;
    }

    // ---- neck
    const [nbx, nby] = bp(NECK_BASE.x, NECK_BASE.y);
    this.onGround = !!p.grounded;
    this.solveNeck(nbx, nby, pose);

    // ---- secondary motion in world space
    const W = (lx, ly) => [p.x + p.facing * lx * RIG_S, p.y + ly * RIG_S];
    const wind = Math.sin(this.time * 2.3) * 60 + Math.sin(this.time * 5.1) * 30 - p.vx * 0.5;
    const [tx, ty] = W(...bp(TAIL_BASE.x, TAIL_BASE.y));
    const run = clamp(speed / 330, 0, 1);
    const swish = Math.sin(this.time * 2.6) * Math.sin(this.time * 0.7) * (1 - run);
    this.tail.update(tx, ty, dt, { grav: 760, drag: 0.012, stiff: 7 + run * 13, dirX: -p.facing * (lerp(0.3, 0.95, run) + swish * 0.5), dirY: lerp(0.95, -0.3, run), windX: wind * 0.6 + Math.sin(this.time * 9.1) * 60 * run, windY: Math.sin(this.time * 12.3) * 90 * run, floor: p.y - 2 });
    const n2 = this.neck[2], n1 = this.neck[1];
    const [sx, sy] = W(n2.x + n2.nx * n2.w * 0.9, n2.y + n2.ny * n2.w * 0.9);
    this.scarfA.update(sx, sy, dt, { grav: 520, drag: 0.012, windX: wind * 3 - p.facing * 160, windY: Math.sin(this.time * 3.7) * 120, floor: p.y - 1 });
    const [sx2, sy2] = W(n1.x + n1.nx * n1.w * 0.8, n1.y + n1.ny * n1.w * 0.8);
    this.scarfB.update(sx2, sy2, dt, { grav: 560, drag: 0.012, windX: wind * 2.6 - p.facing * 130, windY: Math.sin(this.time * 4.3 + 1) * 110, floor: p.y - 1 });
    const hl = (lx, ly) => { const h = this.head, c = Math.cos(h.ang), s = Math.sin(h.ang); return [h.x + (lx * c - ly * s) * h.s, h.y + (lx * s + ly * c) * h.s]; };
    const [ox, oy] = W(...hl(-8, -2.6));
    this.wrapA.update(ox, oy, dt, { grav: 430, drag: 0.004, windX: wind * 2.4 - p.facing * (110 + Math.sin(this.time * 7.3) * 90), windY: Math.sin(this.time * 6.1) * 150 });
    const [ox2, oy2] = W(...hl(-7.6, 0.6));
    this.wrapB.update(ox2, oy2, dt, { grav: 430, drag: 0.004, windX: wind * 2.2 - p.facing * (100 + Math.sin(this.time * 8.1 + 1) * 90), windY: Math.sin(this.time * 5.3 + 2) * 150 });

    // ---- face
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blink = 1; this.blinkT = 1.6 + Math.random() * 3.2; }
    this.blink = Math.max(0, this.blink - dt * 9);
    const dAng = this.head.ang - this.prevHeadAng; this.prevHeadAng = this.head.ang;
    this.earLag = damp(this.earLag, clamp(dAng / Math.max(dt, 0.001) * 0.03, -0.9, 0.9), 14, dt);
    this.flash = Math.max(0, this.flash - dt * 6);
    this.glint = Math.max(0, this.glint - dt * 3.2);

    // ---- kinematic strike points in world space
    const cw = W(...hl(3, -10)), mw = W(...hl(36, 3)), hw = W(...hl(12, 0));
    this.kinCrown.x = cw[0]; this.kinCrown.y = cw[1];
    this.kinMuzzle.x = mw[0]; this.kinMuzzle.y = mw[1];
    this.kinHead.x = hw[0]; this.kinHead.y = hw[1];
    const nm = this.neck[7]; const mwp = W(nm.x, nm.y);
    this.kinMid.x = mwp[0]; this.kinMid.y = mwp[1];
    const nb = W(nbx, nby); this.neckBaseW = nb;
    const ti = W(this.trailIn.x, this.trailIn.y); this.kinTrail.x = ti[0]; this.kinTrail.y = ti[1];
  }

  solveNeck(bx, by, pose) {
    const a = pose.a * DEG, az = pose.az * DEG;
    const ca = Math.cos(a), sa = Math.sin(a), caz = Math.cos(az), saz = Math.sin(az);
    const dx = ca * caz, dyUp = sa, dz = ca * saz;
    this.depth = dz;
    const reach = pose.r * L;
    // projected end point: nearer the viewer reads slightly lower and larger
    const PERSP = 0.24;
    const ex = bx + dx * reach, ey = by - dyUp * reach + dz * PERSP * reach;
    // inner edge of the weapon trail: radial for in-plane swings, a flattened crescent for horizontal sweeps
    const sw = Math.min(1, Math.abs(Math.sin(az)) * 3 + (Math.abs(az) > 0.35 ? 1 : 0));
    const kr = lerp(0.6, 0.92, sw), kz = lerp(0.6, 0.22, sw);
    this.trailIn.x = bx + dx * reach * kr; this.trailIn.y = by - dyUp * reach * kr + dz * PERSP * reach * kz;
    const cx = ex - bx, cy = ey - by, c = Math.hypot(cx, cy) || 0.001;
    const Lp = L * Math.max(0.3, Math.hypot(dx, dyUp - dz * PERSP)) * Math.max(1, pose.r);
    // The neck is a pole on a flexible root: only the basal third bends, the rest stays straight.
    const N = this.neck;
    const l1 = Lp * 0.36, l2 = Lp * 0.64;
    let jx, jy;
    if (c < Lp - 0.5) {
      const cc = Math.max(c, l2 - l1 + 1), a0 = Math.atan2(cy, cx);
      const A = Math.acos(clamp((l1 * l1 + cc * cc - l2 * l2) / (2 * l1 * cc), -1, 1));
      jx = bx + Math.cos(a0 - A) * l1; jy = by + Math.sin(a0 - A) * l1; // the joint sits on the dorsal side
    } else { jx = bx + cx * 0.36; jy = by + cy * 0.36; }
    // straight from the base, a rounded elbow at the joint, straight to the head
    const ax = lerp(bx, jx, 0.4), ay = lerp(by, jy, 0.4), qx2 = lerp(jx, ex, 0.34), qy2 = lerp(jy, ey, 0.34);
    const P = this.path || (this.path = new Float32Array(62)), acc = this.acc || (this.acc = new Float32Array(31));
    let n = 0;
    for (let i = 0; i < 5; i++) { P[n++] = lerp(bx, ax, i / 5); P[n++] = lerp(by, ay, i / 5); }
    for (let i = 0; i <= 12; i++) { const t = i / 12, mt = 1 - t; P[n++] = mt * mt * ax + 2 * mt * t * jx + t * t * qx2; P[n++] = mt * mt * ay + 2 * mt * t * jy + t * t * qy2; }
    for (let i = 1; i <= 13; i++) { P[n++] = lerp(qx2, ex, i / 13); P[n++] = lerp(qy2, ey, i / 13); }
    const cnt = n / 2; let total = 0; acc[0] = 0;
    for (let i = 1; i < cnt; i++) { total += Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]); acc[i] = total; }
    let k = 1;
    for (let i = 0; i <= NSEG; i++) {
      const t = i / NSEG, target = t * total;
      while (k < cnt - 1 && acc[k] < target) k++;
      const seg = acc[k] - acc[k - 1] || 1, f = clamp((target - acc[k - 1]) / seg, 0, 1);
      const q = N[i];
      q.x = lerp(P[k * 2 - 2], P[k * 2], f); q.y = lerp(P[k * 2 - 1], P[k * 2 + 1], f);
      // tangent from the neighbours either side keeps the outline smooth through the elbow
      const k0 = Math.max(0, k - 2), k1 = Math.min(cnt - 1, k + 1);
      let tx = P[k1 * 2] - P[k0 * 2], ty = P[k1 * 2 + 1] - P[k0 * 2 + 1];
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      q.nx = ty; q.ny = -tx;
      const grow = 1 + dz * 0.24 * t;
      q.w = (lerp(13.2, 7.4, Math.pow(t, 0.8)) + 3.2 * Math.pow(1 - t, 6)) * grow;
    }
    const e = N[NSEG], e1 = N[NSEG - 1];
    const thE = Math.atan2(-(e.y - e1.y), e.x - e1.x); // math angle of the neck tip
    const thH = thE + pose.hp * DEG;
    const H = this.head;
    H.x = e.x; H.y = e.y; H.ang = -thH; H.s = HEAD_S * (1 + dz * 0.3);
    // On a low strike the chin would dig into the floor: lift the muzzle so the head skims the ground,
    // crown still leading.
    if (this.onGround) {
      const my = H.y + (Math.sin(H.ang) * 37 + Math.cos(H.ang) * 8) * H.s, lim = -3;
      if (my > lim) H.ang -= Math.asin(Math.min(0.92, (my - lim) / (37 * H.s)));
    }
  }

  // ------------------------------------------------------------ drawing
  draw(ctx, p) {
    p = this.view(p);
    const pal = this.pal;
    const S = RIG_S;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha *= this.alpha;
    // ground shadow
    if (p.shadowY !== undefined) {
      const d = clamp((p.shadowY - p.y) / 260, 0, 1);
      ctx.save();
      ctx.translate(0, p.shadowY - p.y);
      if (p.shadowSpan) { ctx.beginPath(); ctx.rect(-p.shadowSpan[0] - 5, -60, p.shadowSpan[0] + p.shadowSpan[1] + 10, 120); ctx.clip(); } // it stops at a ledge
      ctx.scale(1, 0.18);
      ctx.fillStyle = `rgba(10,4,16,${0.34 * (1 - d * 0.8)})`;
      ctx.beginPath(); ctx.arc(0, 0, 40 * (1 - d * 0.4), 0, TAU); ctx.fill();
      ctx.restore();
    }
    const sq = this.squash;
    ctx.scale(p.facing * S * (1 + sq * 0.55), S * (1 - sq));
    const B = this.body;
    const behind = this.depth < -0.25;

    // far legs
    this.drawLeg(ctx, 0, pal); this.drawLeg(ctx, 2, pal);
    // tail (world space chain drawn in rig space)
    this.drawTail(ctx, p, pal);
    if (behind) { this.drawNeck(ctx, pal); this.drawTassels(ctx, p, pal); this.drawHead(ctx, pal); }
    this.drawLeg(ctx, 1, pal, 'upper'); this.drawLeg(ctx, 3, pal, 'upper');
    this.drawBody(ctx, pal);
    this.drawLeg(ctx, 1, pal, 'lower'); this.drawLeg(ctx, 3, pal, 'lower');
    if (!behind) { this.drawNeck(ctx, pal); }
    this.drawScarf(ctx, p, pal);
    if (!behind) { this.drawTassels(ctx, p, pal); this.drawHead(ctx, pal); }
    ctx.restore();
  }

  // convert a world-space chain point into the current (flipped, scaled) rig drawing space
  toRig(p, q) { return [((q.x - p.x) * p.facing) / RIG_S, (q.y - p.y) / RIG_S]; }

  drawLeg(ctx, i, pal, part = 'all') {
    const leg = LEGS[i], J = this.joints[i];
    const far = leg.far;
    const w1 = leg.front ? 6.6 : 8.2, w2 = 4.2, w3 = 3.5;
    const dx = J.kx - J.hx, dy = J.ky - J.hy, l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l, ny = dx / l;
    const dx2 = J.fx - J.kx, dy2 = J.fy - J.ky, l2 = Math.hypot(dx2, dy2) || 1;
    const nx2 = -dy2 / l2, ny2 = dx2 / l2;
    const fill = far ? pal.far : pal.cream;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (part !== 'upper') {
    // lower leg, with a rounded knob at the knee
    ctx.beginPath();
    ctx.moveTo(J.kx + nx2 * w2, J.ky + ny2 * w2);
    ctx.lineTo(J.fx + nx2 * w3 - dx2 / l2 * 5, J.fy + ny2 * w3 - dy2 / l2 * 5);
    ctx.lineTo(J.fx - nx2 * w3 - dx2 / l2 * 5, J.fy - ny2 * w3 - dy2 / l2 * 5);
    ctx.lineTo(J.kx - nx2 * w2, J.ky - ny2 * w2);
    ctx.arc(J.kx, J.ky, w2, Math.atan2(-ny2, -nx2), Math.atan2(ny2, nx2), false);
    ctx.closePath();
    ctx.fillStyle = far ? pal.far : pal.legLo; ctx.strokeStyle = pal.line; ctx.lineWidth = 2.2;
    ctx.stroke(); ctx.fill();
    // hoof
    ctx.save();
    ctx.translate(J.fx, J.fy);
    const ha = clamp(Math.atan2(dy2, dx2) - Math.PI / 2, -0.7, 0.7) * (J.fy < -1 ? 1 : 0.15);
    ctx.rotate(ha);
    ctx.beginPath();
    ctx.moveTo(-4.1, -6.5); ctx.lineTo(4.1, -6.5); ctx.lineTo(6.2, 0); ctx.lineTo(-5, 0); ctx.closePath();
    ctx.fillStyle = pal.hoof; ctx.strokeStyle = pal.line; ctx.lineWidth = 1.6; ctx.stroke(); ctx.fill();
    ctx.restore();
    }
    if (part === 'lower') return;
    // upper leg
    ctx.beginPath();
    ctx.moveTo(J.hx + nx * w1, J.hy + ny * w1);
    ctx.quadraticCurveTo(J.hx + dx * 0.5 + nx * (w1 * 0.82), J.hy + dy * 0.5 + ny * (w1 * 0.82), J.kx + nx * (w2 + 1.2), J.ky + ny * (w2 + 1.2));
    ctx.arc(J.kx, J.ky, w2 + 1.2, Math.atan2(ny, nx), Math.atan2(-ny, -nx), true);
    ctx.quadraticCurveTo(J.hx + dx * 0.5 - nx * (w1 * 0.82), J.hy + dy * 0.5 - ny * (w1 * 0.82), J.hx - nx * w1, J.hy - ny * w1);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.strokeStyle = pal.line; ctx.lineWidth = 2.2;
    ctx.stroke(); ctx.fill();
    if (!far) {
      ctx.save(); ctx.clip();
      const ang = Math.atan2(dy, dx);
      ctx.translate(J.hx, J.hy); ctx.rotate(ang);
      for (const pt of THIGH_PATCH[i]) { ctx.beginPath(); blobPath(ctx, pt.p); ctx.fillStyle = pt.v > 0.3 ? pal.patchHi : pt.v < -0.4 ? pal.patchLo : pal.patch; ctx.fill(); }
      ctx.restore();
    }
  }

  drawTail(ctx, p, pal) {
    const pts = this.tail.p.map((q) => this.toRig(p, q));
    ctx.beginPath(); smoothPath(ctx, pts);
    ctx.strokeStyle = pal.line; ctx.lineWidth = 5.4; ctx.lineCap = 'round'; ctx.stroke();
    ctx.strokeStyle = pal.patchLo; ctx.lineWidth = 3; ctx.stroke();
    const e = pts[pts.length - 1], e1 = pts[pts.length - 2];
    const ang = Math.atan2(e[1] - e1[1], e[0] - e1[0]);
    ctx.save(); ctx.translate(e[0], e[1]); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(-3, 0); ctx.quadraticCurveTo(4, -5.5, 15, -1.5); ctx.quadraticCurveTo(17, 0.5, 14, 2); ctx.quadraticCurveTo(4, 5.5, -3, 0); ctx.closePath();
    ctx.fillStyle = pal.tuft; ctx.fill();
    ctx.restore();
  }

  bodyPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(-32, -7);
    ctx.bezierCurveTo(-27, -13, -14, -13, -3, -15);     // croup to back
    ctx.bezierCurveTo(6, -17, 11, -23, 18, -24);        // rise to the withers
    ctx.bezierCurveTo(27, -24, 34, -15, 34, -5);        // shoulder and neck root
    ctx.bezierCurveTo(34, 5, 31, 13, 23, 15);           // chest to brisket
    ctx.bezierCurveTo(13, 17, 2, 14, -8, 12);           // belly
    ctx.bezierCurveTo(-18, 10, -27, 11, -31, 6);        // flank to buttock
    ctx.bezierCurveTo(-35, 2, -35, -3, -32, -7);
    ctx.closePath();
  }

  drawBody(ctx, pal) {
    const B = this.body;
    ctx.save();
    ctx.translate(B.x, B.y); ctx.rotate(B.rot);
    this.bodyPath(ctx);
    ctx.strokeStyle = pal.line; ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = pal.cream; ctx.fill();
    ctx.save(); ctx.clip();
    for (const pt of BODY_PATCH) { ctx.beginPath(); blobPath(ctx, pt.p); ctx.fillStyle = pt.v > 0.35 ? pal.patchHi : pt.v < -0.45 ? pal.patchLo : pal.patch; ctx.fill(); }
    // underbelly goes pale, top catches the light
    let g = ctx.createLinearGradient(0, 2, 0, 17);
    g.addColorStop(0, rgba(pal.raw.creamHi, 0)); g.addColorStop(1, rgba(pal.raw.creamHi, 0.9));
    ctx.fillStyle = g; ctx.fillRect(-46, 0, 92, 28);
    g = ctx.createLinearGradient(0, -26, 0, 18);
    g.addColorStop(0, 'rgba(255,236,190,0.22)'); g.addColorStop(0.35, 'rgba(255,236,190,0)'); g.addColorStop(0.7, 'rgba(40,10,40,0)'); g.addColorStop(1, 'rgba(40,10,40,0.34)');
    ctx.fillStyle = g; ctx.fillRect(-46, -30, 92, 58);
    ctx.restore();
    ctx.restore();
  }

  drawNeck(ctx, pal) {
    const N = this.neck;
    const left = [], right = [], mane = [];
    for (let i = 0; i <= NSEG; i++) {
      const q = N[i];
      left.push([q.x + q.nx * q.w, q.y + q.ny * q.w]);
      right.push([q.x - q.nx * q.w, q.y - q.ny * q.w]);
    }
    // mane: a stiff brush along the dorsal edge
    ctx.beginPath();
    for (let i = 1; i <= NSEG; i++) {
      const q = N[i], hgt = lerp(6.5, 4, i / NSEG);
      for (let k = 0; k < 3; k++) {
        const t = (i - 1 + k / 3) / NSEG, a = N[i - 1];
        const f = k / 3;
        const x = lerp(a.x, q.x, f), y = lerp(a.y, q.y, f), nx = lerp(a.nx, q.nx, f), ny = lerp(a.ny, q.ny, f), w = lerp(a.w, q.w, f);
        const hh = hgt * (k % 2 ? 0.72 : 1) + (t < 0.08 ? -3 : 0);
        const px = x + nx * (w + hh), py = y + ny * (w + hh);
        if (i === 1 && k === 0) ctx.moveTo(x + nx * w, y + ny * w);
        ctx.lineTo(px, py);
      }
    }
    for (let i = NSEG; i >= 0; i--) ctx.lineTo(left[i][0], left[i][1]);
    ctx.closePath();
    ctx.fillStyle = pal.mane; ctx.strokeStyle = pal.line; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill();

    const shape = () => { ctx.beginPath(); smoothPath(ctx, left); const e = N[NSEG]; ctx.arc(e.x, e.y, e.w, Math.atan2(e.ny, e.nx), Math.atan2(-e.ny, -e.nx), false); smoothPath(ctx, right.slice().reverse(), false); ctx.closePath(); };
    // outline on the two long edges only so the root melts into the shoulder
    ctx.strokeStyle = pal.line; ctx.lineWidth = 2.4;
    ctx.beginPath(); smoothPath(ctx, left.slice(1)); ctx.stroke();
    ctx.beginPath(); smoothPath(ctx, right.slice(1)); ctx.stroke();
    shape(); ctx.fillStyle = pal.cream; ctx.fill();
    ctx.save(); ctx.clip();
    const map = (v) => {
      const s = clamp(v[0] / L, 0, 1) * NSEG, i = Math.min(NSEG - 1, Math.floor(s)), f = s - i;
      const a = N[i], b = N[i + 1];
      const w = lerp(a.w, b.w, f) / 15, t = v[1] * w;
      const ex = v[0] < 0 ? v[0] : v[0] > L ? v[0] - L : 0;
      const tx = -lerp(a.ny, b.ny, f), ty = lerp(a.nx, b.nx, f);
      return [lerp(a.x, b.x, f) + lerp(a.nx, b.nx, f) * t + tx * ex, lerp(a.y, b.y, f) + lerp(a.ny, b.ny, f) * t + ty * ex];
    };
    for (const pt of NECK_PATCH) { ctx.beginPath(); blobPath(ctx, pt.p, map); ctx.fillStyle = pt.v > 0.35 ? pal.patchHi : pt.v < -0.45 ? pal.patchLo : pal.patch; ctx.fill(); }
    // ventral shade
    ctx.globalAlpha *= 0.3; ctx.fillStyle = '#2a0a26';
    ctx.beginPath(); smoothPath(ctx, right.slice(3)); for (let i = NSEG; i >= 3; i--) { const q = N[i]; ctx.lineTo(q.x - q.nx * q.w * 0.35, q.y - q.ny * q.w * 0.35); } ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // The tails of the head wrap hang from a knot at the nape and trace every arc of the weapon.
  drawTassels(ctx, p, pal) {
    for (const [chain, w0, col, hi] of [[this.wrapB, 2.2, pal.sashLo, pal.sash], [this.wrapA, 2.6, pal.sash, pal.sashHi]]) {
      const pts = chain.p.map((q) => this.toRig(p, q)), n = pts.length, A = [], B = [];
      for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = w0 * (1 - 0.55 * (i / (n - 1))); A.push([pts[i][0] - (dy / l) * w, pts[i][1] + (dx / l) * w]); B.push([pts[i][0] + (dy / l) * w, pts[i][1] - (dx / l) * w]); }
      ctx.beginPath(); smoothPath(ctx, A); smoothPath(ctx, B.reverse(), false); ctx.closePath();
      ctx.strokeStyle = pal.line; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
      ctx.beginPath(); smoothPath(ctx, pts.slice(0, n - 1)); ctx.strokeStyle = hi; ctx.lineWidth = 0.9; ctx.stroke();
    }
  }

  drawScarf(ctx, p, pal) {
    const N = this.neck;
    const ribbon = (chain, w0, w1, colA, colB) => {
      const pts = chain.p.map((q) => this.toRig(p, q));
      const n = pts.length, L2 = [], R2 = [];
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        const w = lerp(w0, w1, i / (n - 1)) * (0.8 + 0.2 * Math.sin(i * 1.3 + this.time * 7));
        L2.push([pts[i][0] - (dy / l) * w, pts[i][1] + (dx / l) * w]); R2.push([pts[i][0] + (dy / l) * w, pts[i][1] - (dx / l) * w]);
      }
      ctx.beginPath(); smoothPath(ctx, L2); const e = pts[n - 1], e1 = pts[n - 2];
      ctx.lineTo(e[0] + (e[0] - e1[0]) * 0.5, e[1] + (e[1] - e1[1]) * 0.5);
      smoothPath(ctx, R2.reverse(), false); ctx.closePath();
      ctx.strokeStyle = pal.line; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.fillStyle = colA; ctx.fill();
      ctx.beginPath(); smoothPath(ctx, pts); ctx.strokeStyle = colB; ctx.lineWidth = 1.2; ctx.stroke();
    };
    ribbon(this.scarfB, 3, 1.4, pal.sashLo, pal.sash);
    ribbon(this.scarfA, 3.2, 1.6, pal.sash, pal.sashHi);
    // the band around the neck root
    const a = { x: N[0].x - (N[1].x - N[0].x) * 0.35, y: N[0].y - (N[1].y - N[0].y) * 0.35, nx: N[0].nx, ny: N[0].ny, w: N[0].w + 1.2 }, b = N[1], c = { x: (N[1].x + N[2].x) / 2, y: (N[1].y + N[2].y) / 2, nx: N[2].nx, ny: N[2].ny, w: (N[1].w + N[2].w) / 2 };
    ctx.beginPath();
    ctx.moveTo(a.x + a.nx * (a.w + 1.5), a.y + a.ny * (a.w + 1.5));
    ctx.lineTo(b.x + b.nx * (b.w + 2), b.y + b.ny * (b.w + 2));
    ctx.lineTo(c.x + c.nx * (c.w + 1.2), c.y + c.ny * (c.w + 1.2));
    ctx.lineTo(c.x - c.nx * (c.w + 1.2), c.y - c.ny * (c.w + 1.2));
    ctx.lineTo(b.x - b.nx * (b.w + 2), b.y - b.ny * (b.w + 2));
    ctx.lineTo(a.x - a.nx * (a.w + 1.5), a.y - a.ny * (a.w + 1.5));
    ctx.closePath();
    ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = pal.sash; ctx.fill();
    // woven stripes, matte
    ctx.save(); ctx.clip();
    ctx.strokeStyle = pal.sashLo; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(b.x + b.nx * (b.w + 3), b.y + b.ny * (b.w + 3)); ctx.lineTo(b.x - b.nx * (b.w + 3), b.y - b.ny * (b.w + 3)); ctx.stroke();
    ctx.strokeStyle = pal.sashHi; ctx.lineWidth = 1;
    for (const q of [a, c]) { const m = { x: (q.x + b.x) / 2, y: (q.y + b.y) / 2 }; ctx.beginPath(); ctx.moveTo(m.x + b.nx * (b.w + 3), m.y + b.ny * (b.w + 3)); ctx.lineTo(m.x - b.nx * (b.w + 3), m.y - b.ny * (b.w + 3)); ctx.stroke(); }
    ctx.restore();
  }

  drawHead(ctx, pal) {
    const H = this.head;
    ctx.save();
    ctx.translate(H.x, H.y); ctx.rotate(H.ang); ctx.scale(H.s, H.s);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const ear = (bx, by, ang, len, far) => {
      ctx.save(); ctx.translate(bx, by); ctx.rotate(ang);
      ctx.beginPath(); ctx.moveTo(0, 2.2); ctx.quadraticCurveTo(len * 0.45, 6.2, len, 0.5); ctx.quadraticCurveTo(len * 0.5, -5.6, 0, -2.4); ctx.closePath();
      ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = far ? pal.far : pal.cream; ctx.fill();
      if (!far) { ctx.beginPath(); ctx.moveTo(2.5, 0.6); ctx.quadraticCurveTo(len * 0.5, 3.4, len - 2.5, 0.4); ctx.quadraticCurveTo(len * 0.5, -2.6, 2.5, 0.6); ctx.fillStyle = pal.earIn; ctx.fill(); }
      ctx.restore();
    };
    const ossi = (bx, by, tx, ty, far) => {
      const dx = tx - bx, dy = ty - by, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
      ctx.beginPath();
      ctx.moveTo(bx + nx * 2.5, by + ny * 2.5); ctx.lineTo(tx + nx * 2.1, ty + ny * 2.1); ctx.lineTo(tx - nx * 2.1, ty - ny * 2.1); ctx.lineTo(bx - nx * 2.5, by - ny * 2.5); ctx.closePath();
      ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = far ? pal.far : pal.patch; ctx.fill();
      // fighter's wraps
      ctx.strokeStyle = far ? pal.wrapLo : pal.wrap; ctx.lineWidth = 2.6;
      for (const f of [0.34, 0.56]) { ctx.beginPath(); ctx.moveTo(bx + dx * f + nx * 2.6, by + dy * f + ny * 2.6); ctx.lineTo(bx + dx * (f + 0.07) - nx * 2.6, by + dy * (f + 0.07) - ny * 2.6); ctx.stroke(); }
      ctx.beginPath(); ctx.ellipse(tx, ty, 3.4, 2.7, Math.atan2(dy, dx), 0, TAU); ctx.fillStyle = pal.tuft; ctx.strokeStyle = pal.line; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fill();
    };
    const lag = this.earLag;
    ear(-3, -6.5, Math.PI + 0.55 + lag * 0.5, 13, true);
    ossi(7.5, -9.4, 5.4, -22.5, true);
    // skull
    ctx.beginPath();
    ctx.moveTo(-8.5, 1);
    ctx.bezierCurveTo(-10, -5, -5.5, -9.6, 1, -9.9);
    ctx.bezierCurveTo(6, -11.4, 11, -11.2, 15, -8.4);
    ctx.bezierCurveTo(21, -6.6, 27, -4.8, 33, -2.9);
    ctx.bezierCurveTo(36.6, -1.8, 38.8, 0.9, 38.2, 3.6);
    ctx.bezierCurveTo(37.8, 6.5, 35.2, 8.7, 31.6, 9.3);
    ctx.bezierCurveTo(26, 10.1, 20, 9.3, 14, 9.7);
    ctx.bezierCurveTo(8, 10.4, 3, 12, -2.5, 9.4);
    ctx.bezierCurveTo(-6.5, 7.4, -8, 4.2, -8.5, 1);
    ctx.closePath();
    ctx.strokeStyle = pal.line; ctx.lineWidth = 2.3; ctx.stroke();
    ctx.fillStyle = pal.cream; ctx.fill();
    ctx.save(); ctx.clip();
    // brow ridge and nasal bridge carry the chestnut, the muzzle darkens
    ctx.fillStyle = pal.patch;
    ctx.beginPath(); ctx.moveTo(2, -12); ctx.bezierCurveTo(10, -13, 22, -8, 34, -4); ctx.lineTo(33, -0.8); ctx.bezierCurveTo(24, -3.4, 17, -5.6, 12, -6.6); ctx.bezierCurveTo(8, -7.2, 4, -7, 1, -6.2); ctx.closePath(); ctx.fill();
    const spots = [[-3, -3, 3.2, 2.6], [3.4, 3.2, 3.4, 2.7], [-3.2, 4.2, 2.6, 2.4], [10, 5.6, 3, 2.2], [16.5, 5.2, 2.6, 1.9], [22, 5.6, 2.2, 1.6], [7.5, 0.6, 2.2, 1.7], [-6, 0.4, 1.8, 2.2]];
    for (const s of spots) { ctx.beginPath(); ctx.ellipse(s[0], s[1], s[2], s[3], 0.3, 0, TAU); ctx.fill(); }
    const g = ctx.createLinearGradient(22, 0, 39, 4);
    g.addColorStop(0, rgba(pal.raw.muzzle, 0)); g.addColorStop(1, rgba(pal.raw.muzzle, 0.95));
    ctx.fillStyle = g; ctx.fillRect(20, -8, 22, 22);
    const g2 = ctx.createLinearGradient(0, 2, 0, 12);
    g2.addColorStop(0, 'rgba(40,10,40,0)'); g2.addColorStop(1, 'rgba(40,10,40,0.3)');
    ctx.fillStyle = g2; ctx.fillRect(-12, 0, 54, 14);
    ctx.restore();
    // mouth and nostril
    ctx.beginPath(); ctx.moveTo(37.6, 4.7); ctx.quadraticCurveTo(32, 5.3, 27, 6.9); ctx.strokeStyle = pal.line; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(34.6, -0.2, 1.7, 1, 0.5, 0, TAU); ctx.fillStyle = pal.line; ctx.fill();
    // eye
    const ex = 12.6, ey = -2.6;
    ctx.beginPath(); ctx.ellipse(ex - 0.4, ey + 0.4, 4.6, 3.4, 0.1, 0, TAU); ctx.fillStyle = pal.creamHi; ctx.fill();
    const open = 1 - this.blink;
    ctx.beginPath(); ctx.ellipse(ex, ey + 0.2, 3.6, 2.5 * Math.max(0.12, open), 0.16, 0, TAU); ctx.fillStyle = pal.eye; ctx.fill();
    if (open > 0.5) { ctx.beginPath(); ctx.arc(ex + 1.1, ey - 1.2, 1.1, 0, TAU); ctx.fillStyle = '#fff6e0'; ctx.fill(); }
    // heavy upper lid with lashes, set for a level, intent gaze
    // a flat, heavy upper lid: narrowed, watchful
    ctx.beginPath(); ctx.moveTo(ex - 4.8, ey - 1.9); ctx.quadraticCurveTo(ex, ey - 2.9 * open - 0.2, ex + 4.6, ey - 0.3);
    ctx.strokeStyle = pal.line; ctx.lineWidth = 2.1; ctx.stroke();
    // a level, set brow: the look of someone who trains
    ctx.beginPath(); ctx.moveTo(ex - 6.2, ey - 6.4); ctx.quadraticCurveTo(ex - 0.5, ey - 6, ex + 5.8, ey - 3); ctx.strokeStyle = pal.line; ctx.lineWidth = 2; ctx.stroke();
    ossi(1, -9.6, -3.4, -23, false);
    // the wrap: a band over the poll, knotted behind the ear
    ctx.beginPath(); ctx.moveTo(-7.6, -5.2); ctx.quadraticCurveTo(-3.2, -9.4, 2.6, -10.6); ctx.strokeStyle = pal.line; ctx.lineWidth = 4.6; ctx.stroke(); ctx.strokeStyle = pal.sash; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-8.2, -1.6, 2.5, 3, 0.3, 0, TAU); ctx.fillStyle = pal.sash; ctx.strokeStyle = pal.line; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fill();
    ear(-4.5, -4.2, Math.PI + 0.22 + lag, 14.5, false);
    // glint on the crown when the pause window opens
    if (this.glint > 0) {
      const gA = this.glint;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(-1, -20); ctx.rotate(this.time * 3);
      ctx.fillStyle = `rgba(190,255,246,${gA})`;
      const r = 10 + (1 - gA) * 12;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, rr = i % 2 ? r * 0.16 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}
