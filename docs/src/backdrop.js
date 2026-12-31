// Sky and parallax city. Three pre-rendered, horizontally tiling strips sit behind the playfield, with
// a low sun, under-lit cloud streaks, drifting craft and haze between the layers.
import { RNG, TAU, lerp, clamp, makeCanvas, freeCanvas, mix, css, rgba, hex, fbm, noise1 } from './util.js';
import { sahelTower, parapetHouse, coneRoof, dome, baobab, acacia, bakeGlow, euphorbia, conicalTower, kopje, rondavel, birdStele } from './paint.js';

const DH = 720;   // design height of the backdrop composition
const SW = 2600;  // design width of one strip before it repeats

export const SKIES = {
  clay: {
    stops: [[0, '#130e30'], [0.18, '#2b1754'], [0.38, '#62286a'], [0.53, '#b0446c'], [0.64, '#ee7f58'], [0.72, '#ffb673'], [0.8, '#ffd898'], [1, '#ffe2a6']],
    sun: { x: 0.83, y: 0.655, r: 50, core: '#fff3cf', glow: '#ffb35e' },
    far: '#a05f8c', farHaze: '#f09a72', mid: '#63305f', midHaze: '#b9516a', near: '#3b1c44', nearHaze: '#6a2f5a',
    rim: '#ffb574', window: '#ffd98a', lamp: '#ffe9b0', tech: '#58e6d4',
    cloudTop: '#5d3478', cloudLit: '#ff9a6c', stars: 0.75, leaf: '#2c1838',
  },
  stone: {
    stops: [[0, '#050a1c'], [0.3, '#0c1836'], [0.55, '#16305a'], [0.75, '#22506e'], [0.9, '#3f7f86'], [1, '#7fb8a6']],
    sun: { x: 0.8, y: 0.27, r: 44, core: '#f4fbff', glow: '#9fd0ff', moon: true },
    far: '#27496b', farHaze: '#4f8c93', mid: '#17304f', midHaze: '#2c5f74', near: '#0d1c33', nearHaze: '#1c3f56',
    rim: '#bfe8ff', window: '#ffcf7a', lamp: '#ffe2a0', tech: '#ffc76a',
    cloudTop: '#18294d', cloudLit: '#6f9fc0', stars: 1, leaf: '#0a1628', style: 'stone', farTop: '#0a1226',
  },
  boss: {
    stops: [[0, '#12060f'], [0.25, '#2e0c1c'], [0.5, '#6a1622'], [0.68, '#b8361f'], [0.8, '#f07a2a'], [0.9, '#ffc266'], [1, '#ffe2a0']],
    sun: { x: 0.8, y: 0.7, r: 64, core: '#fff0c4', glow: '#ff8a3c' },
    far: '#4a1424', farHaze: '#c8502c', mid: '#2c0c1a', midHaze: '#7a2420', near: '#170810', nearHaze: '#3a1016',
    rim: '#ff9a52', window: '#ffb86a', lamp: '#ffd9a0', tech: '#ff5a4e',
    cloudTop: '#3a0f20', cloudLit: '#ff7a3c', stars: 0.3, leaf: '#12060c', style: 'stone', farTop: '#12060f',
  },
};

function wrap(ctx, x, half, fn) { fn(x); if (x - half < 0) fn(x + SW); if (x + half > SW) fn(x - SW); }

function hazeBottom(ctx, y0, y1, col, a0, a1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, rgba(col, a0)); g.addColorStop(1, rgba(col, a1));
  ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = g; ctx.fillRect(0, y0, SW, y1 - y0); ctx.restore();
}

export function buildFar(sky, seed, q) {
  const c = makeCanvas(SW * q, DH * q), ctx = c.getContext('2d'); ctx.scale(q, q);
  const rng = new RNG(seed + 11);
  const base = 560;
  // long escarpment with a broken rim
  ctx.fillStyle = css(mix(sky.far, sky.farHaze, 0.35));
  ctx.beginPath(); ctx.moveTo(0, DH);
  for (let x = 0; x <= SW; x += 20) {
    const u = (x / SW) * TAU;
    const n = Math.sin(u * 2) * 26 + Math.sin(u * 5 + 1) * 12 + Math.sin(u * 13 + 2) * 5;
    const step = Math.round((Math.sin(u * 3 + 0.7) * 0.5 + 0.5) * 3) * 12;
    ctx.lineTo(x, base - 96 - n - step);
  }
  ctx.lineTo(SW, DH); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = rgba(sky.farHaze, 0.25); ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) { ctx.beginPath(); for (let x = 0; x <= SW; x += 40) { const u = (x / SW) * TAU; ctx.lineTo(x, base - 70 + i * 13 + Math.sin(u * 4 + i) * 4); } ctx.stroke(); }
  // megastructures: stele towers and baobab arcologies
  ctx.fillStyle = sky.far;
  const things = [];
  let x = 140;
  while (x < SW - 100) { things.push({ x, kind: rng.chance(0.3) ? 'tree' : 'stele' }); x += rng.range(330, 620); }
  const late = []; // lights are laid on after the atmosphere, so distance dims the towers but not their lamps
  for (const t of things) {
    if (t.kind === 'stele') {
      const h = rng.range(250, 400), w = rng.range(26, 40);
      wrap(ctx, t.x, 80, (xx) => {
        ctx.fillStyle = sky.far;
        ctx.beginPath(); ctx.moveTo(xx - w / 2, base); ctx.lineTo(xx - w * 0.36, base - h + w * 0.4); ctx.quadraticCurveTo(xx - w * 0.36, base - h, xx, base - h - w * 0.12); ctx.quadraticCurveTo(xx + w * 0.36, base - h, xx + w * 0.36, base - h + w * 0.4); ctx.lineTo(xx + w / 2, base); ctx.closePath(); ctx.fill();
        late.push(() => {
          // storey bands, as carved on the old stelae
          ctx.fillStyle = rgba(sky.farHaze, 0.22);
          for (let yy = base - h + w; yy < base - 30; yy += w * 0.9) ctx.fillRect(xx - w * 0.3, yy, w * 0.6, 2);
          ctx.fillStyle = rgba(sky.window, 0.7);
          for (let yy = base - h + w * 1.4; yy < base - 40; yy += w * 0.9) if ((yy | 0) % 3) ctx.fillRect(xx - 1.5, yy, 3, 4);
          // a ring floats near the crown
          ctx.strokeStyle = rgba(sky.tech, 0.55); ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.ellipse(xx, base - h + w * 0.9, w * 1.25, w * 0.26, 0, 0, TAU); ctx.stroke();
          ctx.strokeStyle = rgba(sky.rim, 0.5); ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(xx + w / 2, base); ctx.lineTo(xx + w * 0.36, base - h + w * 0.4); ctx.stroke();
          bakeGlow(ctx, xx, base - h - w * 0.2, 26, sky.tech, 0.5);
        });
      });
    } else {
      const s = rng.range(290, 400), sd = rng.int(1, 9999);
      wrap(ctx, t.x, s * 0.7, (xx) => {
        const r = baobab(ctx, xx, base, s, { fill: sky.far, seed: sd });
        // it is a tower: lights scatter up the trunk and through the crown
        late.push(() => {
          const lr = new RNG(sd);
          ctx.fillStyle = rgba(sky.window, 0.8);
          for (let k = 0; k < 46; k++) { const yy = base - lr.range(20, r.th * 0.95), half = r.tw * 0.36; ctx.fillRect(xx + lr.range(-half, half), yy, 1.6, 2.4); }
          for (let k = 0; k < 12; k++) { const a = lr.range(-Math.PI * 0.9, -Math.PI * 0.1), d = lr.range(s * 0.12, s * 0.34); bakeGlow(ctx, xx + Math.cos(a) * d, base - r.th + Math.sin(a) * d, 7, sky.window, 0.55); }
        });
      });
    }
  }
  // Distance: every far shape takes the colour of the sky behind it, a step darker, so nothing far away is
  // ever brighter than the air it stands in. The strip is bottom-aligned with the sky, so heights match.
  const tg = ctx.createLinearGradient(0, 0, 0, DH);
  for (const [t, col] of sky.stops) tg.addColorStop(t, rgba(css(mix(col, '#07040f', 0.34)), lerp(0.92, 0.55, clamp(t / 0.8, 0, 1))));
  ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = tg; ctx.fillRect(0, 0, SW, DH); ctx.restore();
  hazeBottom(ctx, 380, DH, sky.farHaze, 0, 0.42);
  for (const fn of late) fn();
  return c;
}

export function buildMidStone(sky, seed, q) {
  const c = makeCanvas(SW * q, DH * q), ctx = c.getContext('2d'); ctx.scale(q, q);
  const rng = new RNG(seed + 29), base = 600;
  ctx.fillStyle = sky.mid; ctx.fillRect(0, base - 6, SW, DH - base + 6);
  // a long curving wall with towers, round houses and kopjes behind it
  let x = 0;
  const band = rgba(sky.tech, 0.7), rim = rgba(sky.rim, 0.6);
  while (x < SW) {
    const k = rng.next();
    if (k < 0.3) { const w = rng.range(50, 90), h = rng.range(140, 250); wrap(ctx, x + w / 2, w, (xx) => { conicalTower(ctx, xx, base, w, h, { fill: sky.mid, blocks: 'rgba(4,6,14,0.2)', seed: (w * 7) | 0, band, rim, rimW: 1.6 }); bakeGlow(ctx, xx, base - h * 0.84, 20, sky.tech, 0.3); }); x += w * rng.range(1.1, 1.7); }
    else if (k < 0.62) { const w = rng.range(70, 110), h = rng.range(80, 120), sd = rng.int(1, 9999); wrap(ctx, x + w / 2, w, (xx) => { rondavel(ctx, xx, base, w, h, { fill: sky.mid, roof: css(mix(sky.mid, '#8d7a52', 0.3)), thatch: true, seed: sd, rim, rimW: 1.5, lamp: sky.lamp, door: rgba(sky.window, 0.8) }); }); x += w * rng.range(0.9, 1.3); }
    else if (k < 0.82) { const s = rng.range(120, 200), sd = rng.int(1, 9999); wrap(ctx, x + s / 2, s, (xx) => kopje(ctx, xx, base, s, { fill: sky.mid, seed: sd, rim, rimW: 1.6 })); x += s * rng.range(0.9, 1.2); }
    else { // wall run with a chevron course
      const w = rng.range(160, 300), h = rng.range(50, 90), wx = x;
      wrap(ctx, wx + w / 2, w, (xx) => { ctx.fillStyle = sky.mid; ctx.beginPath(); ctx.moveTo(xx - w / 2, base); ctx.lineTo(xx - w / 2 + 4, base - h + 8); ctx.quadraticCurveTo(xx - w / 2 + 6, base - h, xx - w / 2 + 16, base - h); ctx.lineTo(xx + w / 2 - 16, base - h); ctx.quadraticCurveTo(xx + w / 2 - 6, base - h, xx + w / 2 - 4, base - h + 8); ctx.lineTo(xx + w / 2, base); ctx.closePath(); ctx.fill(); ctx.strokeStyle = band; ctx.lineWidth = 1.6; ctx.beginPath(); for (let i = 0; i <= w / 9 - 3; i++) ctx.lineTo(xx - w / 2 + 14 + i * 9, base - h + 10 + (i % 2 ? 0 : 6)); ctx.stroke(); });
      x += w * rng.range(0.85, 1.05);
    }
  }
  hazeBottom(ctx, 470, DH, sky.midHaze, 0, 0.4);
  return c;
}

export function buildNearStone(sky, seed, q) {
  const c = makeCanvas(SW * q, DH * q), ctx = c.getContext('2d'); ctx.scale(q, q);
  const rng = new RNG(seed + 41), base = 668;
  ctx.fillStyle = sky.near; ctx.fillRect(0, base - 8, SW, DH - base + 8);
  const rim = rgba(sky.rim, 0.7);
  let x = 20;
  while (x < SW) {
    const k = rng.next();
    if (k < 0.24) { const s = rng.range(250, 340), sd = rng.int(1, 9999), cx = x + s * 0.3; wrap(ctx, cx, s * 0.7, (xx) => { const r = baobab(ctx, xx, base, s, { fill: sky.near, seed: sd, rim, rimW: 2.2, fold: rgba('#000', 0.2) }); const lr = new RNG(sd + 5); for (let i = 0; i < 5; i++) { const lx = xx + lr.range(-s * 0.4, s * 0.4), ly = base - r.th - lr.range(s * 0.02, s * 0.2), drop = lr.range(14, 40); ctx.strokeStyle = sky.near; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly + drop); ctx.stroke(); ctx.fillStyle = sky.lamp; ctx.beginPath(); ctx.ellipse(lx, ly + drop + 4, 3.2, 4.4, 0, 0, TAU); ctx.fill(); bakeGlow(ctx, lx, ly + drop + 4, 24, sky.window, 0.55); } }); x += s * rng.range(0.6, 0.9); }
    else if (k < 0.48) { const s = rng.range(170, 240), sd = rng.int(1, 9999); wrap(ctx, x + s * 0.5, s, (xx) => euphorbia(ctx, xx, base, s, { fill: sky.near, seed: sd, rim, rimW: 1.6 })); x += s * rng.range(0.9, 1.3); }
    else if (k < 0.64) { const s = rng.range(200, 320), sd = rng.int(1, 9999); wrap(ctx, x + s * 0.5, s, (xx) => kopje(ctx, xx, base, s, { fill: sky.near, seed: sd, rim, rimW: 2 })); x += s * rng.range(0.8, 1.1); }
    else if (k < 0.76) { const hh = rng.range(150, 210); wrap(ctx, x + 30, 40, (xx) => birdStele(ctx, xx, base, hh, { fill: sky.near, rim, rimW: 1.8 })); x += rng.range(70, 120); }
    else { const w = rng.range(120, 170), h = rng.range(150, 200); wrap(ctx, x + w / 2, w, (xx) => { rondavel(ctx, xx, base, w, h, { fill: sky.near, roof: css(mix(sky.near, '#8d7a52', 0.3)), thatch: true, seed: (w * 13) | 0, rim, rimW: 2, lamp: sky.lamp, door: rgba(sky.window, 0.9) }); bakeGlow(ctx, xx, base - h * 0.2, 46, sky.window, 0.35); }); x += w * rng.range(1.0, 1.4); }
  }
  hazeBottom(ctx, 520, DH, sky.nearHaze, 0, 0.42);
  return c;
}

export function buildMid(sky, seed, q) {
  const c = makeCanvas(SW * q, DH * q), ctx = c.getContext('2d'); ctx.scale(q, q);
  const rng = new RNG(seed + 23);
  const base = 600;
  ctx.fillStyle = sky.mid; ctx.fillRect(0, base - 6, SW, DH - base + 6);
  const o = () => ({ fill: sky.mid, rim: rgba(sky.rim, 0.75), rimW: 1.6, windows: rgba(sky.window, 0.85), stick: sky.mid, seed: rng.int(1, 99999) });
  let x = 0;
  const items = [];
  while (x < SW) {
    const k = rng.next();
    if (k < 0.34) { const w = rng.range(34, 60), h = rng.range(150, 300); items.push({ t: 'tower', x: x + w / 2, w, h }); x += w * rng.range(0.9, 1.5); }
    else if (k < 0.66) { const w = rng.range(70, 150), h = rng.range(70, 170); items.push({ t: 'house', x, w, h }); x += w * rng.range(0.82, 1.05); }
    else if (k < 0.82) { const w = rng.range(50, 86), h = rng.range(40, 60); items.push({ t: 'hut', x: x + w / 2, w, h }); x += w * rng.range(0.8, 1.2); }
    else { const w = rng.range(70, 120), h = rng.range(60, 100); items.push({ t: 'dome', x: x + w / 2, w, h }); x += w * rng.range(0.9, 1.3); }
  }
  for (const it of items) {
    const half = it.w;
    const cx = it.t === 'house' ? it.x + it.w / 2 : it.x;
    wrap(ctx, cx, half, (xx) => {
      const op = o();
      if (it.t === 'tower') sahelTower(ctx, xx, base, it.w, it.h, { ...op, lamp: sky.lamp });
      else if (it.t === 'house') parapetHouse(ctx, xx - it.w / 2, base, it.w, it.h, { ...op, finialGap: 15, finialH: 6 });
      else if (it.t === 'hut') { ctx.fillStyle = sky.mid; ctx.fillRect(xx - it.w * 0.4, base - it.h * 0.9, it.w * 0.8, it.h * 0.9); coneRoof(ctx, xx, base - it.h * 0.8, it.w, it.h * 1.1, { ...op, fill: css(mix(sky.mid, '#c08a52', 0.2)), thatch: true, cap: sky.mid, lamp: sky.tech }); }
      else { ctx.fillStyle = sky.mid; ctx.fillRect(xx - it.w / 2, base - it.h * 0.5, it.w, it.h * 0.5); dome(ctx, xx, base - it.h * 0.45, it.w * 0.9, it.h * 0.6, op); ctx.fillStyle = sky.lamp; ctx.fillRect(xx - 1, base - it.h * 1.22, 2, it.h * 0.1); }
    });
  }
  // masts carrying a cable line with gondolas
  ctx.strokeStyle = rgba(sky.mid, 0.95); ctx.lineWidth = 2;
  const masts = [];
  for (let m = 110; m < SW; m += 520) masts.push(m + rng.range(-40, 40));
  for (let i = 0; i < masts.length; i++) {
    const mx = masts[i], nx = i + 1 < masts.length ? masts[i + 1] : masts[0] + SW;
    ctx.fillStyle = sky.mid; ctx.fillRect(mx - 2.5, base - 330, 5, 330);
    ctx.beginPath(); ctx.moveTo(mx - 16, base - 322); ctx.lineTo(mx + 16, base - 322); ctx.stroke();
    ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(mx, base - 326); ctx.quadraticCurveTo((mx + nx) / 2, base - 268, nx, base - 326); ctx.stroke(); ctx.lineWidth = 2;
    if (nx > SW) { ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(mx - SW, base - 326); ctx.quadraticCurveTo((mx + nx) / 2 - SW, base - 268, nx - SW, base - 326); ctx.stroke(); ctx.lineWidth = 2; }
    bakeGlow(ctx, mx, base - 334, 12, '#ff5a6a', 0.7);
    const gx = lerp(mx, nx, 0.4), gy = base - 326 + 58 * 4 * 0.4 * 0.6 * 0.5 + 14;
    wrap(ctx, gx % SW, 20, (xx) => { ctx.fillStyle = sky.mid; ctx.beginPath(); ctx.ellipse(xx, gy + 12, 11, 7, 0, 0, TAU); ctx.fill(); ctx.fillRect(xx - 0.7, gy - 4, 1.4, 12); ctx.fillStyle = rgba(sky.window, 0.9); ctx.fillRect(xx - 6, gy + 10, 12, 2.4); });
  }
  hazeBottom(ctx, 470, DH, sky.midHaze, 0, 0.4);
  return c;
}

export function buildNear(sky, seed, q) {
  const c = makeCanvas(SW * q, DH * q), ctx = c.getContext('2d'); ctx.scale(q, q);
  const rng = new RNG(seed + 37);
  const base = 668;
  ctx.fillStyle = sky.near; ctx.fillRect(0, base - 8, SW, DH - base + 8);
  let x = 30;
  const o = () => ({ fill: sky.near, rim: rgba(sky.rim, 0.8), rimW: 2, windows: rgba(sky.window, 0.95), stick: css(mix(sky.near, '#000', 0.3)), seed: rng.int(1, 99999), detail: true });
  while (x < SW) {
    const k = rng.next();
    if (k < 0.22) {
      const s = rng.range(250, 340), sd = rng.int(1, 9999), cx = x + s * 0.3;
      wrap(ctx, cx, s * 0.7, (xx) => {
        const r = baobab(ctx, xx, base, s, { fill: sky.near, seed: sd, rim: rgba(sky.rim, 0.7), rimW: 2.2, fold: rgba('#000', 0.18) });
        // lanterns hang from the limbs
        const lr = new RNG(sd + 5);
        for (let i = 0; i < 5; i++) { const lx = xx + lr.range(-s * 0.4, s * 0.4), ly = base - r.th - lr.range(s * 0.02, s * 0.2); ctx.strokeStyle = sky.near; ctx.lineWidth = 1; const drop = lr.range(14, 40); ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly + drop); ctx.stroke(); ctx.fillStyle = sky.lamp; ctx.beginPath(); ctx.ellipse(lx, ly + drop + 4, 3.2, 4.4, 0, 0, TAU); ctx.fill(); bakeGlow(ctx, lx, ly + drop + 4, 22, sky.window, 0.55); }
      });
      x += s * rng.range(0.6, 0.9);
    } else if (k < 0.36) {
      const s = rng.range(150, 215), sd = rng.int(1, 9999), cx = x + s * 0.6;
      wrap(ctx, cx, s, (xx) => acacia(ctx, xx, base, s, { fill: sky.near, leaf: sky.leaf, seed: sd, rim: rgba(sky.rim, 0.6), rimW: 1.6 }));
      x += s * rng.range(1.0, 1.4);
    } else if (k < 0.62) {
      const w = rng.range(60, 90), h = rng.range(200, 330);
      wrap(ctx, x + w / 2, w, (xx) => sahelTower(ctx, xx, base, w, h, { ...o(), lamp: sky.lamp }));
      x += w * rng.range(1.0, 1.6);
    } else {
      const w = rng.range(130, 240), h = rng.range(90, 190), hx = x, op = o();
      wrap(ctx, hx + w / 2, w, (xx) => {
        parapetHouse(ctx, xx - w / 2, base, w, h, { ...op, finialGap: 26, finialH: 11 });
        // a painted band glows faintly along the wall
        ctx.fillStyle = rgba(sky.tech, 0.22); ctx.fillRect(xx - w / 2 + 6, base - h + 20, w - 12, 3);
        // awning
        if (op.seed % 3 === 0) { ctx.fillStyle = css(mix(sky.near, sky.midHaze, 0.5)); ctx.beginPath(); ctx.moveTo(xx - w * 0.3, base - 46); ctx.lineTo(xx + w * 0.2, base - 46); ctx.lineTo(xx + w * 0.26, base - 30); ctx.lineTo(xx - w * 0.36, base - 30); ctx.closePath(); ctx.fill(); }
      });
      x += w * rng.range(0.9, 1.15);
    }
  }
  // string lights swag across the whole strip
  ctx.strokeStyle = rgba('#000', 0.55); ctx.lineWidth = 1;
  for (let sx = 0; sx < SW; sx += 260) {
    const y0 = base - 150 - (sx % 3) * 22, sag = 38;
    ctx.beginPath(); ctx.moveTo(sx, y0); ctx.quadraticCurveTo(sx + 130, y0 + sag * 2, sx + 260, y0); ctx.stroke();
    for (let i = 1; i < 9; i++) { const t = i / 9, lx = sx + 260 * t, ly = y0 + sag * 2 * 2 * t * (1 - t); ctx.fillStyle = i % 3 ? sky.lamp : sky.tech; ctx.beginPath(); ctx.arc(lx, ly + 2, 1.8, 0, TAU); ctx.fill(); bakeGlow(ctx, lx, ly + 2, 9, i % 3 ? sky.window : sky.tech, 0.5); }
  }
  hazeBottom(ctx, 520, DH, sky.nearHaze, 0, 0.42);
  return c;
}

export function buildClouds(sky, seed) {
  const W = 2048, H = 420, c = makeCanvas(W, H), ctx = c.getContext('2d');
  const rng = new RNG(seed + 51);
  const bands = [0.2, 0.42, 0.6, 0.78];
  for (let i = 0; i < 22; i++) {
    const band = bands[i % bands.length];
    const cy = (band + rng.range(-0.07, 0.07)) * H, len = rng.range(320, 1000), th = rng.range(10, 30) * (0.55 + cy / H), cx = rng.range(0, W);
    const lobes = 7 + rng.int(0, 7);
    for (const off of [0, -W, W]) {
      for (let k = 0; k < lobes; k++) {
        const lx = cx + off + (k / (lobes - 1) - 0.5) * len + rng.range(-30, 30), ly = cy + rng.range(-th * 0.4, th * 0.4);
        const rx = (len / lobes) * rng.range(0.9, 1.7), ry = th * rng.range(0.5, 1.1);
        const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, rx);
        const a = rng.range(0.1, 0.24);
        g.addColorStop(0, rgba(sky.cloudTop, a)); g.addColorStop(1, rgba(sky.cloudTop, 0));
        ctx.save(); ctx.translate(lx, ly); ctx.scale(1, ry / rx); ctx.translate(-lx, -ly); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, rx, 0, TAU); ctx.fill(); ctx.restore();
        // under-lighting from the low sun
        const g2 = ctx.createRadialGradient(lx, ly + ry * 0.7, 0, lx, ly + ry * 0.7, rx * 0.9);
        g2.addColorStop(0, rgba(sky.cloudLit, a * 1.25)); g2.addColorStop(1, rgba(sky.cloudLit, 0));
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(lx, ly + ry * 0.7); ctx.scale(1, (ry * 0.42) / (rx * 0.9)); ctx.translate(-lx, -(ly + ry * 0.7)); ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(lx, ly + ry * 0.7, rx * 0.9, 0, TAU); ctx.fill(); ctx.restore();
      }
    }
  }
  return c;
}

export function buildStars(sky, seed) {
  const W = 1024, H = 360, c = makeCanvas(W, H), ctx = c.getContext('2d');
  const rng = new RNG(seed + 77);
  for (let i = 0; i < 120; i++) {
    const y = Math.pow(rng.next(), 2.2) * H, big = rng.chance(0.08), a = (1 - y / H) * (big ? 1 : rng.range(0.15, 0.7)) * sky.stars, r = big ? rng.range(1.1, 1.6) : rng.range(0.4, 1.0);
    ctx.fillStyle = `rgba(255,${230 + rng.int(0, 25)},${200 + rng.int(0, 55)},${a})`;
    ctx.beginPath(); ctx.arc(rng.range(0, W), y, r, 0, TAU); ctx.fill();
  }
  return c;
}

export class Backdrop {
  constructor(biomeKey, seed, pxHeight) {
    this.sky = SKIES[biomeKey] || SKIES.clay;
    this.seed = seed; this.key = biomeKey;
    const q = clamp(pxHeight / DH, 0.5, 2);
    this.q = q;
    this.far = buildFar(this.sky, seed, q * 0.6);
    const stone = this.sky.style === 'stone';
    this.mid = (stone ? buildMidStone : buildMid)(this.sky, seed, q * 0.8);
    this.near = (stone ? buildNearStone : buildNear)(this.sky, seed, q);
    this.clouds = buildClouds(this.sky, seed);
    this.stars = buildStars(this.sky, seed);
    this.sunGlow = this.makeSun();
    this.craft = [];
    const rng = new RNG(seed + 91);
    for (let i = 0; i < 5; i++) this.craft.push({ x: rng.next(), y: rng.range(0.18, 0.5), v: rng.range(0.006, 0.02) * rng.sign(), s: rng.range(0.6, 1.2), ph: rng.next() * 9 });
    this.birds = { t: rng.range(3, 9), x: -1, y: 0.3, dir: 1 };
  }
  // the strips are the largest canvases in the game: hand their memory back as soon as a level is left
  dispose() { for (const k of ['far', 'mid', 'near', 'clouds', 'stars', 'sunGlow', 'skyCv', 'vig']) { freeCanvas(this[k]); } this.skyCv = null; this.vig = null; this.dead = true; }
  makeSun() {
    const s = this.sky.sun, n = 512, c = makeCanvas(n, n), ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    const [r, gg, b] = hex(s.glow);
    g.addColorStop(0, `rgba(${r},${gg},${b},0.95)`); g.addColorStop(0.12, `rgba(${r},${gg},${b},0.6)`); g.addColorStop(0.35, `rgba(${r},${gg},${b},0.2)`); g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, n, n);
    return c;
  }

  // The sky itself (gradient, stars, sun or moon, rays) never changes, so it is painted once at half
  // resolution and stretched: it is all soft gradients and costs one blit per frame.
  buildSky(w, h) {
    const sky = this.sky, k = h / DH, sc = 0.5;
    const c = makeCanvas(w * sc, h * sc), ctx = c.getContext('2d');
    ctx.scale(sc, sc);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    for (const [t, col] of sky.stops) g.addColorStop(t, col);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.9;
    const sw = this.stars.width * k;
    for (let x = 0; x < w; x += sw) ctx.drawImage(this.stars, x, 0, sw, this.stars.height * k);
    ctx.globalAlpha = 1;
    const s = sky.sun, sunX = w * s.x, sunY = h * s.y;
    this.sunPos = [sunX, sunY];
    const gr = s.r * k * 7;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(this.sunGlow, sunX - gr, sunY - gr, gr * 2, gr * 2); ctx.restore();
    ctx.fillStyle = s.core; ctx.beginPath(); ctx.arc(sunX, sunY, s.r * k, 0, TAU); ctx.fill();
    if (s.moon) {
      // maria as soft low-contrast blotches, and a darker limb so the disc reads as a sphere
      const R = s.r * k;
      ctx.save(); ctx.beginPath(); ctx.arc(sunX, sunY, R, 0, TAU); ctx.clip();
      const seas = [[-0.28, -0.3, 0.34], [0.12, -0.42, 0.22], [0.3, 0.05, 0.3], [-0.1, 0.25, 0.26], [-0.45, 0.2, 0.18], [0.42, 0.42, 0.16], [0.05, 0.6, 0.2]];
      for (const [mx, my, mr] of seas) { const g2 = ctx.createRadialGradient(sunX + mx * R, sunY + my * R, 0, sunX + mx * R, sunY + my * R, mr * R); g2.addColorStop(0, 'rgba(120,146,184,0.34)'); g2.addColorStop(0.7, 'rgba(120,146,184,0.2)'); g2.addColorStop(1, 'rgba(120,146,184,0)'); ctx.fillStyle = g2; ctx.fillRect(sunX - R, sunY - R, R * 2, R * 2); }
      const lg = ctx.createRadialGradient(sunX - R * 0.25, sunY - R * 0.25, R * 0.4, sunX, sunY, R);
      lg.addColorStop(0, 'rgba(40,60,110,0)'); lg.addColorStop(1, 'rgba(40,60,110,0.32)'); ctx.fillStyle = lg; ctx.fillRect(sunX - R, sunY - R, R * 2, R * 2);
      ctx.restore();
    }
    this.drawRays(ctx, w, h, 0, k);
    this.skyCv = c; this.skyW = w; this.skyH = h;
  }

  // Draw into the playfield rectangle (0,0,w,h) in CSS pixels.
  draw(ctx, w, h, cam, L, time, refY) {
    const sky = this.sky, k = h / DH;
    if (!this.skyCv || this.skyW !== w || this.skyH !== h) this.buildSky(w, h);
    ctx.drawImage(this.skyCv, 0, 0, w, h);
    const dy = (cam.y - refY) * L.scale; // positive when the camera is below the reference level
    // clouds drift slowly
    const cw = this.clouds.width * k * 1.15, chh = this.clouds.height * k * 1.15;
    const cx = -(((cam.x * L.scale * 0.02) + time * 5 * k) % cw);
    for (let x = cx - cw; x < w; x += cw) ctx.drawImage(this.clouds, x, h * 0.1 - dy * 0.02, cw, chh);
    // layers
    this.strip(ctx, this.far, w, h, cam, L, 0.05, dy * 0.04, k);
    this.drawCraft(ctx, w, h, time, k, dy);
    this.strip(ctx, this.mid, w, h, cam, L, 0.13, dy * 0.09, k);
    this.strip(ctx, this.near, w, h, cam, L, 0.27, dy * 0.17, k);
  }
  strip(ctx, cv, w, h, cam, L, factor, yoff, k) {
    const sw = SW * k, shh = DH * k;
    const x0 = -((cam.x * L.scale * factor) % sw);
    const y = h - shh - yoff + (DH - 720) * k;
    for (let x = x0 - (x0 > 0 ? sw : 0); x < w; x += sw) ctx.drawImage(cv, x, Math.round(y), sw + 1, Math.ceil(shh));
    if (y + shh < h) { ctx.fillStyle = cv === this.near ? this.sky.nearHaze : cv === this.mid ? this.sky.midHaze : this.sky.farHaze; ctx.fillRect(0, y + shh - 1, w, h - (y + shh) + 1); }
  }
  // Crepuscular rays: a few broad shafts of uneven width, painted on a small canvas and stretched so the
  // edges melt into the air instead of reading as cut-out wedges.
  drawRays(ctx, w, h, time, k) {
    const [sx, sy] = this.sunPos, s = this.sky.sun;
    if (s.moon) return;
    const q = 1 / 12, c = makeCanvas(Math.ceil(w * q), Math.ceil(h * q)), x = c.getContext('2d');
    x.scale(q, q); x.globalCompositeOperation = 'lighter';
    const R = Math.max(w, h) * 0.95, [r, gg, b] = hex(s.glow), rng = new RNG(this.seed + 5);
    const shafts = [-3.0, -2.72, -2.4, -2.05, -1.66, -1.24, -0.7];
    for (const a0 of shafts) {
      const a = a0 + rng.range(-0.09, 0.09), half = rng.range(0.035, 0.085), reach = R * rng.range(0.6, 1), str = rng.range(0.55, 1);
      for (const [wk, ak] of [[1, 0.028], [0.62, 0.03], [0.3, 0.034]]) { // nested: brightest along the core of each shaft
        const g = x.createRadialGradient(sx, sy, 0, sx, sy, reach);
        g.addColorStop(0, `rgba(${r},${gg},${b},${ak * str * 1.5})`); g.addColorStop(0.45, `rgba(${r},${gg},${b},${ak * str * 0.7})`); g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
        x.fillStyle = g;
        x.beginPath(); x.moveTo(sx, sy); x.arc(sx, sy, reach, a - half * wk, a + half * wk); x.closePath(); x.fill();
      }
    }
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c, 0, 0, c.width / q, c.height / q);
    ctx.restore();
  }
  // A veil of warm haze and a vignette drawn over the finished scene.
  drawFront(ctx, w, h) {
    const [sx, sy] = this.sunPos || [w * 0.7, h * 0.65], s = this.sky.sun;
    const R = h * 0.7;
    if (this.lowFx) { if (this.vig) ctx.drawImage(this.vig, 0, 0, w, h); return; }
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = s.moon ? 0.1 : 0.13;
    ctx.drawImage(this.sunGlow, sx - R, sy - R, R * 2, R * 2);
    ctx.restore();
    if (!this.vig || this.vig.width !== Math.ceil(w / 4)) {
      const c = makeCanvas(w / 4, h / 4), x = c.getContext('2d');
      const g = x.createRadialGradient(c.width / 2, c.height * 0.48, c.height * 0.42, c.width / 2, c.height / 2, Math.hypot(c.width, c.height) * 0.56);
      g.addColorStop(0, 'rgba(12,6,24,0)'); g.addColorStop(1, 'rgba(12,6,24,0.5)');
      x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
      this.vig = c;
    }
    ctx.drawImage(this.vig, 0, 0, w, h);
  }
  drawCraft(ctx, w, h, time, k, dy) {
    const sky = this.sky;
    for (const c of this.craft) {
      const x = ((((c.x + time * c.v) % 1.2) + 1.2) % 1.2 - 0.1) * w, y = h * c.y + Math.sin(time * 0.7 + c.ph) * 4 - dy * 0.06;
      const s = c.s * k * 1.2, d = c.v > 0 ? 1 : -1;
      ctx.fillStyle = rgba(sky.mid, 0.9);
      ctx.beginPath(); ctx.ellipse(x, y, 13 * s, 4.2 * s, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - d * 12 * s, y); ctx.lineTo(x - d * 21 * s, y - 5 * s); ctx.lineTo(x - d * 9 * s, y - 2 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = rgba(sky.window, 0.95); ctx.fillRect(x + d * 4 * s, y - 1.2 * s, 5 * s, 1.6 * s);
      if (Math.sin(time * 4 + c.ph) > 0.2) { ctx.fillStyle = 'rgba(255,90,110,0.95)'; ctx.beginPath(); ctx.arc(x - d * 19 * s, y - 5 * s, 1.4 * s, 0, TAU); ctx.fill(); }
    }
  }
}
