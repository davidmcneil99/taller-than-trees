// The Harvest's machines, in the round. As with the giraffe, the simulation is untouched: each model reads the
// same state the 2D drawing read (windup, lunge, stagger, the phase of the walk) and poses rigid plates on a few
// bones, with struts for legs.
import * as THREE from '../lib/three.js';
import { Parts } from './dyn.js';
import { MB, lin } from './geo.js';
import { clamp, TAU, makeCanvas } from '../util.js';

// dark gunmetal with rust plates and pale claws: they read by value against any wall, and by their lights
const M = { body: lin('#3b3a4c'), hi: lin('#5f5d7c'), lo: lin('#1f1e2b'), rust: lin('#c2642c'), rustLo: lin('#8a4220'), bone: lin('#f2ead8'), shell: lin('#3d8a80'), shield: lin('#34324a'), dark: lin('#12111a') };
const VENT = [1.0, 0.36, 0.1]; // heat showing through slits and joints
const EYE = [1.0, 0.16, 0.2]; // emissive: multiplied up in the material so the glow pass catches it
const LEAN = 0.22;
export const ZM = -15; // machines stand this far behind the plane of play: the giraffe's neck and head then pass in front of them, and a blow is seen to land
const KEYCOL = { clay: [1, 0.71, 0.45], stone: [0.66, 0.83, 1], boss: [1, 0.6, 0.32] };
const mul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];

// ---- a soft round glow that always faces the camera (the camera never turns, so a flat quad does)
let haloTex = null, haloGeo = null;
export function halo(parent) {
  if (!haloTex) {
    const c = makeCanvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.42)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    haloTex = new THREE.CanvasTexture(c); haloGeo = new THREE.PlaneGeometry(2, 2);
  }
  const m = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  m.frustumCulled = false; m.renderOrder = 30; m.visible = false; parent.add(m);
  return m;
}
export function setHalo(m, x, y, z, r, cr, cg, cb) { m.visible = r > 0.01; if (!m.visible) return; m.position.set(x, y, z); m.scale.set(r, r, 1); m.material.color.setRGB(cr, cg, cb); }

class Machine {
  constructor(stage, o = {}) {
    this.stage = stage; this.P = new Parts(); this.group = new THREE.Group(); this.o = o;
    this.scale = o.scale || 1; this.theta = null; this.lastT = -1;
    this.tele = halo(stage.actors); this.teleAt = o.tele || [30, 30, 30];
    this.back = halo(stage.actors); // a soft light behind it, in the district's key colour, lifts it off a dark wall
  }
  finish() {
    const geo = this.P.build();
    this.mat = this.stage.mats.actor({ rim: 1.1, far: 0.5, neutral: 0.35, spec: 1.0, glow: 2.4, double: !!this.o.double });
    this.line = this.stage.mats.outline(this.o.outline || 1.5, '#07060c');
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.edge = new THREE.Mesh(geo, this.line); this.edge.frustumCulled = false;
    this.group.add(this.mesh, this.edge);
    this.stage.actors.add(this.group);
  }
  // where it stands, which way it faces (a real turn about the vertical), flash and glow
  place(en, time, x = en.x, y = en.y) {
    const dt = this.lastT < 0 ? 1 : clamp(time - this.lastT, 0, 0.1); this.lastT = time;
    const target = en.facing > 0 ? -LEAN : -Math.PI + LEAN;
    if (this.theta === null || dt >= 0.1) this.theta = target;
    else { const step = dt * 22; this.theta = Math.abs(target - this.theta) <= step ? target : this.theta + Math.sign(target - this.theta) * step; }
    this.group.visible = true;
    this.group.position.set(x, -y, ZM); this.group.rotation.set(0, this.theta, 0); this.group.scale.setScalar(this.scale);
    const u = this.mat.userData.u, k = en.tele > 0 ? en.tele : 0;
    const dz = en.daze ? en.daze() : null;
    u.uFlash.value = en.flash > 0.4 ? 0.5 : 0;
    if (this.rim0 === undefined) this.rim0 = u.uRim.value;
    u.uRim.value = dz ? this.rim0 * (2.4 + 1.4 * Math.sin(time * 10)) : this.rim0; // (the body stays dark, so it still stands off the wall)
    u.uGlow.value = dz ? (Math.sin(time * 43 + en.age * 7) > 0.15 ? 1.0 : 0.1) : 1.1 + 3 * k; // stunned, its lights sputter
    const t = this.teleAt; // the warning light at the business end
    setHalo(this.tele, en.x + en.facing * t[0], -(en.y - t[1]), 18, k > 0 ? t[2] * (0.6 + k) * 1.5 : 0, 1.5 * k, 0.4 * k, 0.42 * k);
    const kc = KEYCOL[this.stage.lookName] || KEYCOL.clay, R = Math.max(en.hw, en.h * 0.5) * 2.1;
    if (dz) { const pu = 0.34 + 0.16 * Math.sin(time * 9); setHalo(this.back, en.x, -en.cy, ZM - 26, R * 1.15, (dz.broken ? 0.35 : 1.0) * pu, (dz.broken ? 0.7 : 0.8) * pu, (dz.broken ? 1.0 : 0.25) * pu); }
    else setHalo(this.back, en.x, -en.cy, ZM - 26, R, kc[0] * 0.2, kc[1] * 0.2, kc[2] * 0.2);
    return dt;
  }
  hide() { this.group.visible = false; this.tele.visible = false; this.back.visible = false; this.lastT = -1; }
  dispose() { this.stage.actors.remove(this.group); this.stage.actors.remove(this.tele); this.stage.actors.remove(this.back); this.tele.material.dispose(); this.back.material.dispose(); this.mesh.geometry.dispose(); this.mat.dispose(); this.line.dispose(); }
}

// ---- Scrap Hyena: high shoulders sloping to a low rump, a trap jaw, a row of fins down the spine ----------
class Hyena3D extends Machine {
  constructor(stage) {
    super(stage, { scale: 1.25, tele: [38, 44, 30] });
    const P = this.P, b = this.body = P.bone(), h = this.head = P.bone(), j = this.jaw = P.bone();
    P.part(b, (mb) => {
      mb.hull([[-25, 3, 1, 1], [-23, 8.5, -4, 6.5], [-14, 12.5, -7.5, 9.5], [-4, 15.5, -8, 10.5], [6, 20, -7, 11.5], [16, 19, -6.5, 11], [23, 15, -5, 8.5], [27, 9, 0, 2]], 10, 2.6, (i, a) => (a < 0.6 ? M.hi : a > 2.3 ? M.lo : M.body));
      mb.hull([[-10.8, 14.2, 13, 1], [-9, 15, 3, 10.9], [-1, 17.7, 3.5, 11.8], [6.5, 21.1, 4, 12.5], [8.4, 21, 19.4, 1]], 10, 2.6, (i, a) => (a < 0.5 ? M.rust : M.rustLo));
      for (let i = 0; i < 4; i++) { const x = -12 + i * 8, y = 13 + i * 1.9; mb.prism([[x - 3, y - 1.5], [x + 4.4, y - 0.5], [x - 1, y + 6.8]], -1.2, 1.2, M.lo); }
      mb.hull([[9.6, 19.9, -7, 11.9], [10.4, 19.9, -7, 11.9]], 10, 2.6, M.dark); mb.hull([[-13.6, 12.9, -7.6, 9.9], [-12.8, 13.1, -7.6, 9.9]], 10, 2.6, M.dark); // panel seams
      for (const sd of [1, -1]) { for (const [hx, r] of [[-16, 5.2], [15, 5.6]]) mb.ball(hx, -1, sd * 8.4, r, r, 3.6, 4, M.lo); mb.pipe([[-24, 6, sd * 2], [-31, 10, sd * 1.5], [-36, 7, sd * 1]], [1.6, 1.2, 0.4], 5, M.lo); } // hip and shoulder housings, a stub of a tail
    });
    P.part(b, (mb) => { for (const sd of [1, -1]) for (let i = 0; i < 3; i++) mb.box(-7 + i * 4.2, 2.5, sd > 0 ? 10.2 : -11.5, -5 + i * 4.2, 9.5, sd > 0 ? 11.5 : -10.2, VENT); }, 0.55);
    P.part(h, (mb) => {
      mb.hull([[-8, 4, -2, 3], [-5, 9, -5, 6.5], [4, 11.5, -5, 7], [12, 7, -4.5, 6], [18, 2.5, -4, 4.5], [20.5, 0.5, -2, 1.5]], 8, 2.5, (i, a) => (a < 0.75 ? M.hi : M.body));
      for (const sd of [1, -1]) { mb.prism([[-4, 8], [2, 10], [-7, 17.5]], sd * 4.6 - 0.8, sd * 4.6 + 0.8, M.lo); for (let i = 0; i < 4; i++) mb.limb(5.8 + i * 3.4, -3.4, sd * 3.3, 6.6 + i * 3.4, -7.8, sd * 3.3, 1.5, 0.15, 5, M.bone); }
    });
    P.part(h, (mb) => { for (const sd of [1, -1]) mb.prism([[4, 5.4], [5, 1.2], [12.6, 3.4]], sd > 0 ? 6.0 : -7.3, sd > 0 ? 7.3 : -6.0, EYE); }, 1);
    P.part(j, (mb) => {
      mb.hull([[-2, -3, -8, 5], [8, -4, -9.2, 5.6], [15, -5, -9, 4.6], [17.5, -5.6, -7.2, 2]], 8, 2.6, M.lo);
      for (const sd of [1, -1]) for (let i = 0; i < 4; i++) mb.limb(4.6 + i * 3.4, -4.8, sd * 3.2, 5.6 + i * 3.4, -1, sd * 3.2, 1.4, 0.15, 5, M.bone);
    });
    this.legs = [0, 1, 2, 3].map(() => P.tube(7, 7, { col: (r) => (r >= 5 ? M.bone : r === 0 ? M.lo : r === 2 ? M.lo : M.body) }));
    this.finish();
  }
  update(en, time) {
    const P = this.P, st = en.state, b = this.body; this.place(en, time);
    let rot = 0, oy = 0;
    if (st === 'windup') { oy = 5 * en.tele; rot = -0.12 * en.tele; }
    if (st === 'lunge') rot = 0.1;
    if (st === 'launched') rot = -en.t * 9;
    if (st === 'down') { rot = -Math.PI * 0.425; oy = -8; }
    if (st === 'stagger') rot = -0.25 * (1 - en.t / (en.stunT || 1));
    b.x = 0; b.y = 22 - oy; b.rz = -rot;
    P.attach(this.head, b, 24, 12, 0, st === 'windup' ? 0.2 * en.tele : 0);
    const jaw = st === 'windup' ? 0.5 * en.tele : st === 'lunge' ? 0.7 : 0.08 + Math.sin(en.age * 3) * 0.04;
    P.attach(this.jaw, this.head, 0, 0, 0, -jaw);
    const ph = en.phase * TAU, moving = Math.abs(en.vx) > 20 && en.grounded, air = st === 'lunge' || st === 'launched';
    const legs = [[-15, 0.4, -1], [14, 3.4, -1], [-17, 3.6, 1], [16, 0.2, 1]];
    for (let i = 0; i < 4; i++) {
      const [hx, off, sd] = legs[i], sw = moving ? Math.sin(ph + off) * 9 : 0, lf = moving ? Math.max(0, Math.cos(ph + off)) * 6 : 0;
      const fx = hx + (air ? (hx > 0 ? 12 : -10) : sw), fy = -(22 - oy - (air ? 6 : lf)), kx = hx + (hx > 0 ? 3 : -4) + sw * 0.3, z = sd * 8.6;
      const mid = (a, c, t) => ({ x: a.x + (c.x - a.x) * t, y: a.y + (c.y - a.y) * t }), H = P.at(b, hx, -2), K = P.at(b, kx, -10), F = P.at(b, fx, fy + 1.6);
      // thigh, a knuckle of a knee, shank, then a pale claw
      const pts = [H, mid(H, K, 0.82), K, mid(K, F, 0.2), F, P.at(b, fx + 5, fy + 1.2), P.at(b, fx + 8.4, fy + 0.2)];
      for (const q of pts) q.z = z;
      P.dyn.path(this.legs[i], pts, [3.2, 2.4, 3.3, 2.3, 2.3, 2.0, 0.2], [3.2, 2.4, 3.3, 2.3, 2.3, 2.0, 0.2]);
    }
    P.flush();
  }
}

// ---- Tsetse drone: a fat abdomen, a compound eye, a stinger gun, wings too fast to see -------------------
let wingGeo = null;
class Drone3D extends Machine {
  constructor(stage) {
    super(stage, { scale: 1, tele: [12, 13, 20] });
    const P = this.P, b = this.body = P.bone();
    P.part(b, (mb) => {
      mb.hull([[-23.6, 2, 0, 1.2], [-21, 5.6, -5, 5], [-17, 6.6, -6.6, 6.2], [-13, 7, -7.2, 6.6], [-8, 7, -6.8, 6.4], [-3.5, 6.4, -5.4, 4]], 8, 2.2, (i) => (i % 2 ? M.rust : M.rustLo));
      mb.ball(1, 1, 0, 9, 8, 7.6, 6, (u, v) => (v > 0.62 ? M.hi : M.body));
      mb.ball(10, -1, 0, 6.5, 6, 5.6, 6, M.hi);
      mb.limb(13, -5, 0, 24, -9, 0, 1.8, 1.2, 6, M.hi, M.lo, true);
      for (const sd of [1, -1]) for (let i = 0; i < 3; i++) mb.pipe([[-2 + i * 4, -5, sd * 4], [-3.5 + i * 4.6, -10, sd * 7.4], [-1.5 + i * 5, -13.5, sd * 6.4]], [0.8, 0.65, 0.3], 4, M.lo);
    });
    P.part(b, (mb) => { for (const sd of [1, -1]) mb.ball(12.4, 0, sd * 3.2, 3.4, 3.4, 2.8, 5, EYE); }, 1);
    this.finish();
    if (!wingGeo) { wingGeo = new THREE.CircleGeometry(1, 14); wingGeo.scale(17, 5, 1); wingGeo.translate(-13, 0, 0); wingGeo.rotateX(-Math.PI / 2); }
    this.wingMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.68, 0.95), transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.wings = [1, -1].map((sd) => { const m = new THREE.Mesh(wingGeo, this.wingMat); m.position.set(-3, 8, sd * 3); m.userData.sd = sd; m.frustumCulled = false; this.group.add(m); return m; });
  }
  update(en, time) {
    this.place(en, time, en.x, en.cy);
    const tilt = clamp(en.vx / 400, -0.5, 0.5) + (en.state === 'stagger' ? Math.sin(en.t * 40) * 0.3 : 0);
    this.group.rotation.set(0, this.theta, -tilt, 'ZYX');
    const wa = Math.sin(en.age * 90) * 0.5;
    for (const w of this.wings) w.rotation.set(w.userData.sd * (0.75 + wa * 0.5), w.userData.sd * -0.45, 0.25);
    this.P.flush();
  }
  dispose() { super.dispose(); this.wingMat.dispose(); }
}

// ---- Shrike: a raptor of the upper air. A lean hull, a hooked beak, long swept wings that beat when it hangs
// and fold back when it stoops ------------------------------------------------------------------------------
let shrikeWing = null;
class Shrike3D extends Machine {
  constructor(stage) {
    super(stage, { scale: 1.6, tele: [40, 6, 30], double: true });
    const P = this.P, b = this.body = P.bone();
    P.part(b, (mb) => {
      mb.hull([[-24, 1.2, -0.6, 0.8], [-15, 4, -2.6, 3.2], [-4, 6.2, -4.6, 5.2], [7, 6.4, -5.2, 5.4], [16, 5, -4, 4.2], [23, 2.6, -2.4, 2.4]], 8, 2.3, (i, a) => (a < 1.2 ? M.hi : a > 2.2 ? M.rust : M.body));
      mb.ball(23, 1.2, 0, 5.6, 4.8, 4.4, 6, (u, v) => (v > 0.55 ? M.hi : M.body));
      mb.pipe([[26.5, 0.6, 0], [32.5, -0.4, 0], [35.4, -4.6, 0]], [2.5, 1.7, 0.4], 5, M.bone);          // the hooked beak
      for (let i = 0; i < 4; i++) mb.prism([[-10 + i * 5.4, 5.6], [-12.6 + i * 5.4, 11 - i * 0.9], [-6.6 + i * 5.4, 6]], -0.7, 0.7, M.rust, M.rustLo); // a crest of fins down the back
      // the tail: a flat fork
      for (const sd of [1, -1]) mb.quad([-22, 0.6, 0], [-36, 1.4, sd * 9], [-31, 1, sd * 2.5], [-24, 0.4, sd * 1.2], [0, 1, 0], M.body, null, M.lo, M.lo, M.body);
      for (const sd of [1, -1]) mb.limb(2, -4.6, sd * 3, 5, -9.5, sd * 4, 1.3, 0.7, 5, M.lo, M.lo, true); // talons tucked under
    });
    P.part(b, (mb) => { for (const sd of [1, -1]) mb.ball(25.6, 2.4, sd * 3.1, 2.1, 2.1, 1.7, 5, EYE); }, 1);
    P.part(b, (mb) => { for (let i = 0; i < 3; i++) mb.box(-9 + i * 5.2, -5.3, -1.6, -6.2 + i * 5.2, -4.4, 1.6, VENT); }, 0.7);
    this.finish();
    if (!shrikeWing) { // one wing, modelled for the near side: a swept blade with a notched trailing edge
      const mb = new MB(), up = [0, 1, 0];
      const lead = [[9, 0], [7, 14], [3, 27], [-3, 38], [-10, 45]], trail = [[-9, 0], [-10, 10], [-12, 19], [-16, 28], [-20, 37]];
      for (let i = 0; i < 4; i++) {
        const a = lead[i], bq = lead[i + 1], c = trail[i + 1], dq = trail[i], pale = [M.hi[0] * 1.5, M.hi[1] * 1.5, M.hi[2] * 1.55], ca = i % 2 ? M.hi : pale, cb = i === 3 ? M.rust : M.body; // a pale blade, so the whole wing reads as one shape against a dark wall
        mb.quad([a[0], 0.9 - i * 0.2, a[1]], [bq[0], 0.7 - i * 0.2, bq[1]], [c[0] + 3, 0.1, c[1] - 2.2], [dq[0], 0.2, dq[1]], up, ca, null, ca, cb, cb);
        mb.quad([dq[0], 0.2, dq[1]], [c[0] + 3, 0.1, c[1] - 2.2], [c[0] - 4.5, 0, c[1] - 3.4], [dq[0] - 5, 0, dq[1] + 1.6], up, cb, null, cb, M.rust, M.rust); // the feather's tip, standing proud of the next
      }
      mb.limb(9, 0.9, 0, -10, 0.3, 45, 1.5, 0.5, 5, M.hi, M.lo, true); // the leading spar
      shrikeWing = mb.build();
    }
    this.wings = [1, -1].map((sd) => { const m = new THREE.Mesh(shrikeWing, this.mat); m.castShadow = true; m.frustumCulled = false; m.scale.set(1, 1, sd); m.position.set(1, 3.2, sd * 4.4); m.userData.sd = sd; this.group.add(m); return m; });
    this.pitch = 0; this.fold = 0;
  }
  update(en, time) {
    const dt = this.place(en, time, en.x, en.cy);
    // the nose follows the line of flight; in the wind-up it rears, in the stoop it points straight down the line
    const sp = Math.hypot(en.vx, en.vy), f = en.facing;
    let want = sp > 40 ? Math.atan2(-en.vy, Math.abs(en.vx) + 60) : 0;
    if (en.state === 'wind') want = 0.5; else if (en.state === 'stoop') want = Math.atan2(-en.vy, Math.abs(en.vx));
    this.pitch += (clamp(want, -1.35, 0.9) - this.pitch) * Math.min(1, dt * (en.state === 'stoop' ? 22 : 9));
    const shake = en.state === 'stagger' || en.state === 'launched' ? Math.sin(en.t * 38) * 0.35 : 0;
    this.group.rotation.set(0, this.theta, (this.pitch + shake) * (f > 0 ? 1 : -1), 'ZYX');
    this.fold += ((en.state === 'stoop' ? 1 : en.state === 'wind' ? -0.5 : 0) - this.fold) * Math.min(1, dt * 14);
    // Seen from the side a level wing is only an edge. So the wings are carried high, in a steep V, and beat
    // between nearly upright and nearly flat: from the side that is a blade that stands up and lies down.
    const beat = Math.sin(en.age * (en.state === 'wind' ? 26 : 12)) * (en.state === 'stoop' ? 0.05 : 0.5), fo = Math.max(0, this.fold), sp2 = Math.max(0, -this.fold);
    for (const w of this.wings) { const sd = w.userData.sd; w.rotation.set(sd * (-0.95 - beat + fo * 0.7 - sp2 * 0.3), sd * (fo * 0.95 - sp2 * 0.2), 0, 'YXZ'); }
    this.P.flush();
  }
}

// ---- Warden: a hooded sentry behind a tower shield -------------------------------------------------------
class Warden3D extends Machine {
  constructor(stage) {
    super(stage, { scale: 1.3, double: true, tele: [28, 58, 34] });
    const P = this.P, t = this.torso = P.bone(), sh = this.shield = P.bone();
    this.feet = [P.bone(), P.bone()];
    P.part(t, (mb) => {
      mb.lathe(-1.5, 0, [[12.5, -3], [14.6, 6.9], [14.8, 7], [14.9, 12], [15.6, 12.1], [15.8, 24], [11.5, 30], [3, 33.4]], 10, (tt, u, y) => (y > 6.95 && y < 12.05 ? M.rust : y > 20 ? M.hi : M.body), { squashZ: 0.66, capTop: true });
      mb.lathe(2, 0, [[10, 27.5], [10.2, 34], [8.6, 39.5], [4.6, 42.6], [0.6, 43.7]], 10, M.hi, { squashZ: 0.74, capTop: true });
      for (const sd of [1, -1]) mb.ball(2, 21, sd * 10.4, 5.2, 5.2, 4, 5, M.lo);                   // shoulders
      mb.prism([[-6, 42], [6, 43.4], [10, 47.5], [-2, 50], [-9, 46]], -1.3, 1.3, M.lo);              // a crest on the hood
      for (const y of [-1, 14.5, 25]) mb.lathe(-1.5, 0, [[y < 0 ? 13.2 : 16.3, y], [y < 0 ? 13.4 : 16.3, y + 1.3]], 10, M.dark, { squashZ: 0.66 }); // belts between the plates
    });
    P.part(t, (mb) => mb.ball(13.2, 18, 0, 1.6, 2.6, 2.6, 4, VENT), 0.8);
    P.part(t, (mb) => mb.lathe(2, 0, [[10.6, 33.5], [10.7, 37.1]], 8, EYE, { squashZ: 0.74, a0: -1.25, a1: 1.25 }), 1);
    P.part(sh, (mb) => { // a tall plate bowed around the body: two skins, so it has thickness
      const prof = (r) => [[r - 3.4, -31], [r, -24], [r, 22], [r - 2.6, 30], [r - 6.4, 32.6]];
      mb.lathe(-13, 0, prof(23), 10, (tt) => (tt > 0.7 ? mul(M.shield, 1.6) : tt < 0.12 ? M.lo : M.shield), { a0: -0.74, a1: 0.74 });
      mb.lathe(-13, 0, prof(20.8), 10, mul(M.shield, 0.6), { a0: -0.74, a1: 0.74 });
      for (const y of [-12, 12]) mb.lathe(-13, 0, [[23.5, y - 1.2], [23.5, y + 1.2]], 10, M.rust, { a0: -0.72, a1: 0.72 });
      for (const sd of [1, -1]) mb.limb(-13 + Math.cos(0.74) * 21.9, -30, sd * Math.sin(0.74) * 21.9, -13 + Math.cos(0.74) * 21.9, 31, sd * Math.sin(0.74) * 21.9, 1.5, 1.5, 5, M.lo); // the rolled edges
    });
    P.part(sh, (mb) => { mb.lathe(-13, 0, [[23.6, -22], [23.6, 22]], 2, EYE, { a0: -0.05, a1: 0.05 }); for (let i = 0; i < 4; i++) mb.lathe(-13, 0, [[23.6, -12 + i * 6], [23.6, -10.4 + i * 6]], 3, EYE, { a0: -0.3, a1: -0.05 }); }, 0.8);
    for (const f of this.feet) P.part(f, (mb) => mb.box(-6, 0, -4.6, 8, 5, 4.6, M.lo, { top: M.body }));
    this.legs = [0, 1].map(() => P.tube(5, 8, { col: (r) => (r === 0 || r === 2 ? M.lo : M.body) }));
    this.arm = P.tube(3, 6, { col: () => M.lo });
    this.finish();
  }
  update(en, time) {
    const P = this.P, st = en.state, t = this.torso; this.place(en, time);
    const lean = st === 'windup' ? -0.14 * en.tele : st === 'bash' ? 0.22 : st === 'stagger' ? -0.3 * (1 - en.t / (en.stunT || 1)) : 0;
    t.x = 0; t.y = 26; t.rz = -lean;
    const sx = st === 'windup' ? 4 - 10 * en.tele : st === 'bash' ? 24 : en.guard ? 15 : 2, srot = en.guard || st === 'bash' ? 0 : 0.9;
    P.attach(this.shield, t, sx + 3, 12, 0, -srot);
    this.mat.userData.u.uGlow.value = (en.guard ? 3.2 : 1.3) + 3 * Math.max(0, en.tele);
    { const sh = this.shield, a = P.at(t, 3, 20), c = Math.cos(sh.rz), s2 = Math.sin(sh.rz); P.dyn.path(this.arm, [{ x: a.x, y: a.y, z: 11 }, { x: (a.x + sh.x) / 2 + 2, y: (a.y + sh.y) / 2 - 5, z: 13 }, { x: sh.x + 6 * c, y: sh.y + 6 * s2, z: 9 }], [3, 2.6, 2.4], [3, 2.6, 2.4]); }
    const ph = en.phase * TAU, mv = Math.abs(en.vx) > 12, legs = [[-7, 0, -1], [8, Math.PI, 1]];
    for (let i = 0; i < 2; i++) {
      const [hx, off, sd] = legs[i], sw = mv ? Math.sin(ph + off) * 9 : 0, lf = mv ? Math.max(0, Math.cos(ph + off)) * 5 : 0, z = sd * 5.6;
      const kx = hx + 4 + sw * 0.4;
      P.dyn.path(this.legs[i], [{ x: hx, y: 27, z }, { x: hx + (kx - hx) * 0.8, y: 15.8, z }, { x: kx, y: 13, z }, { x: kx + (hx + sw - kx) * 0.22, y: 10.6, z }, { x: hx + sw, y: lf + 3, z }], [4.6, 3.6, 4.7, 3.5, 3.6], [4.6, 3.6, 4.7, 3.5, 3.6]);
      const f = this.feet[i]; f.x = hx + sw; f.y = lf; f.z = z; f.rz = 0;
    }
    P.flush();
  }
}

// ---- Tusker: a barrel on four pillars, a wedge of a head, twin tusks -------------------------------------
class Tusker3D extends Machine {
  constructor(stage) {
    super(stage, { scale: 1.15, tele: [44, 40, 36] });
    const P = this.P, b = this.body = P.bone(), h = this.head = P.bone();
    P.part(b, (mb) => {
      const st = [[-34.5, 6, -2, 2], [-32, 15, -8, 10], [-22, 21, -12.5, 15], [-10.2, 23.6, -14.2, 16.8], [-10, 23.7, -14.3, 17.5], [-1, 25.4, -14.8, 18], [-0.8, 25.4, -14.8, 17.3], [8, 26.5, -15, 17.5], [11.8, 26, -14.6, 17.4], [12, 26, -14.6, 18], [17, 24.6, -13.6, 17.5], [17.2, 24.5, -13.5, 16.8], [22, 22, -12, 16], [31, 14, -8, 12], [35, 5, -3, 3]];
      mb.hull(st, 12, 2.7, (i, a, x) => ((x > -10.1 && x < -0.9) || (x > 11.9 && x < 17.1) ? (a < 0.6 ? M.rust : M.rustLo) : a < 0.55 ? M.hi : a > 2.4 ? M.lo : M.body));
      for (const sd of [1, -1]) for (const x of [-20, 22]) mb.ball(x, 4, sd * 14.5, 6, 7, 4.2, 5, M.lo); // shoulder and hip housings
      for (let i = 0; i < 5; i++) { const x = -24 + i * 10.5, y = 21 + Math.min(i, 3.2 - Math.abs(i - 2.6)) * 1.9; mb.prism([[x - 4, y - 2], [x + 6, y - 1], [x + 1, y + 7.5]], -2, 2, M.lo); } // a ridge of plates
      mb.pipe([[-33, 8, 0], [-41, 11, 0], [-46, 4, 0], [-45, -3, 0]], [2.2, 1.7, 1.2, 0.5], 6, M.lo);       // tail
    });
    P.part(b, (mb) => { for (const sd of [1, -1]) for (let i = 0; i < 4; i++) mb.box(-7 + i * 3.6, -9, sd > 0 ? 17.2 : -18.6, -5.2 + i * 3.6, 1, sd > 0 ? 18.6 : -17.2, VENT); }, 0.5);
    P.part(h, (mb) => {
      mb.hull([[-7, 13, -11, 8], [-6, 14, -12, 9.4], [6, 13.5, -12, 10.6], [16, 12, -12, 10], [22, 4, -9, 8], [26, -1, -5, 3.4]], 8, 3, (i, a) => (a < 0.9 ? M.hi : M.body));
      for (const sd of [1, -1]) { mb.pipe([[13, -6, sd * 7.5], [24, -9.5, sd * 9], [33, -6, sd * 10], [38.5, 8, sd * 9.4]], [3.7, 3.4, 2.6, 0.3], 7, M.bone); mb.prism([[-4, 12], [4, 13], [-9, 24], [-12, 16]], sd * 9.4 - 1, sd * 9.4 + 1, M.lo); } // tusks; ears laid back
      mb.limb(20, 5, 0, 26, 15, 0, 3.2, 0.3, 6, M.bone);                                               // a horn on the nose
      mb.hull([[-7.6, 14.4, -12.4, 10], [-6.4, 14.6, -12.4, 10.2]], 8, 3, M.dark);                    // the collar where head meets barrel
    });
    P.part(h, (mb) => { for (const sd of [1, -1]) mb.prism([[4, 8], [5, 2], [15, 6]], sd > 0 ? 9.4 : -10.9, sd > 0 ? 10.9 : -9.4, EYE); }, 1);
    this.legs = [0, 1, 2, 3].map(() => P.tube(6, 8, { col: (r) => (r === 0 || r === 2 ? M.lo : r === 5 ? M.bone : M.body) }));
    this.stars = [0, 1, 2].map(() => { const s = P.bone(); P.part(s, (mb) => mb.ball(0, 0, 0, 2.6, 2.6, 2.6, 4, [1, 0.82, 0.4]), 1.2); return s; });
    this.finish();
  }
  update(en, time) {
    const P = this.P, st = en.state, b = this.body; this.place(en, time);
    const lower = st === 'windup' ? 5 * en.tele : st === 'charge' ? 4 : 0, tilt = st === 'windup' ? 0.1 * en.tele : st === 'charge' ? 0.07 : st === 'stunned' ? -0.12 : 0;
    b.x = 0; b.y = 30 - lower; b.rz = -tilt;
    P.attach(this.head, b, 30, 6, 0, 0);
    if (st === 'charge') this.mat.userData.u.uGlow.value = 5;
    const ph = en.phase * TAU, mv = Math.abs(en.vx) > 16 && en.grounded, legs = [[-18, 0.3, -1], [16, 3.3, -1], [-22, 3.5, 1], [20, 0.1, 1]];
    for (let i = 0; i < 4; i++) {
      const [hx, off, sd] = legs[i], sw = mv ? Math.sin(ph + off) * 10 : st === 'windup' && hx > 0 && sd > 0 ? Math.sin(en.t * 22) * 7 : 0, lf = mv ? Math.max(0, Math.cos(ph + off)) * 6 : 0, z = sd * 11;
      P.dyn.path(this.legs[i], [{ x: hx, y: 23, z }, { x: hx + sw * 0.32, y: 12.6, z }, { x: hx + sw * 0.4, y: 10, z }, { x: hx + sw * 0.5, y: 7.6, z }, { x: hx + sw, y: lf + 3, z }, { x: hx + sw, y: lf, z }], [6, 4.8, 6, 4.6, 5, 6], [6, 4.8, 6, 4.6, 5, 6], null, true, false);
    }
    for (let i = 0; i < 3; i++) { const s = this.stars[i], a = en.t * 6 + i * 2.1; if (st === 'stunned') { s.x = 30 + Math.cos(a) * 14; s.y = 64 - Math.sin(a) * 5; s.z = Math.sin(a) * 12; s.s = 1; } else { s.s = 0.001; s.x = 0; s.y = 30; s.z = 0; } }
    P.flush();
  }
}

// ---- Scarab: a domed shell on six quick legs, cradling the sphere it is charging -------------------------
class Scarab3D extends Machine {
  constructor(stage) {
    super(stage, { scale: 1, tele: [30, 14, 24] });
    const P = this.P, b = this.body = P.bone(), orb = this.orb = P.bone();
    P.part(b, (mb) => {
      mb.hull([[-22.6, 8, 6.4, 1.5], [-20, 18, 6, 9], [-13, 26.5, 5.6, 14], [-3, 30.5, 5.4, 16.5], [7, 28.5, 5.6, 15.5], [14, 21, 6, 11.5], [18.2, 10, 7, 3]], 12, 2, (i, a) => (a > 2.5 ? M.lo : a < 0.7 ? mul(M.shell, 1.35) : M.shell));
      mb.hull([[-3.2, 30.9, 5.2, 16.9], [-1.6, 30.9, 5.2, 16.9]], 12, 2, M.dark);
      mb.hull([[15, 17, 7, 6], [22, 18, 7, 7], [27, 15, 8, 5.5], [28.6, 12, 9.4, 2]], 8, 2.4, M.body);
      for (const sd of [1, -1]) { mb.pipe([[22, 16, sd * 3], [27, 22, sd * 5], [31.5, 23, sd * 6.4]], [0.9, 0.65, 0.3], 4, M.lo); mb.pipe([[26, 10, sd * 4], [32, 8, sd * 6.5], [36, 9.5, sd * 3.4]], [1.5, 1.2, 0.3], 5, M.bone); } // feelers, mandibles
    });
    P.part(b, (mb) => mb.hull([[-19, 8.6, 6.6, 9.4], [-12, 8.2, 6.2, 14.4], [-3, 8, 6, 16.8], [7, 8.2, 6.2, 15.8], [13.5, 8.6, 6.6, 11.8]], 12, 2, VENT), 0.45);
    P.part(b, (mb) => { for (const sd of [1, -1]) mb.ball(23, 12.4, sd * 5.4, 2.8, 2.8, 2.1, 5, EYE); }, 1);
    P.part(orb, (mb) => mb.ball(0, 0, 0, 10, 10, 10, 8, [1, 0.3, 0.36]), 1.5);
    this.legs = [0, 1, 2, 3, 4, 5].map(() => P.tube(3, 5, { col: () => M.lo }));
    this.finish();
  }
  update(en, time) {
    const P = this.P, st = en.state, b = this.body; this.place(en, time);
    const a = st === 'down' ? Math.PI : st === 'launched' ? -en.t * 10 : 0; // turned over about its middle
    b.rz = a; b.x = 14 * Math.sin(a); b.y = 14 - 14 * Math.cos(a);
    const ph = en.phase * TAU;
    for (let i = 0; i < 6; i++) {
      const k = i % 3, sd = i < 3 ? 1 : -1, lx = -12 + k * 12, sw = Math.sin(ph + k * 2.1 + (sd < 0 ? Math.PI : 0)) * 4;
      const p0 = P.at(b, lx, 9), p1 = P.at(b, lx + (k - 1) * 4 + sw * 0.5, 6), p2 = P.at(b, lx + (k - 1) * 6 + sw, 0.6);
      p0.z = sd * 11; p1.z = sd * 18; p2.z = sd * 17;
      P.dyn.path(this.legs[i], [p0, p1, p2], [1.7, 1.5, 1.1], [1.7, 1.5, 1.1]);
    }
    const o = this.orb;
    if (st === 'roll') { const r = 4 + en.tele * 8, q = P.at(b, 32, r); o.x = q.x; o.y = q.y; o.z = 0; o.s = r / 10; } else { o.x = 20; o.y = 12; o.z = 0; o.s = 0.001; }
    P.flush();
  }
}

export const MACHINES = { hyena: Hyena3D, drone: Drone3D, shrike: Shrike3D, warden: Warden3D, tusker: Tusker3D, scarab: Scarab3D };

// ---- what the machines throw ---------------------------------------------------------------------------
let boltGeo = null, ballGeo = null, ringGeo = null;
export class Shot3D {
  constructor(stage, pr) {
    this.stage = stage; this.ball = !!pr.ball; this.group = new THREE.Group();
    if (!boltGeo) {
      const a = new MB(); a.limb(-12, 0, 0, -5, 0, 0, 0.3, 3.2, 8, [1, 1, 1]); a.limb(-5, 0, 0, 10, 0, 0, 3.2, 0.2, 8, [1, 1, 1]); boltGeo = a.build();
      const c = new MB(); c.ball(0, 0, 0, 11, 11, 11, 8, lin('#2b2a3a')); ballGeo = c.build();
      const r = new MB(); r.torus(0, 0, 0, 11.3, 1.1, 'z', 28, 5, [1, 1, 1]); r.torus(0, 0, 0, 11.3, 1.1, 'x', 28, 5, [1, 1, 1]); ringGeo = r.build();
    }
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    if (this.ball) {
      this.shell = new THREE.Mesh(ballGeo, stage.mats.actor({ rim: 1.2, spec: 1.2, neutral: 0.3 })); this.shell.castShadow = true;
      this.rings = new THREE.Mesh(ringGeo, this.mat); this.group.add(this.shell, this.rings);
    } else { this.core = new THREE.Mesh(boltGeo, this.mat); this.group.add(this.core); }
    this.halo = halo(stage.actors);
    stage.actors.add(this.group);
  }
  update(pr) {
    const c = pr.reflected ? [0.47, 1, 0.94] : this.ball ? [1, 0.35, 0.39] : [1, 0.27, 0.35];
    this.group.position.set(pr.x, -pr.y, 0);
    if (this.ball) {
      this.group.rotation.z = -(pr.rot || 0);
      const blink = pr.life < 1 ? (Math.sin(pr.t * 40) > 0 ? 1 : 0.25) : 1;
      this.mat.color.setRGB(c[0] * 3 * blink, c[1] * 3 * blink, c[2] * 3 * blink);
      setHalo(this.halo, pr.x, -pr.y, 14, 34, c[0] * 0.5, c[1] * 0.5, c[2] * 0.5);
    } else {
      this.group.rotation.z = -Math.atan2(pr.vy, pr.vx);
      this.group.scale.setScalar(pr.reflected ? 1.7 : 1); // turned back, it is larger and brighter than it came
      this.mat.color.setRGB(c[0] * 3.4 + 0.6, c[1] * 3.4 + 0.6, c[2] * 3.4 + 0.6);
      setHalo(this.halo, pr.x, -pr.y, 14, pr.reflected ? 40 : 22, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8);
    }
  }
  dispose() { this.stage.actors.remove(this.group); this.stage.actors.remove(this.halo); this.halo.material.dispose(); this.mat.dispose(); if (this.shell) this.shell.material.dispose(); }
}

// ---- wreckage: what a machine leaves when it comes apart, tumbling as solid pieces ----------------------
let debrisGeo = null;
export class Debris {
  constructor(stage) { this.stage = stage; this.map = new Map(); }
  sync(parts) {
    if (!debrisGeo) {
      const W = [1, 1, 1], mk = (fn) => { const m = new MB(); fn(m); return m.build(); };
      debrisGeo = {
        beak: mk((m) => m.hull([[-44, 9, -10, 7], [0, 5.5, -5.5, 4], [46, -0.4, -1.6, 0.4]], 8, 2.4, W)),
        skull: mk((m) => { m.ball(0, 0, 0, 14, 13, 10, 7, W); for (const sd of [1, -1]) m.ball(3, 2, sd * 9, 3.4, 3.4, 2.4, 4, [0.05, 0.01, 0.02]); }),
        plate: mk((m) => m.prism([[-30, 6], [30, 2], [26, -8], [-30, -6]], -1.8, 1.8, W)),
        strut: mk((m) => m.limb(-26, 0, 0, 26, 0, 0, 2.7, 2.7, 6, W, W, true)),
        neck: mk((m) => m.limb(-24, 0, 0, 24, 0, 0, 5.6, 5.6, 8, W, W, true)),
        shell: mk((m) => m.prism([[-34, -8], [-32, 10], [-20, 21], [4, 24], [22, 18], [32, 6], [34, -6], [12, -1], [-6, -10]], -5, 5, W)),
      };
    }
    const seen = new Set();
    for (const p of parts) {
      if (p.type !== 4) continue;
      seen.add(p);
      let m = this.map.get(p);
      if (!m) { m = new THREE.Mesh(debrisGeo[p.shape] || debrisGeo.shell, new THREE.MeshLambertMaterial({ color: new THREE.Color(p.color), vertexColors: true })); m.castShadow = true; m.userData.z = ((this.map.size * 37) % 30) - 12; m.userData.spin = (this.map.size % 2 ? 1 : -1) * 0.6; this.stage.actors.add(m); this.map.set(p, m); }
      const k = Math.min(1, p.life / 0.5);
      m.position.set(p.x, -p.y, m.userData.z); m.rotation.set(p.rot * m.userData.spin, 0, -p.rot); m.scale.set(p.flip * k, k, k);
    }
    for (const [p, m] of this.map) if (!seen.has(p)) { this.stage.actors.remove(m); m.material.dispose(); this.map.delete(p); }
  }
  clear() { for (const m of this.map.values()) { this.stage.actors.remove(m); m.material.dispose(); } this.map.clear(); }
}

// ---- contact shadows: a soft dark oval under whatever stands or hovers ---------------------------------
export class Blobs {
  constructor(stage, n = 44) {
    const c = makeCanvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.tex = new THREE.CanvasTexture(c);
    const geo = new THREE.PlaneGeometry(2, 2); geo.rotateX(-Math.PI / 2);
    this.list = [];
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, color: 0x0a0410, opacity: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.visible = false; m.renderOrder = 2; m.frustumCulled = false; stage.actors.add(m); this.list.push(m); }
    this.i = 0;
  }
  begin() { this.i = 0; }
  // x, ground y (simulation), half-width, how far the support runs left and right, strength
  add(x, gy, rx, span, k, z = 0, rz = 34) {
    if (this.i >= this.list.length) return;
    const m = this.list[this.i++], l = Math.min(rx, span ? span[0] + 5 : rx), r = Math.min(rx, span ? span[1] + 5 : rx);
    if (l + r < 4) { this.i--; return; }
    m.visible = true; m.position.set(x + (r - l) / 2, -gy + 0.7, z); m.scale.set((l + r) / 2 * 1.2, 1, rz); m.material.opacity = Math.min(0.85, 0.7 * k);
  }
  end() { for (let i = this.i; i < this.list.length; i++) this.list[i].visible = false; }
}
