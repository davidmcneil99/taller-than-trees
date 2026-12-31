// Materials. Nearly everything in the level is coloured per vertex and lit by the district's lights; what turns
// flat colour into mud plaster, packed earth or dry-stone walling is a small tiling grey texture laid over it
// from three sides (so no surface needs its own mapping), drawn here in code.
import * as THREE from '../lib/three.js';
import { makeCanvas, RNG, TAU } from '../util.js';
import { SKIES } from '../backdrop.js';

// ---- detail textures: mid grey is neutral, lighter and darker modulate the colour underneath
function tile(size, draw) {
  const K = 2, c = makeCanvas(size * K, size * K), x = c.getContext('2d'); // drawn at twice its nominal size, so it stays crisp on a 4K screen
  x.scale(K, K);
  x.fillStyle = '#808080'; x.fillRect(0, 0, size, size);
  // every mark is drawn nine times, offset by the tile size, so the texture repeats without a seam
  const wrap = (fn) => { for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { x.save(); x.translate(ox * size, oy * size); fn(x); x.restore(); } };
  draw(x, wrap, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16; // faces that run away from the lens keep their stonework instead of smearing to one tone
  return t;
}
function plasterTex() {
  return tile(256, (x, wrap, S) => {
    const rng = new RNG(11);
    for (let i = 0; i < 90; i++) { // soft blotches: hand-applied mud, patched and repatched
      const px = rng.range(0, S), py = rng.range(0, S), r = rng.range(18, 70), v = rng.chance(0.5) ? 255 : 0, a = rng.range(0.03, 0.09);
      wrap((c) => { const g = c.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(${v},${v},${v},${a})`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); c.fillStyle = g; c.beginPath(); c.ellipse(px, py, r, r * rng.range(0.4, 0.8), 0, 0, TAU); c.fill(); });
    }
    for (let y = 0; y < S; y += rng.range(9, 22)) { // faint lifts where each course of mud was laid
      const yy = y; wrap((c) => { c.strokeStyle = 'rgba(0,0,0,0.05)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, yy); for (let px = 0; px <= S; px += 32) c.lineTo(px, yy + Math.sin(px * 0.05 + yy) * 1.6); c.stroke(); });
    }
    for (let i = 0; i < 2600; i++) { const v = rng.chance(0.5) ? 255 : 0; x.fillStyle = `rgba(${v},${v},${v},${rng.range(0.02, 0.07)})`; x.fillRect(rng.range(0, S), rng.range(0, S), rng.range(1, 2.4), rng.range(1, 2.4)); }
    for (let i = 0; i < 26; i++) { // where rain has run down the wall: long soft streaks, darker at the head
      const px = rng.range(0, S), py = rng.range(0, S), len = rng.range(50, 150), wd = rng.range(2.5, 8), v = rng.chance(0.7) ? 0 : 255, a = rng.range(0.05, 0.13);
      wrap((c) => { const g = c.createLinearGradient(0, py, 0, py + len); g.addColorStop(0, `rgba(${v},${v},${v},${a})`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); c.fillStyle = g; c.fillRect(px - wd / 2, py, wd, len); });
    }
    for (let i = 0; i < 7; i++) { // hairline cracks
      let px = rng.range(0, S), py = rng.range(0, S); const pts = [[px, py]];
      for (let k = 0; k < 8; k++) { px += rng.range(-9, 9); py += rng.range(5, 13); pts.push([px, py]); }
      wrap((c) => { c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (const q of pts) c.lineTo(q[0], q[1]); c.stroke(); });
    }
  });
}
function earthTex() {
  return tile(256, (x, wrap, S) => {
    const rng = new RNG(23);
    for (let y = 0; y < S;) { // strata
      const h = rng.range(10, 30), v = rng.chance(0.5) ? 255 : 0, a = rng.range(0.03, 0.12), yy = y;
      wrap((c) => { c.fillStyle = `rgba(${v},${v},${v},${a})`; c.beginPath(); c.moveTo(0, yy); for (let px = 0; px <= S; px += 32) c.lineTo(px, yy + Math.sin(px * 0.049 + yy * 0.7) * 3); c.lineTo(S, yy + h); c.lineTo(0, yy + h); c.closePath(); c.fill(); });
      y += h;
    }
    for (let i = 0; i < 46; i++) { // buried stones
      const px = rng.range(0, S), py = rng.range(0, S), rx = rng.range(4, 15), ry = rx * rng.range(0.45, 0.8), rot = rng.range(-0.4, 0.4), lightStone = rng.chance(0.6);
      wrap((c) => { c.fillStyle = lightStone ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.2)'; c.beginPath(); c.ellipse(px, py, rx, ry, rot, 0, TAU); c.fill(); c.fillStyle = 'rgba(0,0,0,0.16)'; c.beginPath(); c.ellipse(px, py + ry * 0.45, rx * 0.95, ry * 0.5, rot, 0, Math.PI); c.fill(); });
    }
    for (let i = 0; i < 3000; i++) { const v = rng.chance(0.5) ? 255 : 0; x.fillStyle = `rgba(${v},${v},${v},${rng.range(0.03, 0.09)})`; x.fillRect(rng.range(0, S), rng.range(0, S), rng.range(1, 2.6), rng.range(1, 2)); }
  });
}
function stoneTex() {
  return tile(256, (x, wrap, S) => {
    const rng = new RNG(37);
    x.fillStyle = '#5a5a5a'; x.fillRect(0, 0, S, S); // the joints: shadow between stones laid without mortar
    let y = 0;
    while (y < S) {
      const left = S - y, ch = left < 20 ? left : rng.range(6.5, 15); // thin courses of uneven height
      let bx = -rng.range(0, 24);
      while (bx < S) {
        const len = rng.range(9, 34) * (ch > 11 ? 1.25 : 1), g = Math.round(128 + (rng.next() - 0.5) * 84), yy = y, x0 = bx, r = Math.min(3.2, ch * 0.32), x1 = x0 + len - 1.1, y0 = yy + 0.7, y1 = yy + ch - 0.7;
        wrap((c) => { // each stone its own lump, its corners knocked off, its top edge catching a little light
          c.fillStyle = `rgb(${g},${g},${g})`;
          c.beginPath(); c.moveTo(x0 + r, y0); c.lineTo(x1 - r, y0); c.quadraticCurveTo(x1, y0, x1, y0 + r); c.lineTo(x1, y1 - r); c.quadraticCurveTo(x1, y1, x1 - r, y1); c.lineTo(x0 + r, y1); c.quadraticCurveTo(x0, y1, x0, y1 - r); c.lineTo(x0, y0 + r); c.quadraticCurveTo(x0, y0, x0 + r, y0); c.fill();
          c.fillStyle = 'rgba(255,255,255,0.13)'; c.fillRect(x0 + r, y0 + 0.4, Math.max(0, len - 1.1 - r * 2), 1.1);
          c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(x0 + r, y1 - 1.5, Math.max(0, len - 1.1 - r * 2), 1.1);
        });
        bx += len;
      }
      y += ch;
    }
    for (let i = 0; i < 2600; i++) { const v = rng.chance(0.5) ? 255 : 0; x.fillStyle = `rgba(${v},${v},${v},${rng.range(0.02, 0.07)})`; x.fillRect(rng.range(0, S), rng.range(0, S), rng.range(1, 2.4), rng.range(1, 2)); }
  });
}
function pavingTex() {
  return tile(256, (x, wrap, S) => {
    const rng = new RNG(53), rows = 6, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      let bx = -rng.range(0, 30);
      while (bx < S) {
        const len = rng.range(34, 78), v = rng.next(), yy = r * rh, x0 = bx;
        wrap((c) => { c.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.22})` : `rgba(0,0,0,${(0.5 - v) * 0.24})`; c.fillRect(x0 + 1.5, yy + 1.5, len - 3, rh - 3); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x0, yy, 1.5, rh); c.fillRect(x0, yy, len, 1.5); });
        bx += len;
      }
    }
    for (let i = 0; i < 2200; i++) { const v = rng.chance(0.5) ? 255 : 0; x.fillStyle = `rgba(${v},${v},${v},${rng.range(0.02, 0.07)})`; x.fillRect(rng.range(0, S), rng.range(0, S), rng.range(1, 2.4), rng.range(1, 2)); }
  });
}
function woodTex() {
  return tile(128, (x, wrap, S) => {
    const rng = new RNG(71);
    for (let i = 0; i < 70; i++) { const yy = rng.range(0, S), v = rng.chance(0.5) ? 255 : 0, a = rng.range(0.04, 0.14); wrap((c) => { c.strokeStyle = `rgba(${v},${v},${v},${a})`; c.lineWidth = rng.range(0.6, 2); c.beginPath(); c.moveTo(0, yy); for (let px = 0; px <= S; px += 16) c.lineTo(px, yy + Math.sin(px * 0.098 + i) * 1.2); c.stroke(); }); }
  });
}

// ---- the lit material: Lambert, with the detail texture laid on from three sides, a rim of key light on
// edges that turn away from the camera, and fog that warms from the near haze colour to the far one
const PARS_V = /* glsl */`varying vec3 vWPos; varying vec3 vWNor;`;
const PARS_F = /* glsl */`varying vec3 vWPos; varying vec3 vWNor; uniform sampler2D uDetail; uniform float uDetailScale, uDetailAmt, uRim; uniform vec3 uRimCol, uFogNearCol;`;
function inject(mat, o) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, o.uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + PARS_V + (o.sway ? ' uniform float uTime, uSway;' : ''))
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n#ifdef USE_INSTANCING\n vWNor = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);\n#else\n vWNor = normalize(mat3(modelMatrix) * objectNormal);\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.sway ? ' { float ph = uTime * 2.3 + position.x * 0.06 + position.y * 0.045; float k = uSway * (1.0 - uv.y); transformed.z += sin(ph) * k; transformed.x += cos(ph * 0.8) * k * 0.5; }\n' : '') + '#ifdef USE_INSTANCING\n vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS_F)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 an = abs(vWNor); an = an * an; an /= (an.x + an.y + an.z + 1e-5);
          diffuseColor.rgb = max(diffuseColor.rgb, 0.0);
          float dt = texture2D(uDetail, vWPos.xy * uDetailScale).r * an.z + texture2D(uDetail, vWPos.xz * uDetailScale).r * an.y + texture2D(uDetail, vWPos.zy * uDetailScale).r * an.x;
          diffuseColor.rgb *= 1.0 + (dt - 0.5) * 2.0 * uDetailAmt;
        }`)
      .replace('#include <opaque_fragment>', `
        { // edges turning away from the lens pick up the low sun
          float fr = 1.0 - clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0.0, 1.0);
          // The rim belongs to things that turn: a tower, a boulder, a trunk. A flat wall or a flat stretch of ground
          // seen edge-on would take it all over and turn into one pale slab, so flat faces get only a little.
          float turn = clamp(length(fwidth(normalize(vNormal))) * 24.0, 0.0, 1.0);
          float flatK = mix(mix(0.16, 0.42, abs(vWNor.y)), 1.0, turn);
          outgoingLight += uRimCol * (uRim * fr * fr * fr * clamp(vWNor.y * 0.6 + 0.6, 0.0, 1.0) * flatK);
        }
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
          vec3 fogC = mix(uFogNearCol, fogColor, smoothstep(fogNear, mix(fogNear, fogFar, 0.55), vFogDepth));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogFactor * 0.96);
        #endif
        gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 32.0);`);
  };
  mat.customProgramCacheKey = () => 'ttt-lit' + (o.sway ? 's' : '');
  return mat;
}

// ---- characters: the same lighting, plus a coat texture that shows where a vertex asks for it, parts that glow,
// a hit flash, and a little darkness on whatever lies on the far side of the plane of play
// What the fight has done to her hide, laid on the coat in the coat's own grid: scores of the claw, three side by
// side, dark with a raw edge; more of them the worse she is hurt, and the coat dulled with dust. A score once
// made stays where it is while her health goes on down, and they go as she heals.
const WEAR = `
 if (uWear > 0.003) {
   vec2 wc = vCoatUv * vec2(8.0, 5.0); vec2 wid = floor(wc), wf = fract(wc) - 0.5;
   float w1 = fract(sin(dot(wid, vec2(127.1, 311.7))) * 43758.5453), w2 = fract(sin(dot(wid, vec2(269.5, 183.3))) * 43758.5453);
   float won = step(w1, uWear * 0.85), wth = w2 * 3.14159;
   vec2 wn2 = vec2(cos(wth), sin(wth));
   float wd = dot(wf, wn2), wal = dot(wf, vec2(-wn2.y, wn2.x));
   float wlen = 1.0 - smoothstep(0.24, 0.36, abs(wal));
   float wd3 = min(abs(wd), min(abs(wd - 0.13), abs(wd + 0.13)));
   float wskin = max(pv, 0.0) * won * wlen;
   diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.52, 0.44), (1.0 - smoothstep(0.045, 0.095, wd3)) * 0.7 * wskin);
   diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.04, 0.05), (1.0 - smoothstep(0.022, 0.048, wd3)) * 0.95 * wskin);
   // and the whole coat goes dull and grey with dust as she weakens
   float wl = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
   diffuseColor.rgb = mix(diffuseColor.rgb, vec3(wl) * vec3(0.92, 0.86, 0.84), 0.3 * uWear * max(pv, 0.0)) * (1.0 - 0.14 * uWear * max(pv, 0.0));
 }
`;
function injectActor(mat, u, hasCoat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPatch; varying float vPatch; varying vec2 vCoatUv; varying vec3 vWPos; varying vec3 vWNor;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vWNor = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vPatch = aPatch; vCoatUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPatch; varying vec2 vCoatUv; varying vec3 vWPos; varying vec3 vWNor; uniform sampler2D uCoat; uniform float uRim, uFlash, uGlow, uFarShade, uNeutral, uSpec, uWear; uniform vec3 uRimColA, uFlashCol, uFogNearCol, uSunDir;')
      // A value that varies across a triangle is read slightly outside it along an antialiased edge. Where a colour
      // or a glow changes over less than a pixel (the bindings on the ossicones) that reading can land far outside
      // what the vertices hold, so each one is brought back into its range before anything is worked out from it.
      .replace('#include <color_fragment>', '#include <color_fragment>\n float pv = clamp(vPatch, -1.0, 1.0); diffuseColor.rgb = clamp(diffuseColor.rgb, 0.0, 1.0);\n' + (hasCoat ? ' diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uCoat, vCoatUv).rgb, max(pv, 0.0));\n' + WEAR : '') + ' totalEmissiveRadiance += diffuseColor.rgb * max(-pv, 0.0) * uGlow;')
      .replace('#include <opaque_fragment>', `
        {
          vec3 wn = normalize(vWNor + vec3(0.0, 0.0, 1e-5));
          vec3 W = vec3(0.3, 0.55, 0.15);
          float lit = 1.0 - max(-pv, 0.0); // 1 on ordinary surfaces, 0 on parts that shine by their own light
          { // a figure in full sun is bright but never burnt out: the top of its range is folded down
            vec3 body = max(outgoingLight - totalEmissiveRadiance, 0.0); float lum = dot(body, W);
            outgoingLight = body * (lum > 0.8 ? (0.8 + (lum - 0.8) * 0.3) / lum : 1.0) + totalEmissiveRadiance;
          }
          float fr = 1.0 - clamp(dot(normalize(vViewPosition), normalize(vNormal + vec3(0.0, 0.0, 1e-5))), 0.0, 1.0);
          float toSun = clamp(dot(wn, uSunDir) * 0.7 + 0.5, 0.0, 1.0);
          outgoingLight += uRimColA * (uRim * fr * fr * (0.35 + fr) * toSun) * lit;
          // a hard glint where metal turns the sun into the lens
          vec3 Hh = normalize(normalize(cameraPosition - vWPos) + uSunDir);
          outgoingLight += uRimColA * (uSpec * pow(max(dot(wn, Hh), 0.0), 70.0));
          // the sky light here is violet; a character keeps most of its own colour under it, as the eye would see it
          vec3 own = diffuseColor.rgb * (max(dot(outgoingLight, W), 0.0) / (dot(diffuseColor.rgb, W) + 1e-3));
          outgoingLight = mix(outgoingLight, own, uNeutral * lit);
          outgoingLight *= mix(uFarShade, 1.0, smoothstep(-10.0, 4.0, vWPos.z));
          outgoingLight = clamp(mix(outgoingLight, uFlashCol, uFlash), 0.0, 8.0);
        }
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
          vec3 fogC = mix(uFogNearCol, fogColor, smoothstep(fogNear, mix(fogNear, fogFar, 0.55), vFogDepth));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogFactor * 0.96);
        #endif
        gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 32.0);`);
  };
  mat.customProgramCacheKey = () => 'ttt-actor' + (hasCoat ? 1 : 0);
  return mat;
}

export class Mats {
  constructor() {
    this.tex = { plaster: plasterTex(), earth: earthTex(), stone: stoneTex(), paving: pavingTex(), wood: woodTex() };
    // shared uniform objects: the stage updates their values when the district changes
    this.shared = { uRimCol: { value: new THREE.Color('#ffb574') }, uRimColA: { value: new THREE.Color('#ffb574') }, uFogNearCol: { value: new THREE.Color('#6a2f5a') }, uSunDir: { value: new THREE.Vector3(0.8, 0.4, -0.38).normalize() }, uTime: { value: 0 } };
    this.lit = {};
    const mk = (name, tex, scale, amt, rim = 0.5) => (this.lit[name] = inject(new THREE.MeshLambertMaterial({ vertexColors: true }), { uniforms: { uDetail: { value: this.tex[tex] }, uDetailScale: { value: scale }, uDetailAmt: { value: amt }, uRim: { value: rim }, uRimCol: this.shared.uRimCol, uFogNearCol: this.shared.uFogNearCol } }));
    mk('plaster', 'plaster', 1 / 256, 1.15); mk('earth', 'earth', 1 / 256, 1.0, 0.25); mk('stone', 'stone', 1 / 134, 1.05, 0.4); mk('paving', 'paving', 1 / 256, 1.3, 0.3); mk('wood', 'wood', 1 / 128, 0.9, 0.4);
    mk('plain', 'plaster', 1 / 512, 0.25, 0.6);
    this.mass = this.lit.plaster;
    // cloth is a single skin, so it is lit and seen from both sides
    // cloth is a single skin, lit and seen from both sides; its free edge stirs in the evening air
    this.lit.cloth = inject(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { sway: true, uniforms: { uDetail: { value: this.tex.plaster }, uDetailScale: { value: 1 / 512 }, uDetailAmt: { value: 0.2 }, uRim: { value: 0.5 }, uRimCol: this.shared.uRimCol, uFogNearCol: this.shared.uFogNearCol, uTime: this.shared.uTime, uSway: { value: 2.2 } } });
    this.holo = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    // lit air under a lamp: a cone that is brightest where you look through its middle and gone at its edges
    this.cone = new THREE.ShaderMaterial({
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vCol; varying vec3 vN; varying vec3 vV; void main() { vCol = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vCol; varying vec3 vN; varying vec3 vV; void main() { float f = abs(dot(normalize(vN), normalize(vV))); f *= f; gl_FragColor = vec4(vCol * f * f, 1.0); }',
    });
    { // the pool a lamp throws on the floor
      const c = makeCanvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
      this.pool = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false });
    }
    // stands in for the walls and roofs that the cut has taken away: draws nothing, but still keeps the sun out
    this.proxy = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    { // darkness gathered where a wall meets the ground: a strip that is dark along one edge and gone by the other
      const c = makeCanvas(4, 64), x = c.getContext('2d'), g = x.createLinearGradient(0, 64, 0, 0);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.34)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 4, 64);
      const t = new THREE.CanvasTexture(c);
      this.contact = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: 0x0b0512, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 });
    }
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); // lamps, lit windows: brighter than white, so they bloom
    // the cut face of a canal: its top edge rides the swell
    this.waterCut = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.93 });
    this.waterCut.onBeforeCompile = (sh) => { sh.uniforms.uTime = this.shared.uTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += (sin(position.x * 0.085 + uTime * 1.9) * 1.5 + sin(position.x * 0.031 - uTime * 1.2) * 1.1) * uv.y;'); };
    this.waterCut.customProgramCacheKey = () => 'ttt-watercut';
    // conduits: the light in them travels
    this.flow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.flow.onBeforeCompile = (sh) => { sh.uniforms.uTime = this.shared.uTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRun;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vRun = position.x;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRun; uniform float uTime;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.45 + 2.2 * pow(max(0.0, sin(vRun * 0.014 - uTime * 2.4)), 12.0);'); };
    this.flow.customProgramCacheKey = () => 'ttt-flow';
    this._water = new Map();
  }
  setLook(look, sky) { this.shared.uRimCol.value.set(sky.rim); this.shared.uRimColA.value.set(look.rimA || sky.rim); this.shared.uFogNearCol.value.set(sky.nearHaze); this.shared.uSunDir.value.set(look.sunDir[0], look.sunDir[1], look.sunDir[2]).normalize(); }
  // a material for one character: its own flash, shared light. o.coat: texture shown where aPatch > 0.
  actor(o = {}) {
    const u = { uCoat: { value: o.coat || null }, uRim: { value: o.rim === undefined ? 1.0 : o.rim }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(1.5, 1.4, 1.25) }, uGlow: { value: o.glow === undefined ? 2.4 : o.glow }, uFarShade: { value: o.far === undefined ? 0.6 : o.far }, uNeutral: { value: o.neutral === undefined ? 0.6 : o.neutral }, uSpec: { value: o.spec || 0 }, uWear: { value: 0 }, uRimColA: this.shared.uRimColA, uFogNearCol: this.shared.uFogNearCol, uSunDir: this.shared.uSunDir };
    const m = injectActor(new THREE.MeshLambertMaterial({ vertexColors: true, side: o.double ? THREE.DoubleSide : THREE.FrontSide }), u, !!o.coat);
    m.userData.u = u;
    return m;
  }
  // the inked edge: the same mesh again, turned inside out and swollen a little
  outline(width = 1.1, color = '#2c150d') {
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    const u = { uOutline: { value: width }, uBack: { value: 4.5 } };
    // The shell is also set back a little along the line of sight: where two parts of one figure meet, the nearer
    // part's surface then covers the other's shell, so the ink runs round the whole figure and not across it.
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uOutline, uBack;').replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize(normal) * uOutline;').replace('#include <project_vertex>', '#include <project_vertex>\n mvPosition.xyz += normalize(mvPosition.xyz) * uBack; gl_Position = projectionMatrix * mvPosition;'); };
    m.customProgramCacheKey = () => 'ttt-outline'; m.userData.u = u;
    return m;
  }
  bucket(name) { return this.lit[name] || this[name]; }
  tick(time) { this.shared.uTime.value = time; }
  // Water: nothing is really mirrored. Each point shows the colour of the sky where a mirrored ray would look,
  // rippled by a few crossing swells, with the sun's broken road of light laid over it.
  water(b, look) {
    const key = look || 'clay';
    let m = this._water.get(key);
    if (m) return m;
    const sky = SKIES[key] || SKIES.clay, st = sky.stops;
    const u = { uTime: this.shared.uTime, uDeep: { value: new THREE.Color(b.waterDeep).lerp(new THREE.Color(b.waterMid), 0.45) }, uHorizon: { value: new THREE.Color(st[st.length - 3][1]) }, uZenith: { value: new THREE.Color(st[2][1]) }, uGlint: { value: new THREE.Color(sky.sun.glow) }, uSunAz: { value: 0.3 } };
    m = new THREE.MeshBasicMaterial({ color: 0xffffff });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform float uTime, uSunAz; uniform vec3 uDeep, uHorizon, uZenith, uGlint;')
        .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 V = normalize(vWPos - cameraPosition);
          vec2 q = vWPos.xz; float t = uTime;
          float far = clamp(-vWPos.z / 900.0, 0.0, 1.0);          // swells flatten with distance, or they turn to noise
          // five trains of ripples of different length and heading: summed, they never line up into bands
          float h = 0.0; vec2 g = vec2(0.0);
          #define WAVE(dx, dz, k, s, a) { float ph = (q.x * dx + q.y * dz) * k + t * s; h += a * sin(ph); g += vec2(dx, dz) * (a * k * cos(ph)); }
          WAVE(0.94, 0.34, 0.043, 1.1, 1.0)
          WAVE(-0.52, 0.85, 0.061, 0.9, 0.8)
          WAVE(0.3, -0.95, 0.097, 1.6, 0.5)
          WAVE(-0.86, -0.5, 0.151, 2.1, 0.32)
          WAVE(0.71, 0.71, 0.233, 2.7, 0.2)
          vec3 n = normalize(vec3(-g.x * 1.2, 1.0, -g.y * 1.2 * (1.0 - far * 0.6)));
          vec3 R = reflect(V, n);
          // what the mirror shows: the sky, and low down the dark of the city with a few lit windows in it
          vec3 sky = mix(uHorizon, uZenith, smoothstep(0.02, 0.5, R.y));
          float sil = 0.12 + 0.05 * sin(R.x * 23.0 + 1.3) + 0.035 * sin(R.x * 57.0);
          float city = smoothstep(sil + 0.035, sil - 0.035, R.y);
          float win = step(0.84, fract(R.x * 37.0)) * step(0.55, fract(R.y * 80.0 + R.x * 5.0)) * city;
          vec3 mirror = mix(sky, uDeep * 1.6 + uHorizon * 0.07, city * 0.82) + uGlint * win * 0.5;
          float fres = 0.5 + 0.5 * pow(1.0 - clamp(-V.y, 0.0, 1.0), 4.0);
          vec3 col = mix(uDeep, mirror, fres);
          float az = atan(R.x, -R.z) - uSunAz;
          float road = exp(-az * az / (0.014 + 0.07 * clamp(-vWPos.z / 2600.0, 0.0, 1.0))); // the road of light widens as it runs out
          float sp = smoothstep(0.5, 0.95, h * 0.33 + 0.5);       // glitter on the crests, broken up by the sum of the trains
          sp = mix(sp, 0.3, smoothstep(0.25, 1.0, clamp(-vWPos.z / 1500.0, 0.0, 1.0))); // far off the crests are too small to tell apart: the light lies on the water as a sheen
          col += uGlint * road * (0.22 + 2.8 * sp * sp);
          diffuseColor.rgb = col;
        }`)
        .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth) * 0.74);
        #endif`);
    };
    m.customProgramCacheKey = () => 'ttt-water';
    this._water.set(key, m);
    return m;
  }
}
