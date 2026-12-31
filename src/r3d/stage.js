// The 3D stage: renderer, camera, the light of each district and the picture's finishing pass.
// The camera looks straight down the z axis at the plane of play (z = 0), with no tilt, so verticals stay
// vertical and what the simulation calls (x, y) lands on exactly the same pixel as it did in the 2D game.
// Depth comes from perspective alone: things behind the plane move less, things in front move more.
import * as THREE from '../lib/three.js';
import { Post } from './post.js';
import { SKIES } from '../backdrop.js';

export const FOV = 30; // vertical field of view in degrees: long enough to keep faces flat, short enough for parallax

// Light of each district. Colours are authored in sRGB; an intensity of 1 lights a white surface to white.
// The sun stands low, to the right and a little behind the street: it rims everything, fires the roofs and the
// right-hand walls, and throws long shadows to the left. The faces turned to the camera live on sky light.
export const LOOKS = {
  clay: {
    fog: '#8a416c', fogNear: 40, fogFar: 2500,
    hemiSky: '#a9b2f5', hemiGround: '#9a7078', hemi: 1.05,
    key: '#ffab66', keyI: 2.1, sunDir: [0.88, 0.38, 0.16],
    fill: '#aab8ff', fillI: 0.25, fillDir: [-0.45, 0.45, 0.8],
    exposure: 1.0, bloom: 0.8, lamp: '#ffb866', lampI: 2.2,
  },
  stone: {
    fog: '#1d3d5c', fogNear: 40, fogFar: 2300,
    hemiSky: '#7f9be0', hemiGround: '#3a4a70', hemi: 0.78,
    key: '#b9d4ff', keyI: 1.25, sunDir: [0.78, 0.6, 0.18],
    fill: '#7f98e0', fillI: 0.22, fillDir: [-0.45, 0.45, 0.8],
    exposure: 1.05, bloom: 0.9, lamp: '#ff9c4c', lampI: 3.4,
  },
  boss: {
    fog: '#6e2420', fogNear: -10, fogFar: 1700, rimA: '#cfe6ff', // haze close behind the fight, and a cold edge on the fighters: they come off the red
    hemiSky: '#c08a98', hemiGround: '#8a4a40', hemi: 0.92,
    key: '#ff8a48', keyI: 2.1, sunDir: [0.88, 0.34, 0.14],
    fill: '#c898b0', fillI: 0.22, fillDir: [-0.45, 0.45, 0.8],
    exposure: 1.0, bloom: 0.85, lamp: '#ff9a5a', lampI: 3.0,
  },
};
const N_LAMPS = 6;
// picture quality: 0 best. Shadow map size, anti-aliasing samples, bloom, and the cap on pixel density.
export const TIERS = [
  { shadow: 2048, samples: 4, bloom: true, dof: true, dpr: 2 },
  { shadow: 1024, samples: 2, bloom: true, dof: true, dpr: 1.5 },
  { shadow: 0, samples: 0, bloom: true, dof: false, dpr: 1 },
];

const vR = new THREE.Vector3(), vU = new THREE.Vector3(), vD = new THREE.Vector3(), vT = new THREE.Vector3();

export class Stage3D {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    this.post = new Post(r);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 30, 14000);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    this.key = new THREE.DirectionalLight(0xffffff, 1);
    this.fill = new THREE.DirectionalLight(0xffffff, 0.5);
    this.key.castShadow = true;
    const sh = this.key.shadow; sh.mapSize.set(2048, 2048); sh.bias = -0.0009; sh.normalBias = 1.4;
    this.scene.add(this.hemi, this.key, this.key.target, this.fill, this.fill.target);
    // a fixed pool of lamp lights, handed each frame to the lamps nearest the middle of the picture: bright close
    // to the lamp and dying away across a couple of body lengths
    this.lamps = [];
    for (let i = 0; i < N_LAMPS; i++) { const p = new THREE.PointLight(0xffffff, 0, 300, 1.35); p.position.set(0, -1e5, 0); this.scene.add(p); this.lamps.push(p); }
    this.lampList = [];
    this.world = new THREE.Group(); this.scene.add(this.world);   // the level: rebuilt for each district
    this.actors = new THREE.Group(); this.scene.add(this.actors); // hero, machines, loot
    this.w = 1; this.h = 1; this.dpr = 1; this.tier = 0; this.d = 1200; this.time = 0;
    this.mats = null; this.look = LOOKS.clay; this.lookName = 'clay';
  }
  setLook(name) {
    const L = this.look = LOOKS[name] || LOOKS.clay; this.lookName = LOOKS[name] ? name : 'clay';
    const sky = SKIES[this.lookName];
    this.scene.background = new THREE.Color(sky.stops[2][1]);
    this.scene.fog = new THREE.Fog(new THREE.Color(L.fog), L.fogNear, L.fogFar);
    // the engine's diffuse term divides by pi; multiplying it back in keeps the numbers above readable
    this.hemi.color.set(L.hemiSky); this.hemi.groundColor.set(L.hemiGround); this.hemi.intensity = L.hemi * Math.PI;
    this.key.color.set(L.key); this.key.intensity = L.keyI * Math.PI;
    this.fill.color.set(L.fill); this.fill.intensity = L.fillI * Math.PI;
    for (const p of this.lamps) p.color.set(L.lamp);
    const f = this.post.mFinal.uniforms; f.uExposure.value = L.exposure; f.uBloom.value = L.bloom;
    if (this.mats) this.mats.setLook(L, sky);
  }
  setTier(t) {
    this.tier = Math.max(0, Math.min(TIERS.length - 1, t));
    const T = TIERS[this.tier];
    this.key.castShadow = T.shadow > 0;
    if (T.shadow && this.key.shadow.mapSize.x !== T.shadow) { this.key.shadow.mapSize.set(T.shadow, T.shadow); if (this.key.shadow.map) { this.key.shadow.map.dispose(); this.key.shadow.map = null; } }
    this.post.bloomOn = T.bloom; this.post.dofOn = !!T.dof; this.post.raysOn = !!T.dof;
    this.sized = false;
  }
  resize(w, h, dpr) {
    const T = TIERS[this.tier]; dpr = Math.min(dpr, T.dpr);
    if (w === this.w && h === this.h && dpr === this.dpr && this.sized) return false;
    this.w = w; this.h = h; this.dpr = dpr; this.sized = true;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2()); // exactly the canvas's own pixels, so the last pass is a 1:1 copy
    this.post.setSize(buf.x, buf.y, T.samples);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    return true;
  }
  // cx, cy: centre of the picture in simulation units (shake included); viewH: height of the view at the plane of play
  aim(cx, cy, viewH) {
    const cam = this.camera, d = (viewH / 2) / Math.tan((FOV * Math.PI) / 360);
    cam.position.set(cx, -cy, d); cam.rotation.set(0, 0, 0);
    cam.far = d * 22; cam.near = 70; cam.updateProjectionMatrix();
    this.post.setCamera(cam.near, cam.far, d);
    this.d = d; this.cx = cx; this.cy = cy; this.viewH = viewH;
    const L = this.look; this.scene.fog.near = d + L.fogNear; this.scene.fog.far = d + L.fogFar; // fog is measured from the plane of play
    // The sun's shadow box follows the picture. It is moved in whole shadow-map texels, so the edges of
    // shadows do not crawl as the camera glides.
    const kd = L.sunDir; vD.set(kd[0], kd[1], kd[2]).normalize();
    vR.set(vD.z, 0, -vD.x).normalize(); vU.crossVectors(vD, vR).normalize();
    // the box is fitted to what the lens sees of the street and the first houses, as the sun sees it: the low
    // sun looks along the street, so the long side of the picture takes up little of its view
    const hw = viewH * cam.aspect * 0.56, hh = viewH * 0.6, hd = 270;
    const halfR = hw * Math.abs(vR.x) + hh * Math.abs(vR.y) + hd * Math.abs(vR.z) + 30, halfU = hw * Math.abs(vU.x) + hh * Math.abs(vU.y) + hd * Math.abs(vU.z) + 30;
    const half = Math.max(halfR, halfU), texel = (half * 2) / this.key.shadow.mapSize.x;
    vT.set(cx, -cy - viewH * 0.1, -215);
    const a = Math.round(vT.dot(vR) / texel) * texel, b = Math.round(vT.dot(vU) / texel) * texel, c = vT.dot(vD);
    vT.set(0, 0, 0).addScaledVector(vR, a).addScaledVector(vU, b).addScaledVector(vD, c);
    this.key.target.position.copy(vT); this.key.position.copy(vT).addScaledVector(vD, 1700);
    const sc = this.key.shadow.camera;
    if (sc.right !== half) { sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 100; sc.far = 3800; sc.updateProjectionMatrix(); }
    const fd = L.fillDir;
    this.fill.target.position.set(cx, -cy, 0); this.fill.position.set(cx + fd[0] * 1000, -cy + fd[1] * 1000, fd[2] * 1000);
    // lamps: the nearest few get a real light, with a slow breath so they feel like flame, not a bulb
    const list = this.lampList;
    if (list.length) {
      for (const l of list) l.k = Math.abs(l.x - cx) + Math.abs(l.y + cy) * 0.6; // l.y is up, cy is down
      list.sort((p, q) => p.k - q.k);
    }
    for (let i = 0; i < this.lamps.length; i++) {
      const p = this.lamps[i], l = list[i];
      if (!l || l.k > viewH * 1.6) { p.intensity = 0; continue; }
      const fl = 1 + 0.06 * Math.sin(this.time * 7.3 + l.x * 0.13) + 0.04 * Math.sin(this.time * 12.1 + l.x * 0.07);
      p.position.set(l.x, l.y, l.z); p.distance = l.r || 300; p.intensity = (l.i || 1) * L.lampI * Math.PI * fl * 86; // candela-like: falls off with distance
      if (l.color) p.color.set(l.color); else p.color.set(L.lamp);
    }
  }
  render() { this.renderer.info.reset(); this.post.render(this.scene, this.camera); }
  get aspect() { return this.w / this.h; }
}
