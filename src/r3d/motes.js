// The air itself: dust in the low sun, cold motes at night, embers over the arena. A few hundred points that
// live in a box around the camera and wrap as it moves, so they are everywhere and cost almost nothing. Being
// at many depths, they slide past each other as the camera travels, which is most of what makes them read as air.
import * as THREE from '../lib/three.js';

const VERT = /* glsl */`
attribute vec4 aSeed;
uniform float uTime, uRise, uSize, uPx;
uniform vec3 uBox, uCam;
varying float vA;
void main() {
  vec3 p = position * uBox;
  // a slow wander, a steady drift, and for embers a climb
  p.x += uTime * (6.0 + aSeed.x * 10.0) + sin(uTime * (0.3 + aSeed.y) + aSeed.z * 40.0) * 14.0;
  p.y += uTime * uRise * (0.5 + aSeed.y) + sin(uTime * (0.4 + aSeed.x * 0.6) + aSeed.w * 40.0) * 10.0;
  p.z += sin(uTime * 0.23 + aSeed.x * 30.0) * 20.0;
  // wrap into the box that travels with the camera
  vec3 q = p - uCam;
  q.xy = mod(q.xy + uBox.xy * 0.5, uBox.xy) - uBox.xy * 0.5;
  vec3 w = vec3(uCam.xy + q.xy, -uBox.z * 0.82 + mod(p.z, uBox.z));
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.55 + 0.45 * sin(uTime * (1.5 + aSeed.w * 3.0) + aSeed.z * 60.0);
  vA = tw * (0.35 + 0.65 * aSeed.y) * smoothstep(60.0, 220.0, -mv.z);
  gl_PointSize = uSize * (0.5 + aSeed.x) * uPx * (1200.0 / -mv.z);
}`;
const FRAG = /* glsl */`
uniform vec3 uCol;
varying float vA;
void main() {
  vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0;
  float a = smoothstep(1.0, 0.0, r); a *= a;
  gl_FragColor = vec4(uCol * a * vA, 1.0);
}`;
const LOOK = {
  clay: { col: [1.5, 0.85, 0.42], rise: 2, size: 3.0, n: 260 },
  stone: { col: [0.7, 1.0, 1.5], rise: 1, size: 2.6, n: 200 },
  boss: { col: [2.4, 0.8, 0.25], rise: 26, size: 3.2, n: 300 },
};
export class Motes3D {
  constructor(stage, look) {
    this.stage = stage; const L = LOOK[look] || LOOK.clay, n = L.n, pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
    let s = 12345; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < n; i++) { pos[i * 3] = rnd() - 0.5; pos[i * 3 + 1] = rnd() - 0.5; pos[i * 3 + 2] = rnd(); seed[i * 4] = rnd(); seed[i * 4 + 1] = rnd(); seed[i * 4 + 2] = rnd(); seed[i * 4 + 3] = rnd(); }
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    this.u = { uTime: { value: 0 }, uRise: { value: L.rise }, uSize: { value: L.size }, uPx: { value: 1 }, uBox: { value: new THREE.Vector3(2600, 1300, 1000) }, uCam: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color(L.col[0], L.col[1], L.col[2]) } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 15;
    stage.scene.add(this.points);
  }
  update(time, cx, cy, viewH, pxPerUnit) { this.u.uTime.value = time; this.u.uCam.value.set(cx, -cy, 0); this.u.uPx.value = pxPerUnit; }
  dispose() { this.stage.scene.remove(this.points); this.geo.dispose(); this.mat.dispose(); }
}
