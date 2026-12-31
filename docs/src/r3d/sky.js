// The sky and the far city. The sky is one full-screen pass behind everything: the dusk gradient, the sun or
// moon, stars and drifting cloud bands. The distant skyline is two painted layers standing very far back, so
// they slide against each other and against the real 3D streets as the camera moves.
import * as THREE from '../lib/three.js';
import { SKIES, buildClouds, buildStars, buildFar, buildMid, buildMidStone, buildNear, buildNearStone } from '../backdrop.js';
import { makeCanvas, freeCanvas } from '../util.js';

const SKY_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
const SKY_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D uGrad, uClouds, uStars;
uniform vec2 uSun;       // where the sun stands on screen, 0..1 from the bottom left
uniform vec3 uSunCore, uSunGlow;
uniform float uSunR, uMoon, uAspect, uTime, uScrollX, uShiftY, uStarK;
void main() {
  // v runs from the top of the gradient (0) to its foot (1); the horizon glow sits just above the far rooftops
  float t = clamp(1.0 - vUv.y + uShiftY, 0.0, 1.0);
  vec3 col = texture2D(uGrad, vec2(0.5, 1.0 - t)).rgb;
  // stars thin out towards the horizon
  vec4 st = texture2D(uStars, vec2(vUv.x * uAspect * 0.9 + uScrollX * 0.25, vUv.y * 1.25 - 0.25));
  float tw = 0.75 + 0.25 * sin(uTime * 2.3 + vUv.x * 190.0 + vUv.y * 77.0);
  col += st.rgb * st.a * tw * uStarK * smoothstep(0.42, 0.9, vUv.y);
  // sun or moon: a hard core and a wide soft glow
  vec2 d = (vUv - uSun) * vec2(uAspect, 1.0);
  float r = length(d);
  float glow = exp(-r * 5.5) * 0.55 + exp(-r * 16.0) * 0.6;
  col += uSunGlow * glow * (1.0 - uMoon * 0.45);
  float disc = smoothstep(uSunR, uSunR * 0.86, r);
  if (uMoon > 0.5) { // the moon is a lit ball, not a hole in the sky: darker towards its limb, with its grey seas
    vec2 q = d / uSunR; float rr = clamp(length(q), 0.0, 1.0);
    float sea = smoothstep(0.42, 0.08, length(q - vec2(-0.3, 0.22))) * 0.6 + smoothstep(0.3, 0.06, length(q - vec2(0.2, -0.3))) * 0.55 + smoothstep(0.24, 0.04, length(q - vec2(0.34, 0.3))) * 0.45 + smoothstep(0.16, 0.03, length(q - vec2(-0.1, -0.42))) * 0.4;
    vec3 moon = uSunCore * (0.9 - 0.3 * rr * rr * rr) * (1.0 - 0.3 * clamp(sea, 0.0, 1.0));
    col = mix(col, moon, disc);
  } else col = mix(col, uSunCore, disc);
  // cloud bands drift slowly and slide with the camera
  vec4 c = texture2D(uClouds, vec2(vUv.x * uAspect * 0.42 + uScrollX + uTime * 0.0016, (1.0 - vUv.y) * 1.5 - 0.02));
  col = mix(col, c.rgb, c.a * 0.95 * step(vUv.y, 0.99));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function gradTexture(stops) {
  const c = makeCanvas(4, 256), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256);
  for (const [t, col] of stops) g.addColorStop(t, col);
  x.fillStyle = g; x.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  return tex;
}
function canvasTex(c, repeatX) {
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  return tex;
}

export class Sky3D {
  constructor(stage, biome, seed) {
    this.stage = stage;
    const sky = this.sky = SKIES[biome] || SKIES.clay;
    this.tex = [];
    const t = (x) => { this.tex.push(x); return x; };
    const u = this.u = {
      uGrad: { value: t(gradTexture(sky.stops)) }, uClouds: { value: t(canvasTex(buildClouds(sky, seed), true)) }, uStars: { value: t(canvasTex(buildStars(sky, seed), true)) },
      uSun: { value: new THREE.Vector2(sky.sun.x, 0.5) }, uSunCore: { value: new THREE.Color(sky.sun.core) }, uSunGlow: { value: new THREE.Color(sky.sun.glow) },
      uSunR: { value: 0.05 }, uMoon: { value: sky.sun.moon ? 1 : 0 }, uAspect: { value: 16 / 9 }, uTime: { value: 0 }, uScrollX: { value: 0 }, uShiftY: { value: 0 }, uStarK: { value: sky.stars },
    };
    const mat = this.mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, depthTest: false, depthWrite: false, fog: false });
    const mesh = this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    mesh.frustumCulled = false; mesh.renderOrder = -1000;
    stage.scene.add(mesh);
    // the far city: two painted silhouettes a long way back
    const stone = sky.style === 'stone';
    this.layers = [];
    const haze = new THREE.Color(stage.look.fog);
    const layer = (canvas, par, lift, hazeK) => {
      const tex = t(canvasTex(canvas, true));
      // drawn towards the colour of the haze: the further the layer, the more of the air is in front of it
      const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
      m.onBeforeCompile = (sh) => { sh.uniforms.uHaze = { value: haze }; sh.uniforms.uHazeK = { value: hazeK }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uHaze; uniform float uHazeK;').replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, uHazeK);'); };
      m.customProgramCacheKey = () => 'ttt-farlayer';
      const geo = new THREE.PlaneGeometry(1, 1);
      const mesh2 = new THREE.Mesh(geo, m); mesh2.renderOrder = -900 + this.layers.length * 2; mesh2.frustumCulled = false;
      // the same shape again, drawing nothing but its depth, so the depth of field knows how far away it is
      const dm = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, colorWrite: false, fog: false });
      const depth = new THREE.Mesh(geo, dm); depth.renderOrder = mesh2.renderOrder + 1; depth.frustumCulled = false;
      stage.scene.add(mesh2, depth); this.layers.push({ mesh: mesh2, depth, tex, par, lift, w: canvas.width, h: canvas.height });
    };
    layer(buildFar(sky, seed, 1), 0.05, 0.0, 0.5);
    layer((stone ? buildMidStone : buildMid)(sky, seed, 1.2), 0.13, 0.0, 0.42);
    layer((stone ? buildNearStone : buildNear)(sky, seed, 1.5), 0.27, 0.0, 0.32);
  }
  // cam: centre in simulation units; d: lens distance to the plane of play; viewH, aspect
  update(camX, camY, d, viewH, aspect, time, refY) {
    const u = this.u, s = this.sky;
    u.uAspect.value = aspect; u.uTime.value = time; u.uScrollX.value = camX * 0.00002;
    const lift = (camY - refY) / viewH; // the camera rising shows a little more ground haze, sinking a little more sky
    u.uShiftY.value = 0.1 - lift * 0.05;
    u.uSun.value.set(s.sun.x, 1 - (s.sun.y - 0.1) + lift * 0.05); u.uSunR.value = (s.sun.r / 720) * 1.0;
    this.stage.post.setSun(u.uSun.value.x, u.uSun.value.y, s.sun.moon ? 0.16 : this.stage.lookName === 'boss' ? 0.42 : 0.62); // the shafts of light start where the disc is drawn
    // Each painted layer is a plane parked at the depth where perspective alone gives it its parallax rate:
    // a point at depth z slides across the screen at d / (d - z) of the speed of the plane of play. The strip is
    // fixed in the world there; the plane only follows the camera so that it always fills the view.
    for (const L of this.layers) {
      const z = -d * (1 / L.par - 1), k = 1 / L.par;       // k: how much bigger it must be to look its design size
      const h = viewH * k, tileW = h * (L.w / L.h), planeW = viewH * aspect * k * 1.04;
      L.mesh.scale.set(planeW, h, 1);
      L.tex.repeat.set(planeW / tileW, 1);
      L.tex.offset.set(camX / tileW - L.tex.repeat.x / 2, 0);
      L.mesh.position.set(camX, -refY - L.lift * h, z);
      L.depth.scale.copy(L.mesh.scale); L.depth.position.copy(L.mesh.position);
    }
  }
  dispose() {
    this.stage.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mat.dispose();
    for (const L of this.layers) { this.stage.scene.remove(L.mesh); this.stage.scene.remove(L.depth); L.mesh.geometry.dispose(); L.mesh.material.dispose(); L.depth.material.dispose(); }
    for (const x of this.tex) { const c = x.image; x.dispose(); freeCanvas(c); } // the painted strips are large: give their memory back at once, not whenever the collector gets round to it
  }
}
