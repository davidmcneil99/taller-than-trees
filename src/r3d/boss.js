// The Undertaker: a marabou stork built for the Harvest. A hunched body under a ridge of plates, long legs
// that bend the wrong way on pistons, wings of layered blades that fan open with each threat, a bare ringed
// neck with a pouch that glows before it strikes, and a hinged beak as long as the hero is tall. Posed, like
// everything else, from the simulation's own numbers: where the head is, the hit test already agrees.
import * as THREE from '../lib/three.js';
import { Parts } from './dyn.js';
import { lin } from './geo.js';
import { clamp, lerp, TAU } from '../util.js';
import { halo, setHalo, ZM } from './machines.js';

// the same metal as the rest of the Harvest: dark gunmetal, rust plates, pale beak and claws, heat in the joints
const C = { body: lin('#2a2938'), hi: lin('#3f3e52'), top: lin('#5f5d7c'), bone: lin('#efe6d2'), boneLo: lin('#c4b9a2'), pink: lin('#d06a7c'), pinkLo: lin('#9c4258'), dark: lin('#12111a'), rust: lin('#c2642c'), rustLo: lin('#8a4220') };
const EYE = [1.0, 0.16, 0.2], VENT = [0.5, 0.82, 1.0], LEAN = 0.2; // its heat shows arc-blue: the one cold light in a red arena

export class Boss3D {
  constructor(stage) {
    this.stage = stage; const P = this.P = new Parts();
    this.group = new THREE.Group();
    const c = this.c = P.bone(), b = this.body = P.bone(), h = this.head = P.bone(), j = this.jaw = P.bone();
    P.part(b, (mb) => {
      mb.ball(0, 0, 0, 52, 37, 30, 10, (u, v) => (v < 0.42 && Math.cos(u * TAU) > -0.25 ? (v < 0.3 ? C.rustLo : C.rust) : v > 0.78 ? C.top : C.hi)); // a rust plate over the belly
      mb.ball(14, 19, 0, 33, 25, 25, 8, (u, v) => (v > 0.6 ? C.top : C.hi));                          // the hunch over the shoulders
      for (const x of [-14, 22]) mb.hull([[x - 0.9, 38, -34, 31.2], [x + 0.9, 38, -34, 31.2]], 12, 2, C.dark);  // seams between its plates
      mb.torus(34, 21, 0, 12, 3.6, 'x', 16, 6, C.dark);                                               // the collar the neck comes out of
      for (let i = 0; i < 6; i++) { const x = -36 + i * 12, y = 31 + (i > 3 ? 11 - (i - 4) * 4 : i * 1.5); mb.prism([[x - 5, y - 3], [x + 8, y - 1.5], [x + 0.5, y + 13 + (i === 4 ? 5 : 0)]], -2.2, 2.2, C.body); } // a ridge of plates down the back
      for (const sd of [1, -1]) for (const x of [-22, 0]) mb.ball(x, -8, sd * 27.5, 11, 12, 5.5, 5, C.body);                                  // armour over the thighs
    });
    P.part(b, (mb) => { for (const sd of [1, -1]) for (let i = 0; i < 5; i++) mb.box(-12 + i * 6, -2, sd > 0 ? 29.4 : -31, -8.8 + i * 6, 11, sd > 0 ? 31 : -29.4, VENT); }, 0.6);
    P.part(c, (mb) => { // tail: five blades fanned out behind; the roots of the wings
      for (const [z, k] of [[0, 1.2], [5, 1.08], [-5, 1.08], [10, 0.9], [-10, 0.9]]) mb.prism([[-38, 8], [-34, -14], [-34 - 40 * k, -14 - 12 * k], [-38 - 46 * k, 8 - 23 * k]], z - 1.4, z + 1.4, Math.abs(z) === 5 ? C.dark : C.body);
      for (const sd of [1, -1]) mb.ball(-2, 11, sd * 25, 10, 10, 6.5, 5, C.body);
    });
    this.wings = [];
    for (const sd of [1, -1]) {
      for (let i = 0; i < 6; i++) { const w = P.bone(); w.sd = sd; w.i = i; w.k = 1; P.part(w, (mb) => mb.prism([[0, 0], [-66 - i * 8, -8], [-73 - i * 8, -16], [-60 - i * 8, -23], [0, -13]], -1.2, 1.2, i % 2 ? C.dark : C.body)); P.part(w, (mb) => mb.prism([[-6, -12.4], [-60 - i * 8, -21.8], [-60 - i * 8, -23.6], [-6, -14]], -1.5, 1.5, VENT), 0.7); this.wings.push(w); } // each blade lit along its trailing edge
      for (let i = 0; i < 3; i++) { const w = P.bone(); w.sd = sd; w.i = i; w.k = 0.55; w.cov = 1; P.part(w, (mb) => mb.prism([[2, 3], [-34 - i * 5, -3], [-30 - i * 5, -13], [2, -9]], 1.2, 3, i % 2 ? C.hi : C.rust)); this.wings.push(w); } // the short blades that lie over the long ones
    }
    P.part(h, (mb) => {
      mb.hull([[3, 11.4, -1.6, 8.2], [30, 7.4, -1.9, 6], [60, 3.4, -2.2, 3.8], [92, -1.2, -2.4, 0.5]], 8, 2.4, C.bone);    // upper mandible
      mb.ball(0, 0, 0, 18.5, 16, 13, 8, (u, v) => (v > 0.5 && Math.cos(u * TAU) < 0.6 ? C.hi : C.pink));                  // a steel cowl over the bare skull
      mb.hull([[5.6, 13, -13.6, 12.2], [7.4, 13, -13.6, 12.2]], 10, 2, C.dark);                                            // the ring that seats the beak
      mb.prism([[-12, 9], [-2, 12.5], [4, 18], [-9, 20], [-16, 14]], -1.4, 1.4, C.body);                                    // a crest at the back of the skull
      for (const sd of [1, -1]) mb.ball(3.4, 2.4, sd * 11.4, 5.8, 5.8, 2.4, 5, C.dark);                                     // sockets
    });
    P.part(h, (mb) => { for (const sd of [1, -1]) mb.ball(3.8, 2.4, sd * 12.6, 3.9, 3.9, 2.2, 5, EYE); }, 1);
    P.part(j, (mb) => mb.hull([[2, -1.8, -13, 7.4], [30, -2.3, -9.4, 5.4], [60, -2.6, -5.8, 3.3], [90, -2.6, -3.2, 0.5]], 8, 2.4, (i, a) => (a > 2 ? C.boneLo : C.bone))); // lower mandible, hinged at the skull
    this.neck = P.tube(17, 9, { col: (i) => (i % 2 ? C.pink : C.dark) });   // a hose of bare hide between steel rings
    this.legs = [0, 1].map(() => P.tube(7, 8, { col: (r) => (r <= 1 ? C.hi : r === 2 || r === 3 ? C.dark : r >= 5 ? C.boneLo : C.bone) }));
    this.pistons = [0, 1].map(() => P.tube(2, 5, { col: () => C.dark }));
    this.feet = [0, 1].map(() => { const f = P.bone(); P.part(f, (mb) => { mb.limb(0, 3, 0, 20, 1, 0, 3, 0.5, 6, C.boneLo, C.bone); mb.limb(0, 3, 0, 14, 1, 9, 2.4, 0.4, 5, C.boneLo, C.bone); mb.limb(0, 3, 0, 14, 1, -9, 2.4, 0.4, 5, C.boneLo, C.bone); mb.limb(0, 3, 0, -9, 1, 0, 2.2, 0.4, 5, C.boneLo, C.bone); mb.ball(0, 3.4, 0, 3.6, 3.6, 3.6, 4, C.dark); }); return f; });
    const geo = P.build();
    this.mat = stage.mats.actor({ rim: 1.1, far: 0.45, neutral: 0.35, spec: 1.0, glow: 2 });
    this.line = stage.mats.outline(2.0, '#07060c');
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.edge = new THREE.Mesh(geo, this.line); this.edge.frustumCulled = false;
    // the pouch: its own little mesh, so its heat is its own
    this.pouchMat = new THREE.MeshLambertMaterial({ color: new THREE.Color('#d06a7c'), emissive: new THREE.Color(0, 0, 0) });
    this.pouch = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), this.pouchMat); this.pouch.castShadow = true;
    this.group.add(this.mesh, this.edge, this.pouch);
    this.tele = halo(stage.actors); this.heat = halo(stage.actors);
    stage.actors.add(this.group);
  }
  update(en, time) {
    const P = this.P, st = en.state, fS = clamp(en.faceS === undefined ? en.facing : en.faceS, -1, 1);
    this.group.visible = true;
    // facing: the simulation eases faceS from 1 to -1; here that is a real turn, passing beak-first to the camera
    const theta = -LEAN - (Math.PI - 2 * LEAN) * (Math.acos(fS) / Math.PI), lean = en.lean || 0;
    const shake = st === 'dying' ? Math.sin(en.t * 71) * 1.8 : 0;
    this.group.position.set(en.x + shake, -en.y, ZM); this.group.rotation.set(0, theta, -lean, 'YZX');
    const sz = Math.cos(theta) >= 0 ? 1 : -1;
    const cr = (en.crouch || 0) * 36, by = 112 - cr, c = this.c, b = this.body;
    c.x = 0; c.y = by; c.rz = 0; b.x = 0; b.y = by; b.rz = 0.28;
    // wings: the fan sweeps down with a threat, up in rage and in the fall
    const wa = en.wing || 0, wf = en.flare || 0, root = 0.5 + wa * 1.1 - wf * 1.75, spread = 0.11 + wa * 0.15 + wf * 0.1;
    for (const w of this.wings) { w.x = -4; w.y = by + 12; w.z = w.sd * (28.5 + w.i * 1.3 + (w.cov ? 2.4 : 0)); w.rz = root - (w.cov ? 0.1 + w.i * spread * 1.6 : w.i * spread); }
    // legs: knees that bend backwards, a piston behind each shank, three toes and a spur
    const ph = (en.walk || 0) * TAU, mv = Math.abs(en.vx) > 14 && en.grounded, ak = en.airK || 0;
    const legs = [[-8, 0, -1], [10, Math.PI, 1]];
    for (let i = 0; i < 2; i++) {
      const [hx, off, sd] = legs[i], sw = mv ? Math.sin(ph + off) * 22 : 0, lf = mv ? Math.max(0, Math.cos(ph + off)) * 14 : 0;
      const fx = hx + sw - 10 * ak, fy = lerp(lf, 26, ak), hy = by - 16, kx = (hx + fx) / 2 - 20 - cr * 0.3, ky = (hy + fy) / 2 - 4, z = sd * 14;
      const L = (ax, ay, bx, b2, t) => ({ x: ax + (bx - ax) * t, y: ay + (b2 - ay) * t, z });
      P.dyn.path(this.legs[i], [{ x: hx, y: hy + 6, z: sd * 11 }, L(hx, hy, kx, ky, 0.5), L(hx, hy, kx, ky, 0.86), { x: kx, y: ky, z }, L(kx, ky, fx, fy + 4, 0.16), L(kx, ky, fx, fy + 4, 0.6), { x: fx, y: fy + 4, z }], [8.6, 6.6, 5, 7.2, 4.6, 3.8, 4], [8.6, 6.6, 5, 7.2, 4.6, 3.8, 4]);
      P.dyn.path(this.pistons[i], [{ x: hx - 6, y: hy - 4, z: z - sd * 4 }, { x: kx + (fx - kx) * 0.3 - 5, y: ky + (fy - ky) * 0.3, z: z - sd * 4 }], 1.5, 1.5);
      const f = this.feet[i]; f.x = fx; f.y = fy; f.z = z; f.rz = ak * -0.6;
    }
    // neck: a curve from the collar to wherever the simulation has put the head, ribbed like a hose
    const head = en.head || { x: 60, y: -150 }, nbx = 30, nby = by + 22, hx = head.x, hy = -(head.y + cr * 0.4);
    const mx = (nbx + hx) / 2 - 22, my = (nby + hy) / 2 + 10, strike = en.strike || 0, zh = strike * (16 - ZM) * sz; // a strike comes a little towards the camera, so it is seen to land
    const pts = [], rad = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16, u = 1 - t; pts.push({ x: u * u * nbx + 2 * u * t * mx + t * t * hx, y: u * u * nby + 2 * u * t * my + t * t * hy, z: zh * t * t }); rad.push((i % 2 ? 6.6 : 8.8) * (1 - t * 0.14)); }
    P.dyn.path(this.neck, pts, rad, rad, null, false, false);
    const rest = Math.atan2(-(hy - my), hx - mx) * 0.55 + 0.55, ang = lerp(rest, en.pka === undefined ? rest : en.pka, strike);
    const h = this.head; h.x = hx; h.y = hy; h.z = zh; h.rz = -ang;
    // the beak gapes as the threat builds and snaps shut as it lands
    const tele = Math.max(0, en.tele || 0);
    P.attach(this.jaw, h, 2, -1, 0, -(0.05 + 0.3 * tele * (1 - strike) + (st === 'rage' ? 0.34 : 0) + (st === 'dying' ? 0.4 : 0)));
    P.flush();
    // the pouch swells and heats before each attack; past half health it never cools
    const lit2 = en.phase2 && st !== 'dying', k = lit2 ? Math.max(tele, 0.3 + 0.1 * Math.sin(en.age * 9)) : tele, sac = 10 + k * 8;
    this.pouch.position.set(nbx + 13, nby - 12, 0); this.pouch.scale.set(sac * 0.74, sac, sac * 0.74);
    this.pouchMat.emissive.setRGB(1.9 * k, 0.5 * k, 0.4 * k);
    const u = this.mat.userData.u;
    u.uFlash.value = en.flash > 0.4 ? 0.3 : 0;
    u.uGlow.value = st === 'dying' ? (Math.sin(en.t * 37) > en.t * 1.7 - 1 ? 2.2 : 0.15) : 1.6 + 3 * tele;
    // warning light at the head, a furnace light at the pouch
    // the warning glare as it winds up: bright enough to read at a glance, not so bright that it hides the head
    setHalo(this.tele, en.x + fS * hx, -en.y + hy, 20, tele > 0 ? 46 * (0.6 + tele) * 1.2 : 0, 1.05 * tele, 0.28 * tele, 0.3 * tele);
    setHalo(this.heat, en.x + fS * (nbx + 13), -en.y + nby - 12, 20, k > 0.05 ? 42 * k : 0, 1.2 * k, 0.3 * k, 0.2 * k);
  }
  hide() { this.group.visible = false; }
  dispose() { this.stage.actors.remove(this.group); this.stage.actors.remove(this.tele); this.stage.actors.remove(this.heat); this.tele.material.dispose(); this.heat.material.dispose(); this.mesh.geometry.dispose(); this.pouch.geometry.dispose(); this.pouchMat.dispose(); this.mat.dispose(); this.line.dispose(); }
}
