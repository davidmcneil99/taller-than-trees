// What happens to the picture after the scene is drawn: lights bloom, the frame is graded and vignetted.
// The scene is rendered into a floating-point target so that lamps, windows and sparks can be brighter than
// white; a small chain of half-size blurs spreads that excess into a glow, and one last pass puts the two
// together. On a slow device the whole chain is skipped and the scene goes straight to the screen.
import * as THREE from '../lib/three.js';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// keep only what is brighter than the knee, softly, while shrinking to half size
const PREFILTER = /* glsl */`
varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uThreshold, uKnee;
vec3 pre(vec3 c) { float br = max(c.r, max(c.g, c.b)); float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee); soft = soft * soft / (4.0 * uKnee + 1e-4); return c * max(soft, br - uThreshold) / max(br, 1e-4); }
void main() {
  // each tap is brought into range before the four are averaged, so one stray pixel cannot light the whole glow
  vec3 c = clamp(texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, -1.0)).rgb, 0.0, 24.0) + clamp(texture2D(tDiffuse, vUv + uTexel * vec2(1.0, -1.0)).rgb, 0.0, 24.0) + clamp(texture2D(tDiffuse, vUv + uTexel * vec2(-1.0, 1.0)).rgb, 0.0, 24.0) + clamp(texture2D(tDiffuse, vUv + uTexel * vec2(1.0, 1.0)).rgb, 0.0, 24.0);
  gl_FragColor = vec4(pre(c * 0.25), 1.0);
}`;
// 13-tap downsample: wide and stable, no shimmering as bright points move
const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uTexel;
void main() {
  vec2 t = uTexel;
  vec3 a = texture2D(tDiffuse, vUv + t * vec2(-2.0, -2.0)).rgb, b = texture2D(tDiffuse, vUv + t * vec2(0.0, -2.0)).rgb, c = texture2D(tDiffuse, vUv + t * vec2(2.0, -2.0)).rgb;
  vec3 d = texture2D(tDiffuse, vUv + t * vec2(-2.0, 0.0)).rgb, e = texture2D(tDiffuse, vUv).rgb, f = texture2D(tDiffuse, vUv + t * vec2(2.0, 0.0)).rgb;
  vec3 g = texture2D(tDiffuse, vUv + t * vec2(-2.0, 2.0)).rgb, h = texture2D(tDiffuse, vUv + t * vec2(0.0, 2.0)).rgb, i = texture2D(tDiffuse, vUv + t * vec2(2.0, 2.0)).rgb;
  vec3 j = texture2D(tDiffuse, vUv + t * vec2(-1.0, -1.0)).rgb, k = texture2D(tDiffuse, vUv + t * vec2(1.0, -1.0)).rgb, l = texture2D(tDiffuse, vUv + t * vec2(-1.0, 1.0)).rgb, m = texture2D(tDiffuse, vUv + t * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 1.0);
}`;
// tent upsample, added to the level above
const UP = /* glsl */`
varying vec2 vUv; uniform sampler2D tDiffuse, tAdd; uniform vec2 uTexel; uniform float uSpread;
void main() {
  vec2 t = uTexel * uSpread;
  vec3 s = texture2D(tDiffuse, vUv + t * vec2(-1.0, -1.0)).rgb + texture2D(tDiffuse, vUv + t * vec2(1.0, -1.0)).rgb + texture2D(tDiffuse, vUv + t * vec2(-1.0, 1.0)).rgb + texture2D(tDiffuse, vUv + t * vec2(1.0, 1.0)).rgb;
  s += 2.0 * (texture2D(tDiffuse, vUv + t * vec2(0.0, -1.0)).rgb + texture2D(tDiffuse, vUv + t * vec2(0.0, 1.0)).rgb + texture2D(tDiffuse, vUv + t * vec2(-1.0, 0.0)).rgb + texture2D(tDiffuse, vUv + t * vec2(1.0, 0.0)).rgb);
  s += 4.0 * texture2D(tDiffuse, vUv).rgb;
  gl_FragColor = vec4(s / 16.0 + texture2D(tAdd, vUv).rgb, 1.0);
}`;
// Depth of field. How far out of focus a point is, from its depth: the plane of play and the first houses are
// sharp, the streets behind soften, the far city and the sky are softest.
const COC = /* glsl */`
uniform sampler2D tDepth; uniform float uNear, uFar, uFocus, uDofA, uDofB, uDofSky, uDofFg;
float cocAt(vec2 uv) {
  float z = texture2D(tDepth, uv).x;
  if (z >= 0.999995) return uDofSky;
  float d = uNear * uFar / (uFar - z * (uFar - uNear));
  // behind the plane of play it softens with distance; whatever stands between the lens and the play is soft too
  return max(smoothstep(uDofA, uDofB, d - uFocus), smoothstep(70.0, 210.0, uFocus - d) * uDofFg);
}`;
// Half-size copy of the scene in which every sample is weighted by how blurred it should be, so that sharp
// things (the hero, the street) leave nothing of themselves in the blur behind them.
const DOF_DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uTexel;
` + COC + `
void main() {
  vec4 acc = vec4(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 uv = vUv + uTexel * vec2(float(i), float(j)) * 1.5; float w = cocAt(uv) + 0.002;
    acc += vec4(min(texture2D(tDiffuse, uv).rgb, vec3(6.0)) * w, w);
  }
  gl_FragColor = acc / 9.0;
}`;
const DOF_BLUR = /* glsl */`
varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uTexel;
void main() {
  vec2 t = uTexel;
  vec4 s = texture2D(tDiffuse, vUv) * 0.25 + (texture2D(tDiffuse, vUv + t * vec2(-1.5, -1.5)) + texture2D(tDiffuse, vUv + t * vec2(1.5, -1.5)) + texture2D(tDiffuse, vUv + t * vec2(-1.5, 1.5)) + texture2D(tDiffuse, vUv + t * vec2(1.5, 1.5))) * 0.1875;
  gl_FragColor = s;
}`;
// Shafts of light: wherever bright sky near the sun shows between buildings, its light is dragged out towards
// the viewer along lines from the sun. Done at half size, with the steps jittered so no banding shows.
const RAYS = /* glsl */`
varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform vec2 uSun; uniform float uAspect, uReach;
void main() {
  const int N = 28;
  vec2 dir = (uSun - vUv) * (uReach / float(N));
  float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  vec2 uv = vUv + dir * jit; float w = 1.0; vec3 acc = vec3(0.0);
  for (int i = 0; i < N; i++) {
    float open = step(0.999995, texture2D(tDepth, uv).x);                         // only sky is a source
    float near = smoothstep(0.62, 0.05, length((uv - uSun) * vec2(uAspect, 1.0))); // and only the sky round the sun
    acc += max(texture2D(tDiffuse, uv).rgb - 0.35, 0.0) * (open * near * w);
    w *= 0.955; uv += dir;
  }
  gl_FragColor = vec4(acc / float(N), 1.0);
}`;
// scene plus glow, a soft shoulder so nothing clips hard, a little contrast and saturation, a vignette
const FINAL = /* glsl */`
varying vec2 vUv; uniform sampler2D tDiffuse, tBloom, tDofA, tDofB, tRays; uniform float uBloom, uVignette, uSat, uContrast, uExposure, uDof, uRays; uniform vec3 uLift, uTint;
` + COC + `
vec3 shoulder(vec3 c) { vec3 x = max(c - 0.82, 0.0); return min(c, vec3(0.82)) + 0.18 * (1.0 - exp(-x / 0.18)); }
void main() {
  vec3 c = max(texture2D(tDiffuse, vUv).rgb, 0.0);
  if (uDof > 0.5) {
    float coc = cocAt(vUv);
    vec4 b1 = texture2D(tDofA, vUv), b2 = texture2D(tDofB, vUv);
    vec3 soft = mix(b1.rgb / max(b1.a, 1e-4), b2.rgb / max(b2.a, 1e-4), smoothstep(0.45, 1.0, coc));
    c = mix(c, soft, smoothstep(0.0, 0.45, coc));
  }
  c += texture2D(tRays, vUv).rgb * (uRays * (1.0 - 0.88 * step(0.999995, texture2D(tDepth, vUv).x))); // shafts fall across the city; the sky itself is left alone
  c *= uExposure;
  vec3 b = texture2D(tBloom, vUv).rgb;
  c += b * uBloom;
  // to display space first: the grade is judged by eye, so it works on what the eye will see
  c = max(c, 0.0); c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c = shoulder(c);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, uSat);
  c = (c - 0.5) * uContrast + 0.5;
  c = c * uTint + uLift * (1.0 - c);
  vec2 q = vUv - 0.5; float v = smoothstep(0.42, 0.98, length(q * vec2(1.0, 0.84)));
  c *= 1.0 - v * uVignette;
  // a breath of noise breaks up banding in the sky's long gradients
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(clamp(c + (n - 0.5) / 255.0, 0.0, 1.0), 1.0);
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    const gl = renderer.getContext();
    this.float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.type = this.float ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); this.quad.frustumCulled = false;
    this.pass = new THREE.Scene(); this.pass.add(this.quad);
    const mk = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    this.mPre = mk(PREFILTER, { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.0 }, uKnee: { value: 0.4 } });
    this.mDown = mk(DOWN, { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.mUp = mk(UP, { tDiffuse: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() }, uSpread: { value: 1 } });
    this.dofU = { tDepth: { value: null }, uNear: { value: 70 }, uFar: { value: 28000 }, uFocus: { value: 1270 }, uDofA: { value: 150 }, uDofB: { value: 1100 }, uDofSky: { value: 0.42 }, uDofFg: { value: 0.85 } };
    this.mDofDown = mk(DOF_DOWN, { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, ...this.dofU });
    this.mDofBlur = mk(DOF_BLUR, { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.mRays = mk(RAYS, { tDiffuse: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2(0.8, 0.6) }, uAspect: { value: 1.78 }, uReach: { value: 0.9 } });
    this.raysOn = true; this.raysK = 0.9; this.rays = null;
    this.mFinal = mk(FINAL, { tRays: { value: null }, uRays: { value: 0 }, tDofA: { value: null }, tDofB: { value: null }, uDof: { value: 0 }, ...this.dofU, tDiffuse: { value: null }, tBloom: { value: null }, uBloom: { value: 0.75 }, uVignette: { value: 0.38 }, uSat: { value: 1.06 }, uContrast: { value: 1.04 }, uExposure: { value: 1 }, uLift: { value: new THREE.Color(0, 0, 0) }, uTint: { value: new THREE.Color(1, 1, 1) } });
    this.levels = 5; this.w = 0; this.h = 0; this.samples = 4; this.enabled = true; this.bloomOn = true; this.dofOn = true; this.dof = [];
    this.scene = null; this.down = []; this.up = [];
  }
  setSize(w, h, samples = 4) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    if (w === this.w && h === this.h && samples === this.samples && this.scene) return;
    this.disposeTargets();
    this.w = w; this.h = h; this.samples = samples;
    const depth = new THREE.DepthTexture(w, h); depth.minFilter = depth.magFilter = THREE.NearestFilter;
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: this.type, samples, depthBuffer: true, depthTexture: depth, colorSpace: THREE.LinearSRGBColorSpace });
    this.rays = new THREE.WebGLRenderTarget(Math.max(2, Math.round(w / 2)), Math.max(2, Math.round(h / 2)), { type: this.type, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace });
    for (const k of [2, 4]) this.dof.push(new THREE.WebGLRenderTarget(Math.max(2, Math.round(w / k)), Math.max(2, Math.round(h / k)), { type: this.type, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace }));
    let cw = w, ch = h;
    for (let i = 0; i < this.levels; i++) {
      cw = Math.max(2, cw >> 1); ch = Math.max(2, ch >> 1);
      const o = { type: this.type, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace };
      this.down.push(new THREE.WebGLRenderTarget(cw, ch, o)); this.up.push(new THREE.WebGLRenderTarget(cw, ch, o));
    }
  }
  blit(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.pass, this.cam); }
  render(scene, camera) {
    const r = this.r;
    if (!this.enabled || !this.scene) { r.setRenderTarget(null); r.render(scene, camera); return; }
    r.setRenderTarget(this.scene); r.render(scene, camera);
    const fu = this.mFinal.uniforms;
    fu.uDof.value = this.dofOn ? 1 : 0;
    fu.uRays.value = this.raysOn ? this.raysK : 0;
    if (this.raysOn && this.raysK > 0) { const ru = this.mRays.uniforms; ru.tDiffuse.value = this.scene.texture; ru.tDepth.value = this.scene.depthTexture; ru.uAspect.value = this.scene.width / this.scene.height; this.blit(this.mRays, this.rays); fu.tRays.value = this.rays.texture; }
    if (this.dofOn) {
      this.dofU.tDepth.value = this.scene.depthTexture; this.mDofDown.uniforms.tDepth.value = this.scene.depthTexture; fu.tDepth.value = this.scene.depthTexture;
      const md = this.mDofDown.uniforms; md.tDiffuse.value = this.scene.texture; md.uTexel.value.set(1 / this.scene.width, 1 / this.scene.height);
      this.blit(this.mDofDown, this.dof[0]);
      const mb2 = this.mDofBlur.uniforms; mb2.tDiffuse.value = this.dof[0].texture; mb2.uTexel.value.set(1 / this.dof[0].width, 1 / this.dof[0].height);
      this.blit(this.mDofBlur, this.dof[1]);
      fu.tDofA.value = this.dof[0].texture; fu.tDofB.value = this.dof[1].texture;
    }
    if (!this.bloomOn) { fu.tDiffuse.value = this.scene.texture; fu.tBloom.value = null; const keep = fu.uBloom.value; fu.uBloom.value = 0; this.blit(this.mFinal, null); fu.uBloom.value = keep; return; }
    // down: prefilter into the first level, then halve again and again
    let src = this.scene;
    for (let i = 0; i < this.levels; i++) {
      const m = i === 0 ? this.mPre : this.mDown, dst = this.down[i];
      m.uniforms.tDiffuse.value = src.texture; m.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this.blit(m, dst); src = dst;
    }
    // up: each level blurred back up and added to the one above it
    let acc = this.down[this.levels - 1];
    for (let i = this.levels - 2; i >= 0; i--) {
      const dst = this.up[i], m = this.mUp;
      m.uniforms.tDiffuse.value = acc.texture; m.uniforms.tAdd.value = this.down[i].texture; m.uniforms.uTexel.value.set(1 / acc.width, 1 / acc.height);
      this.blit(m, dst); acc = dst;
    }
    const f = this.mFinal.uniforms; f.tDiffuse.value = this.scene.texture; f.tBloom.value = acc.texture;
    this.blit(this.mFinal, null);
  }
  // where the lens is focused, and the planes it was projected with
  // badly hurt (0..1): the colour drains out of the picture and its edges darken
  setLow(k) { const f = this.mFinal.uniforms; f.uSat.value = 1.06 * (1 - 0.5 * k); f.uVignette.value = 0.38 + 0.26 * k; }
  setCamera(near, far, focus) { for (const u of [this.mDofDown.uniforms, this.mFinal.uniforms]) { u.uNear.value = near; u.uFar.value = far; u.uFocus.value = focus; } }
  // where the sun or moon stands on screen (0..1 from the bottom left) and how strongly its shafts show
  setSun(x, y, k) { this.mRays.uniforms.uSun.value.set(x, y); this.raysK = k; }
  // the foreground blur is switched off while something that must stay sharp stands near the lens (the title's giraffe)
  setForeground(k) { this.mDofDown.uniforms.uDofFg.value = k; this.mFinal.uniforms.uDofFg.value = k; }
  disposeTargets() {
    if (this.scene) this.scene.dispose();
    if (this.scene && this.scene.depthTexture) this.scene.depthTexture.dispose();
    for (const t of this.down) t.dispose(); for (const t of this.up) t.dispose(); for (const t of this.dof) t.dispose();
    if (this.rays) { this.rays.dispose(); this.rays = null; }
    this.down.length = 0; this.up.length = 0; this.dof.length = 0; this.scene = null;
  }
  dispose() { this.disposeTargets(); for (const m of [this.mPre, this.mDown, this.mUp, this.mFinal, this.mDofDown, this.mDofBlur, this.mRays]) m.dispose(); this.quad.geometry.dispose(); }
}
