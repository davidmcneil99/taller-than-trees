// The life of the city behind the line of play: airships riding the evening air, birds going home in strings,
// kitchen smoke standing over the far roofs, carrion birds wheeling over the arena. Nothing here can be touched;
// it is there so that the background is a place and not a picture. Everything wraps round the camera, so there is
// always something in the sky wherever the hero stands.
import * as THREE from '../lib/three.js';
import { MB, lin, mixLin } from './geo.js';
import { RNG, TAU } from '../util.js';

const hdr = (c, k) => { const l = lin(c); return [l[0] * k, l[1] * k, l[2] * k]; };
const wrap = (v, r) => ((v % (2 * r)) + 3 * r) % (2 * r) - r;

// ---- birds: every bird is a shallow V whose tips beat; a whole flock is one mesh and one draw
const BIRD_V = /* glsl */`
attribute vec3 aOff; attribute vec3 aWing; // aWing: x along the span (-1 or 1 at a tip, 0 at the body), y the body point's own height, z the bird's phase
uniform float uTime, uSize, uBeat, uOrbit;
#include <fog_pars_vertex>
void main() {
  vec3 c = aOff;
  // wheeling: each bird on its own slow circle, seen edge-on so it slides across and back, nearer and further
  if (uOrbit > 0.0) { float th = uTime * (0.16 + 0.05 * fract(aWing.z * 3.7)) + aWing.z * 6.283; float r = uOrbit * (0.55 + 0.45 * fract(aWing.z * 7.3)); c += vec3(cos(th) * r, sin(th * 2.0 + aWing.z) * 14.0, sin(th) * r * 0.8); }
  float glide = uOrbit > 0.0 ? 0.35 : 1.0;
  float beat = sin(uTime * uBeat * (0.85 + 0.3 * fract(aWing.z * 5.1)) + aWing.z * 40.0);
  float tip = abs(aWing.x);
  vec3 p = c + vec3(aWing.x * uSize, mix(aWing.y, 0.12 + 0.62 * beat * glide, tip) * uSize, 0.0);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const BIRD_F = /* glsl */`
uniform vec3 uCol;
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vec4(uCol, 1.0);
  #include <fog_fragment>
}`;
function flock(n, rng, spread, size, col, o = {}) {
  const pos = [], off = [], wing = [], idx = [];
  for (let i = 0; i < n; i++) {
    // a ragged string: each a little behind and to one side of the last
    const ox = o.orbit ? rng.range(-spread, spread) : -i * spread * 0.32 + rng.range(-10, 10), oy = o.orbit ? rng.range(-spread * 0.3, spread * 0.3) : (i % 2 ? 1 : -1) * i * spread * 0.09 + rng.range(-8, 8), oz = rng.range(-40, 40), ph = rng.next();
    const b = pos.length / 3;
    // four points: the two wing tips, and the top and bottom of the body between them: a filled chevron
    for (const [wx, wy] of [[-1, 0], [0, 0.14], [0, -0.22], [1, 0]]) { pos.push(0, 0, 0); off.push(ox, oy, oz); wing.push(wx, wy, ph); }
    idx.push(b, b + 2, b + 1, b + 3, b + 1, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 3)); g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 3)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uSize: { value: size }, uBeat: { value: o.beat || 7 }, uOrbit: { value: o.orbit || 0 }, uCol: { value: new THREE.Color(col[0], col[1], col[2]) } }]), vertexShader: BIRD_V, fragmentShader: BIRD_F, fog: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  return mesh;
}

// ---- smoke: a column of soft puffs that rise, lean with the wind, swell and thin out; one mesh a column
const SMOKE_V = /* glsl */`
attribute vec2 aCorner; attribute float aK;
uniform float uTime, uH, uW, uLean, uRate;
varying vec2 vC; varying float vA;
#include <fog_pars_vertex>
void main() {
  float u = fract(uTime * uRate + aK);
  float s = uW * (0.35 + 1.5 * u);
  vec3 p = position + vec3(uLean * u * u * uH + sin(u * 9.0 + aK * 20.0) * uW * 0.3, u * uH, 0.0) + vec3(aCorner * s, 0.0);
  vC = aCorner; vA = sin(3.14159 * pow(u, 0.7)) * (1.0 - u * 0.5);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const SMOKE_F = /* glsl */`
uniform vec3 uCol; uniform float uA; varying vec2 vC; varying float vA;
#include <fog_pars_fragment>
void main() {
  float r = length(vC); float a = smoothstep(1.0, 0.25, r) * vA * uA;
  gl_FragColor = vec4(uCol * (0.8 + 0.3 * vC.y), a);
  #include <fog_fragment>
}`;
function plume(x, y, z, h, w, col, a, lean, rate, phase) {
  const N = 14, pos = [], cor = [], k = [], idx = [];
  for (let i = 0; i < N; i++) { const b = i * 4; for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, z); cor.push(c[0], c[1]); k.push(i / N + phase); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aCorner', new THREE.Float32BufferAttribute(cor, 2)); g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 1)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uH: { value: h }, uW: { value: w }, uLean: { value: lean }, uRate: { value: rate }, uA: { value: a }, uCol: { value: new THREE.Color(col[0], col[1], col[2]) } }]), vertexShader: SMOKE_V, fragmentShader: SMOKE_F, fog: true, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4;
  return mesh;
}

// ---- an airship: a long hull with painted bands, a gondola slung under it, fins, a lit cabin and a lamp fore and aft
function airshipGeo(p, b, rng) {
  const dk = (c, k) => { const l = lin(c); return [l[0] * k, l[1] * k, l[2] * k]; };
  const mb = new MB(), bands = [dk(p.houses[2 % p.houses.length], 0.55), dk(p.trim, 0.8), dk(p.houses[0], 0.5), dk(p.lip, 0.7)], dark = lin(p.houseLow), wood = lin(p.wood);
  const st = []; for (let i = 0; i <= 12; i++) { const t = i / 12, x = -110 + 220 * t, r = 30 * Math.pow(Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, t * 0.94 + 0.03))), 0.62); st.push([x, r, -r, r]); }
  mb.hull(st, 12, 2, (i) => (i === 5 || i === 8 ? bands[1] : i === 6 || i === 7 ? bands[0] : i < 2 || i > 10 ? dark : bands[i % 2 ? 2 : 3]));
  mb.box(-34, -46, -9, 30, -33, 9, wood, { top: dark });                                   // gondola
  for (const x of [-24, 20]) mb.limb(x, -33, 0, x * 0.8, -24, 0, 1.2, 1.2, 4, dark);       // its hangers
  for (const [ny, nz] of [[1, 0], [-0.5, 0.86], [-0.5, -0.86]]) mb.quad([-78, ny * 14, nz * 14], [-116, ny * 40, nz * 40], [-124, ny * 36, nz * 36], [-102, ny * 10, nz * 10], [nz, 0, -ny], bands[1], null, bands[0], bands[0], bands[1]); // tail fins
  const geo = mb.build(), g = new MB();
  for (let i = 0; i < 5; i++) g.box(-28 + i * 11.5, -42, 9.2, -21 + i * 11.5, -37, 9.6, hdr(b.windowLit, 4)); // cabin lights
  g.ball(112, 0, 0, 3.4, 3.4, 3.4, 4, hdr(b.tech, 5)); g.ball(-126, 30, 0, 3, 3, 3, 4, hdr('#ff5a4e', 5));
  return [geo, g.build()];
}

export class Life3D {
  constructor(stage, lvl, world) {
    this.stage = stage; this.group = new THREE.Group(); this.items = []; this.mats = []; this.geos = [];
    const rng = new RNG(lvl.seed * 13 + 5), look = stage.lookName, p = world.p, b = world.b, boss = lvl.biome === 'boss', stone = lvl.biome === 'stone';
    const gy = -lvl.start.y; // the street where the district begins: heights are reckoned from it
    this.gy = gy;
    // ---- airships (none over the arena: that sky belongs to the carrion birds)
    if (!boss) {
      const [hull, lights] = airshipGeo(p, b, rng); this.geos.push(hull, lights);
      const n = stone ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const g = new THREE.Group(), z = [-430, -1500, -2500][i], s = [0.9, 1.5, 2.3][i];
        const a = new THREE.Mesh(hull, stage.mats.lit.plain), l = new THREE.Mesh(lights, stage.mats.glow); a.frustumCulled = false; l.frustumCulled = false;
        g.add(a, l); g.scale.setScalar(s); g.position.set(0, 0, z); this.group.add(g);
        this.items.push({ obj: g, z, x0: rng.range(-1500, 1500), v: (rng.chance(0.5) ? 1 : -1) * rng.range(10, 22), up: [262, 250, 150][i] + rng.range(-10, 40), range: 1500 + i * 800, bob: rng.range(0, 6), face: true });
      }
    }
    // ---- birds: strings going home at dusk and by night; over the arena, vultures on the wheel
    const mid = lvl.pxW / 2;
    if (boss) for (let i = 0; i < 2; i++) { const m = flock(6, rng, 260, 32, [0.03, 0.012, 0.012], { orbit: 300, beat: 2.2 }); this.add(m, { x0: mid + (i ? 520 : -460), v: 0, up: 86 + i * 44, z: -240 - i * 170, range: 0, fixed: true }); }
    else for (let i = 0; i < 5; i++) { const m = flock(rng.int(5, 9), rng, 110, stone ? 15 : 16, stone ? [0.02, 0.03, 0.05] : [0.05, 0.02, 0.04], { beat: rng.range(6, 9) }); this.add(m, { x0: rng.range(-1500, 1500), v: (i % 2 ? -1 : 1) * rng.range(52, 84), up: 90 + rng.range(0, 190), z: -230 - (i % 3) * 230, range: 1500, flip: true }); }
    // ---- smoke over the far roofs
    const col = boss ? [0.09, 0.03, 0.03] : stone ? [0.3, 0.4, 0.56] : [0.9, 0.56, 0.5];
    const smokes = (world.smokes || []).slice();
    if (boss) for (const [dx, z] of [[-820, -420], [-180, -640], [600, -480], [1180, -700]]) smokes.push({ x: mid + dx, y: gy + 60, z, h: 640, w: 58 }); // the city still burning behind the arena
    for (const s of smokes) { const m = plume(s.x, s.y, s.z, s.h || 300, s.w || 22, col, boss ? 0.72 : 0.46, 0.16 + rng.range(-0.05, 0.08), rng.range(0.035, 0.06), rng.next()); this.group.add(m); this.items.push({ obj: m, mat: m.material, still: true }); this.mats.push(m.material); this.geos.push(m.geometry); }
    stage.world.add(this.group);
  }
  add(mesh, o) { mesh.position.z = o.z; this.group.add(mesh); this.items.push({ obj: mesh, mat: mesh.material, ...o }); this.mats.push(mesh.material); this.geos.push(mesh.geometry); }
  // Far things are set by how high over the eye line they should appear, so they are in the sky wherever the hero
  // has climbed to; the reference follows the camera slowly, as a far thing would seem to.
  update(time, camX, camY, d, dt = 0.016) {
    const eye = -camY; this.yRef = this.yRef === undefined ? eye : this.yRef + (eye - this.yRef) * Math.min(1, dt * 0.35);
    for (const it of this.items) {
      if (it.mat) it.mat.uniforms.uTime.value = time;
      if (it.still) continue;
      it.obj.position.x = it.fixed ? it.x0 : camX + wrap(it.x0 + it.v * time - camX, it.range); it.obj.position.y = this.yRef + it.up * (d - it.z) / d + (it.bob ? Math.sin(time * 0.4 + it.bob) * 9 : 0);
      if (it.face) it.obj.rotation.y = it.v > 0 ? 0 : Math.PI;
      if (it.flip) it.obj.scale.x = it.v > 0 ? 1 : -1;
    }
  }
  dispose() { this.stage.world.remove(this.group); for (const m of this.mats) m.dispose(); for (const g of this.geos) g.dispose(); }
}
