// Level rendering. Static art is painted once into cached chunk canvases (a back layer for interiors and
// street facades, a front layer for the solid masses and platforms) and blitted each frame. Water and
// lamp light are drawn live on top.
import { TILE } from './config.js';
import { EMPTY, SOLID, PLAT, MAT } from './level.js';
import { makeCanvas, freeCanvas, hash2, clamp, lerp, rgba, mix, css, TAU, RNG, hex } from './util.js';
import { grainTile, motifBand, baobab, acacia, bakeGlow, euphorbia, kopje, conicalTower, coneRoof, birdStele } from './paint.js';
import { glowSprite } from './fx.js';

const T = TILE, CHUNK = 512;

export const BIOMES = {
  clay: {
    adobeLit: '#96503a', adobeShade: '#5a2c33', adobeLip: '#eda465', adobeLipHi: '#ffdca6', edge: '#1f0f1a',
    earth: '#4b2a28', earthDeep: '#170c14', earthLip: '#b9794f', earthLipHi: '#e3ad7c', stone: '#6b4a44',
    facade: '#5b3244', facadeAlt: '#684050', facadeDark: '#3a1f31', facadeTrim: '#7b4a55',
    room: '#33192f', roomLow: '#44243a', roomTrim: '#5a3046', roomDark: '#231126',
    wood: '#3b2218', woodHi: '#7d4c2e', plank: '#6a422c', plankHi: '#b98455', rope: '#d8c39a',
    cloth: ['#2f4494', '#e6a23c', '#b53d3a', '#2a8f8a', '#ead9b5'],
    paint: ['#ead9b5', '#2f4494', '#c9552f', '#2a8f8a', '#e6a23c'],
    lamp: '#ffcf7a', tech: '#58e6d4', windowLit: '#ffc56b', rim: '#ffb574',
    waterTop: '#f29a78', waterMid: '#4a2760', waterDeep: '#120920', waterGlint: '#ffe0b0',
    ambient: '#ff9a6a', ambientAmt: 0.06, kind: 'adobe',
  },
  stone: {
    adobeLit: '#4d586c', adobeShade: '#252b3e', adobeLip: '#8ea2b8', adobeLipHi: '#d8e8f6', edge: '#070a13',
    earth: '#1f2633', earthDeep: '#090c15', earthLip: '#55677a', earthLipHi: '#95abc0', stone: '#39424f',
    facade: '#1f283c', facadeAlt: '#27324a', facadeDark: '#111828', facadeTrim: '#3a4660',
    room: '#151b2b', roomLow: '#1d2537', roomTrim: '#2e3953', roomDark: '#0b0f1a',
    wood: '#2a1d18', woodHi: '#6a4a34', plank: '#4a3a30', plankHi: '#8a6c52', rope: '#b9aa8a',
    cloth: ['#3a56b0', '#e6a23c', '#b53d3a', '#2a8f8a', '#d9ccb0'],
    paint: ['#cfc6b0', '#e6a23c', '#3a56b0', '#2a8f8a', '#b53d3a'],
    lamp: '#ffcf7a', tech: '#ffc76a', windowLit: '#ffc56b', rim: '#a9d4ff',
    waterTop: '#8fc4d0', waterMid: '#163a55', waterDeep: '#040a16', waterGlint: '#e8f6ff',
    ambient: '#5f7fd0', ambientAmt: 0.2, kind: 'stone',
  },
};
BIOMES.boss = { ...BIOMES.stone, adobeLit: '#5a4048', adobeShade: '#2a1820', adobeLip: '#c98a66', adobeLipHi: '#ffd2a0', earth: '#2a1a1e', earthDeep: '#0e070b', earthLip: '#8a5a48', earthLipHi: '#d09a78', facade: '#2a1620', facadeAlt: '#341c26', facadeDark: '#160b12', tree: '#3a1820', rim: '#ff9a52', tech: '#ff6a4e', ambient: '#ff7a4a', ambientAmt: 0.12, waterTop: '#f29a78' };

// ---------------------------------------------------------------- dressing: decide what decorates the level
export function dress(lvl) {
  const W = lvl.w, H = lvl.h, t = lvl.t;
  const runTop = new Int16Array(W * H).fill(-1), runBot = new Int16Array(W * H).fill(-1);
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H) {
      if (t[y * W + x] === SOLID) { let y1 = y; while (y1 + 1 < H && t[(y1 + 1) * W + x] === SOLID) y1++; for (let k = y; k <= y1; k++) { runTop[k * W + x] = y; runBot[k * W + x] = y1; } y = y1 + 1; } else y++;
    }
  }
  const surf = new Int16Array(W);
  for (let x = 0; x < W; x++) { let y = 0; while (y < H && t[y * W + x] !== SOLID) y++; surf[x] = y; }
  const platKind = new Uint8Array(W * H);
  const rng = new RNG(lvl.seed * 31 + 5);
  const facades = [], trees = [], posts = [], lights = [], stalls = [], boats = [];
  for (const d of lvl.decor) {
    const tx = Math.round(d.x / T), ty = Math.round(d.y / T);
    if (d.type === 'stall') { for (let i = 0; i < d.len; i++) platKind[(ty - 4) * W + tx + i] = 1; stalls.push({ x: tx, y: ty, len: d.len, seed: rng.int(1, 1e6) }); }
    else if (d.type === 'boat') { for (let i = 0; i < d.len; i++) platKind[ty * W + tx + i] = 2; boats.push({ x: tx, y: ty, len: d.len, seed: rng.int(1, 1e6) }); }
  }
  const occupied = (x0, x1) => stalls.some((s) => s.x < x1 + 1 && s.x + s.len > x0 - 1);
  const stone = lvl.biome !== 'clay';
  // street level beside every column: buildings carry no windows or friezes below it, only a plain footing
  const street = new Int16Array(W).fill(H), lft = new Int16Array(W).fill(-1), rgt = new Int16Array(W).fill(-1);
  const earthTop = (x) => surf[x] < H && lvl.matAt(x, surf[x]) === MAT.earth;
  for (let x = 0, last = -1; x < W; x++) { if (earthTop(x)) last = surf[x]; lft[x] = last; }
  for (let x = W - 1, last = -1; x >= 0; x--) { if (earthTop(x)) last = surf[x]; rgt[x] = last; }
  for (let x = 0; x < W; x++) street[x] = lft[x] < 0 ? (rgt[x] < 0 ? H : rgt[x]) : rgt[x] < 0 ? lft[x] : Math.max(lft[x], rgt[x]);
  const nearPost = (x) => lvl.items.some((it) => it.type === 'post' && Math.abs(it.x / T - x) < 2.4);
  const eff = Int16Array.from(surf), wetCol = new Uint8Array(W);
  for (const w of lvl.water) for (let tx = Math.max(0, Math.floor(w.x0 / T)); tx < Math.min(W, Math.ceil(w.x1 / T)); tx++) { eff[tx] = Math.round(w.y / T - 1.4); wetCol[tx] = 1; }
  for (const sg of lvl.segments) {
    if (!['start', 'street', 'stairs', 'arena', 'exit', 'canal', 'terraces', 'court'].includes(sg.kind)) continue;
    let x = sg.x0 + rng.int(0, 2);
    while (x < sg.x1 - 3) {
      const r = rng.next();
      if (r < 0.66) {
        const w = rng.int(5, 9);
        if (x + w > sg.x1) break;
        let lo = 0, hi = H;
        let wetF = false;
        for (let i = x; i < x + w; i++) { lo = Math.max(lo, eff[i]); hi = Math.min(hi, eff[i]); if (wetCol[i]) wetF = true; }
        if (lo - hi > 2 || (wetF && stone)) { x++; continue; }
        facades.push({ x, y: lo, w, h: rng.int(5, 9), seed: rng.int(1, 1e6), wet: wetF, kind: stone ? rng.weighted([['rondavel', 4], ['kopje', 3], ['ruin', 3]]) : 'house' });
        x += w + rng.int(0, 2);
      } else if (r < 0.84) {
        if (Math.abs(surf[x + 1] - surf[x]) > 1 || surf[x + 1] > sg.y + 2 || nearPost(x + 1.5)) { x++; continue; }
        trees.push({ x: x + 1.5, y: surf[x + 1], kind: stone ? (rng.chance(0.4) ? 'baobab' : 'euphorbia') : rng.chance(0.45) ? 'baobab' : 'acacia', s: rng.range(205, 285), seed: rng.int(1, 1e6) });
        x += rng.int(3, 5);
      } else {
        if (surf[x] <= sg.y + 1 && !occupied(x, x)) posts.push({ x: x + 0.5, y: surf[x], seed: rng.int(1, 1e6) });
        x += rng.int(2, 4);
      }
    }
  }
  for (const p of posts) lights.push({ x: p.x * T + 16, y: p.y * T - 4.1 * T, r: 120, color: 'lamp', ph: rng.next() * 9 });
  for (const bt of boats) lights.push({ x: (bt.x + bt.len) * T + 25, y: bt.y * T - 9, r: 40, color: 'tech', ph: rng.next() * 9 });
  lvl.art = { runTop, runBot, surf, street, platKind, facades, trees, posts, lights, stalls, boats, roomDecor: new Map() };
}

// Dry-stone coursing for a wall the caller has already filled and clipped: thin courses of uneven blocks,
// each a slightly different grey, bed joints wandering a little from stone to stone.
function dryStone(ctx, x, y, w, h, seed) {
  const ch = 10.5;
  for (let r = 0, yy = y; yy < y + h; r++, yy += ch) {
    const row = seed + r * 7;
    let bx = x - hash2(row, 2, 21) * 22;
    while (bx < x + w) {
      const key = Math.round(bx), len = 11 + hash2(key, row, 22) * 25, v = hash2(key, row, 23), jy = (hash2(key, row, 24) - 0.5) * 2.4;
      ctx.fillStyle = v > 0.5 ? `rgba(190,215,255,${(v - 0.5) * 0.15})` : `rgba(4,6,14,${(0.5 - v) * 0.3})`;
      ctx.fillRect(bx, yy + jy, len, ch);
      ctx.fillStyle = 'rgba(4,6,14,0.3)';
      ctx.fillRect(bx + len - 1.1, yy + 1 + jy, 1.1, ch - 2);
      ctx.fillRect(bx, yy + ch - 1.1 + jy, len, 1.1);
      bx += len;
    }
  }
}

function finial(ctx, x, y, w, h) { ctx.beginPath(); ctx.moveTo(x - w, y + 1); ctx.quadraticCurveTo(x - w * 0.55, y - h * 0.62, x, y - h); ctx.quadraticCurveTo(x + w * 0.55, y - h * 0.62, x + w, y + 1); ctx.closePath(); ctx.fill(); }

function toronRow(ctx, x0, x1, y, b, size = 1) {
  for (let x = x0; x <= x1; x += 16 * size) {
    ctx.fillStyle = 'rgba(15,6,14,0.32)'; ctx.fillRect(x - 3.2 * size, y + 1.6 * size, 5 * size, 7 * size);
    ctx.fillStyle = b.wood; ctx.beginPath(); ctx.arc(x, y, 2.9 * size, 0, TAU); ctx.fill();
    ctx.fillStyle = b.woodHi; ctx.beginPath(); ctx.arc(x + 0.7 * size, y - 0.8 * size, 1.3 * size, 0, TAU); ctx.fill();
  }
}

function lattice(ctx, x, y, w, h, col) {
  ctx.strokeStyle = col; ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 1; i < 3; i++) { ctx.moveTo(x + (w * i) / 3, y); ctx.lineTo(x + (w * i) / 3, y + h); }
  ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2);
  ctx.stroke();
}

// ---------------------------------------------------------------- street facades (background houses)
function drawStoneFacade(ctx, f, b, lights) {
  const rng = new RNG(f.seed);
  const x = f.x * T, base = f.y * T + 4, w = f.w * T, cx = x + w / 2;
  ctx.save();
  if (f.kind === 'kopje') {
    kopje(ctx, cx, base, w * 0.95, { fill: b.facade, seed: f.seed, rim: rgba(b.rim, 0.5), rimW: 2.2, shade: 'rgba(4,6,14,0.3)' });
  } else if (f.kind === 'rondavel') {
    const h = Math.min(f.h, 7) * T, wallH = h * 0.42, ww = w * 0.74;
    // clay drum
    ctx.fillStyle = b.facadeAlt; ctx.fillRect(cx - ww / 2, base - wallH, ww, wallH + T);
    motifBand(ctx, cx - ww / 2, base - wallH + 10, ww, 14, rng.int(1, 999), [css(mix(b.paint[0], b.facadeAlt, 0.55)), css(mix(b.paint[1 + rng.int(0, 3)], b.facadeAlt, 0.45)), css(mix(b.paint[2], b.facadeAlt, 0.45))], rgba(b.edge, 0.7));
    ctx.fillStyle = b.facadeDark; ctx.beginPath(); ctx.moveTo(cx - 20, base); ctx.lineTo(cx - 20, base - wallH * 0.5); ctx.quadraticCurveTo(cx, base - wallH * 0.86, cx + 20, base - wallH * 0.5); ctx.lineTo(cx + 20, base); ctx.closePath(); ctx.fill();
    ctx.fillStyle = rgba(b.windowLit, 0.85); ctx.beginPath(); ctx.moveTo(cx - 13, base); ctx.lineTo(cx - 13, base - wallH * 0.46); ctx.quadraticCurveTo(cx, base - wallH * 0.72, cx + 13, base - wallH * 0.46); ctx.lineTo(cx + 13, base); ctx.closePath(); ctx.fill();
    bakeGlow(ctx, cx, base - wallH * 0.3, 70, b.windowLit, 0.4); lights.push({ x: cx, y: base - wallH * 0.3, r: 120, color: 'window', ph: rng.next() * 9 });
    // thatch: straw courses with a ragged eave; a ring of small lights is woven in a third of the way up
    const rh = h - wallH, ry = base - wallH + 4;
    coneRoof(ctx, cx, ry, ww * 1.24, rh, { fill: css(mix(b.facade, '#8a7650', 0.46)), thatch: true, seed: f.seed, rim: rgba(b.rim, 0.5), rimW: 2, cap: b.facadeAlt });
    ctx.fillStyle = rgba(b.tech, 0.6); for (let i = 0; i < 9; i++) { const u = (i - 4) / 4; ctx.fillRect(cx + u * ww * 0.44 - 2, ry - rh * 0.3 + u * u * 3, 4, 2); }
    ctx.fillStyle = b.lamp; ctx.beginPath(); ctx.arc(cx, ry - rh - 3, 3, 0, TAU); ctx.fill(); bakeGlow(ctx, cx, ry - rh - 3, 20, b.lamp, 0.5);
  } else { // a standing run of the old wall with a conical tower
    const h = f.h * T * 0.8, top = base - h;
    ctx.fillStyle = b.facadeAlt;
    ctx.beginPath(); ctx.moveTo(x, base + T); ctx.lineTo(x + 8, top + 12); ctx.quadraticCurveTo(x + 10, top, x + 26, top); ctx.lineTo(x + w - 26, top + 10); ctx.quadraticCurveTo(x + w - 8, top + 12, x + w - 4, top + 30); ctx.lineTo(x + w, base + T); ctx.closePath(); ctx.fill();
    ctx.save(); ctx.clip();
    dryStone(ctx, x, top - 4, w, h + T + 8, f.seed % 977);
    // chevron course with an inlaid line of light
    ctx.strokeStyle = rgba(b.edge, 0.6); ctx.lineWidth = 5; ctx.beginPath(); for (let i = 0; i <= w / 12; i++) ctx.lineTo(x + 10 + i * 12, top + 22 + (i % 2 ? 0 : 9)); ctx.stroke();
    ctx.strokeStyle = rgba(b.tech, 0.75); ctx.lineWidth = 1.6; ctx.beginPath(); for (let i = 0; i <= w / 12; i++) ctx.lineTo(x + 10 + i * 12, top + 22 + (i % 2 ? 0 : 9)); ctx.stroke();
    ctx.restore();
    conicalTower(ctx, x + w * (0.25 + rng.next() * 0.5), base + T, 74, h * 1.25 + T, { fill: b.facade, blocks: 'rgba(4,6,14,0.34)', seed: f.seed % 97, band: rgba(b.tech, 0.8), rim: rgba(b.rim, 0.5), rimW: 2.2 });
  }
  const sg = ctx.createLinearGradient(0, base - f.h * T, 0, base);
  sg.addColorStop(0, 'rgba(6,8,18,0)'); sg.addColorStop(1, 'rgba(6,8,18,0.4)');
  ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = sg; ctx.fillRect(x - 60, base - f.h * T - 80, w + 120, f.h * T + 80 + T);
  ctx.restore();
}

function drawFacade(ctx, f, b, lights) {
  if (f.kind && f.kind !== 'house') return drawStoneFacade(ctx, f, b, lights);
  const rng = new RNG(f.seed);
  const x = f.x * T, base = f.y * T, w = f.w * T, h = f.h * T, top = base - h;
  const wall = rng.chance(0.5) ? b.facade : b.facadeAlt;
  const bat = 5, foot = f.wet ? 2.4 * T : T; // a house on the canal runs its wall down into the water
  ctx.save();
  ctx.lineJoin = 'round';
  // body
  ctx.fillStyle = wall;
  ctx.beginPath(); ctx.moveTo(x, base + foot); ctx.lineTo(x + bat, top); ctx.lineTo(x + w - bat, top); ctx.lineTo(x + w, base + foot); ctx.closePath(); ctx.fill();
  // parapet finials and pilasters that rise through it
  const np = Math.max(2, Math.round(f.w / 2.5));
  for (let i = 0; i <= f.w * 2; i++) { const fx = x + bat + (i / (f.w * 2)) * (w - 2 * bat); finial(ctx, fx, top, 5.5, 11 + (i % 2) * 3); }
  ctx.fillStyle = css(mix(wall, '#fff', 0.06));
  for (let i = 0; i <= np; i++) {
    const px = x + bat + 4 + (i / np) * (w - 2 * bat - 8);
    ctx.fillRect(px - 5, top - 2, 10, h + foot);
    ctx.fillStyle = css(mix(wall, '#fff', 0.06)); finial(ctx, px, top - 2, 7, 22);
    ctx.fillStyle = 'rgba(15,6,14,0.22)'; ctx.fillRect(px - 7, top, 2, h + foot);
    ctx.fillStyle = css(mix(wall, '#fff', 0.06));
  }
  // frieze under the parapet
  const pc = b.paint, bandSeed = rng.int(1, 999);
  motifBand(ctx, x + bat + 8, top + 14, w - 2 * bat - 16, 12, bandSeed, [css(mix(pc[0], wall, 0.45)), css(mix(pc[1 + (bandSeed % 3)], wall, 0.35)), css(mix(pc[2 + (bandSeed % 3)], wall, 0.35))], rgba(b.edge, 0.7));
  // toron rows
  for (let ry = top + 46; ry < base - 80; ry += 70) toronRow(ctx, x + 18, x + w - 18, ry, b, 1);
  // door
  const dw = 44, dh = 86, dx = x + w * (0.3 + rng.next() * 0.4) - dw / 2;
  if (f.wet) { // an arched boat gate running down into the water, with a lamp inside
    ctx.fillStyle = css(mix(wall, '#fff', 0.1)); ctx.beginPath(); ctx.moveTo(dx - 9, base + foot); ctx.lineTo(dx - 9, base - dh * 0.5 + 14); ctx.quadraticCurveTo(dx + dw / 2, base - dh * 0.5 - 32, dx + dw + 9, base - dh * 0.5 + 14); ctx.lineTo(dx + dw + 9, base + foot); ctx.closePath(); ctx.fill();
    ctx.fillStyle = b.facadeDark; ctx.beginPath(); ctx.moveTo(dx, base + foot); ctx.lineTo(dx, base - dh * 0.5 + 16); ctx.quadraticCurveTo(dx + dw / 2, base - dh * 0.5 - 20, dx + dw, base - dh * 0.5 + 16); ctx.lineTo(dx + dw, base + foot); ctx.closePath(); ctx.fill();
    ctx.fillStyle = b.lamp; ctx.beginPath(); ctx.ellipse(dx + dw / 2, base - dh * 0.5 + 12, 3.2, 4.6, 0, 0, TAU); ctx.fill(); bakeGlow(ctx, dx + dw / 2, base - dh * 0.5 + 14, 44, b.lamp, 0.42);
    lights.push({ x: dx + dw / 2, y: base - dh * 0.5 + 12, r: 90, color: 'lamp', ph: rng.next() * 9 });
  } else {
  ctx.fillStyle = css(mix(wall, '#fff', 0.1)); ctx.beginPath(); ctx.moveTo(dx - 7, base); ctx.lineTo(dx - 7, base - dh + 14); ctx.quadraticCurveTo(dx + dw / 2, base - dh - 30, dx + dw + 7, base - dh + 14); ctx.lineTo(dx + dw + 7, base); ctx.closePath(); ctx.fill();
  ctx.fillStyle = b.facadeDark; ctx.beginPath(); ctx.moveTo(dx, base); ctx.lineTo(dx, base - dh + 16); ctx.quadraticCurveTo(dx + dw / 2, base - dh - 18, dx + dw, base - dh + 16); ctx.lineTo(dx + dw, base); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = b.wood; ctx.fillRect(dx + 3, base - dh, dw - 6, dh);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.2; for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(dx + 3 + (i * (dw - 6)) / 5, base - dh); ctx.lineTo(dx + 3 + (i * (dw - 6)) / 5, base); ctx.stroke(); }
  ctx.fillStyle = b.woodHi; for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(dx + 11 + i * 11, base - 14 - j * 17, 1.6, 0, TAU); ctx.fill(); }
  ctx.restore();
  }
  // windows, some lit
  const rows = f.h >= 7 ? 2 : 1;
  for (let r = 0; r < rows; r++) {
    const wy = top + 64 + r * 84;
    const n = Math.max(1, Math.floor(f.w / 2.6));
    for (let i = 0; i < n; i++) {
      if (rng.chance(0.25)) continue;
      const wx = x + 26 + (i + 0.5) * ((w - 52) / n) - 9;
      if (wy + 30 > base - dh - 26 && wx + 18 > dx - 12 && wx < dx + dw + 12) continue;
      const lit = rng.chance(0.4);
      ctx.fillStyle = css(mix(wall, '#000', 0.25)); ctx.fillRect(wx - 3, wy - 3, 24, 30);
      ctx.fillStyle = lit ? b.windowLit : b.facadeDark; ctx.fillRect(wx, wy, 18, 24);
      lattice(ctx, wx, wy, 18, 24, lit ? 'rgba(90,40,20,0.9)' : 'rgba(0,0,0,0.4)');
      ctx.fillStyle = css(mix(wall, '#fff', 0.12)); ctx.fillRect(wx - 5, wy + 24, 28, 3.5);
      if (lit) { bakeGlow(ctx, wx + 9, wy + 12, 46, b.windowLit, 0.32); lights.push({ x: wx + 9, y: wy + 12, r: 70, color: 'window', ph: rng.next() * 9 }); }
    }
  }
  // cloth awning over the door
  if (rng.chance(0.6) && !f.wet) {
    const c1 = b.cloth[rng.int(0, 3)], c2 = b.cloth[4];
    const ax = dx - 22, aw = dw + 44, ay = base - dh - 22;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(ax + 8, ay); ctx.lineTo(ax + aw - 8, ay); ctx.lineTo(ax + aw, ay + 22); for (let i = 6; i >= 0; i--) ctx.quadraticCurveTo(ax + (aw * (i + 0.5)) / 7, ay + 30, ax + (aw * i) / 7, ay + 22); ctx.closePath(); ctx.clip();
    for (let i = 0; i < 12; i++) { ctx.fillStyle = css(mix(i % 2 ? c1 : c2, wall, 0.4)); ctx.fillRect(ax + (i * aw) / 12, ay, aw / 12 + 1, 34); }
    ctx.fillStyle = 'rgba(15,6,14,0.28)'; ctx.fillRect(ax, ay + 16, aw, 20);
    ctx.restore();
  }
  // a lantern by the door
  if (rng.chance(0.7) && !f.wet) { const lx = dx + dw + 18, ly = base - dh + 6; ctx.strokeStyle = b.wood; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(lx - 10, ly - 12); ctx.lineTo(lx, ly - 12); ctx.lineTo(lx, ly - 4); ctx.stroke(); ctx.fillStyle = b.lamp; ctx.beginPath(); ctx.ellipse(lx, ly + 2, 4.5, 6.5, 0, 0, TAU); ctx.fill(); bakeGlow(ctx, lx, ly + 2, 40, b.lamp, 0.4); lights.push({ x: lx, y: ly + 2, r: 110, color: 'lamp', ph: rng.next() * 9 }); }
  // roof furniture: a calabash water tank or a dish of solar petals
  const rx = x + w * (0.2 + rng.next() * 0.6);
  if (rng.chance(0.5)) { ctx.fillStyle = css(mix(wall, '#000', 0.16)); ctx.beginPath(); ctx.moveTo(rx - 24, top + 1); ctx.bezierCurveTo(rx - 24, top - 34, rx + 24, top - 34, rx + 24, top + 1); ctx.closePath(); ctx.fill(); ctx.fillRect(rx - 3, top - 36, 6, 12); ctx.fillStyle = rgba(b.tech, 0.75); ctx.beginPath(); ctx.arc(rx, top - 38, 2.4, 0, TAU); ctx.fill(); ctx.strokeStyle = rgba(b.rim, 0.45); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(rx + 24, top); ctx.bezierCurveTo(rx + 24, top - 22, rx + 12, top - 26, rx + 4, top - 26); ctx.stroke(); }
  else { ctx.strokeStyle = css(mix(wall, '#000', 0.25)); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(rx, top); ctx.lineTo(rx, top - 30); ctx.stroke(); ctx.fillStyle = css(mix(wall, '#000', 0.2)); for (let i = 0; i < 5; i++) { ctx.save(); ctx.translate(rx, top - 30); ctx.rotate(-Math.PI / 2 + (i - 2) * 0.5); ctx.beginPath(); ctx.ellipse(13, 0, 12, 4, 0, 0, TAU); ctx.fill(); ctx.restore(); } ctx.fillStyle = rgba(b.tech, 0.8); ctx.beginPath(); ctx.arc(rx, top - 30, 2.2, 0, TAU); ctx.fill(); }
  // sun rim on the right flank, shade toward the ground so the play layer stays readable
  ctx.strokeStyle = rgba(b.rim, 0.5); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + w - 1, base); ctx.lineTo(x + w - bat - 1, top); ctx.stroke();
  const sg = ctx.createLinearGradient(0, top, 0, base);
  sg.addColorStop(0, 'rgba(20,8,26,0)'); sg.addColorStop(1, 'rgba(20,8,26,0.42)');
  ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = sg; ctx.fillRect(x - 30, top - 60, w + 60, h + 60 + foot);
  ctx.restore();
}

function drawTree(ctx, tr, b) {
  const x = tr.x * T, base = tr.y * T + 6;
  const fill = b.tree || b.facadeDark;
  if (tr.kind === 'euphorbia') euphorbia(ctx, x, base, tr.s * 0.8, { fill, seed: tr.seed, rim: rgba(b.rim, 0.5), rimW: 1.8 });
  else if (tr.kind === 'baobab') baobab(ctx, x, base, tr.s, { fill, seed: tr.seed, rim: rgba(b.rim, 0.55), rimW: 2.4, fold: 'rgba(0,0,0,0.2)' });
  else acacia(ctx, x, base, tr.s * 0.78, { fill, leaf: css(mix(fill, '#1c3a34', 0.45)), seed: tr.seed, rim: rgba(b.rim, 0.5), rimW: 1.8 });
}

function drawPost(ctx, p, b) {
  const x = p.x * T, base = p.y * T;
  ctx.strokeStyle = b.wood; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x, base - 4.4 * T); ctx.stroke();
  ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, base - 4.4 * T); ctx.quadraticCurveTo(x + 4, base - 4.9 * T, x + 16, base - 4.6 * T); ctx.stroke();
  ctx.fillStyle = b.rope; for (const yy of [0.9, 2.2, 3.5]) ctx.fillRect(x - 3.5, base - yy * T, 7, 5);
  ctx.fillStyle = b.lamp; ctx.beginPath(); ctx.ellipse(x + 16, base - 4.1 * T, 6, 9, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = b.wood; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + 16, base - 4.6 * T); ctx.lineTo(x + 16, base - 4.38 * T); ctx.stroke();
  bakeGlow(ctx, x + 16, base - 4.1 * T, 60, b.lamp, 0.45);
}

function drawStallBack(ctx, s, b) {
  const rng = new RNG(s.seed);
  const x0 = s.x * T, x1 = (s.x + s.len) * T, base = s.y * T, top = base - 4 * T;
  ctx.strokeStyle = b.wood; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const px of [x0 + 7, x1 - 7]) { ctx.beginPath(); ctx.moveTo(px, base); ctx.lineTo(px, top + 4); ctx.stroke(); }
  // back cloth
  const c1 = b.cloth[rng.int(0, 3)];
  ctx.fillStyle = css(mix(c1, b.facadeDark, 0.62)); ctx.fillRect(x0 + 9, top + 8, x1 - x0 - 18, 2.3 * T);
  ctx.fillStyle = 'rgba(15,6,14,0.3)'; for (let i = 0; i < s.len * 2; i++) ctx.fillRect(x0 + 12 + i * 16, top + 8, 5, 2.3 * T);
  // table with baskets and pots
  ctx.fillStyle = b.wood; ctx.fillRect(x0 + 10, base - 30, x1 - x0 - 20, 6); ctx.fillRect(x0 + 16, base - 26, 4, 26); ctx.fillRect(x1 - 20, base - 26, 4, 26);
  let gx = x0 + 22;
  while (gx < x1 - 24) {
    const k = rng.int(0, 2), cw = rng.range(14, 22);
    if (k === 0) { ctx.fillStyle = css(mix(b.rope, b.facadeDark, 0.35)); ctx.beginPath(); ctx.moveTo(gx, base - 30); ctx.lineTo(gx + cw, base - 30); ctx.lineTo(gx + cw - 2, base - 42); ctx.lineTo(gx + 2, base - 42); ctx.closePath(); ctx.fill(); ctx.fillStyle = css(mix(b.cloth[rng.int(1, 2)], b.facadeDark, 0.3)); for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(gx + 4 + i * (cw - 8) / 3, base - 44, 4, 0, TAU); ctx.fill(); } }
    else if (k === 1) { ctx.fillStyle = css(mix('#b8643c', b.facadeDark, 0.35)); ctx.beginPath(); ctx.ellipse(gx + cw / 2, base - 40, cw * 0.42, 10, 0, 0, TAU); ctx.fill(); ctx.fillRect(gx + cw / 2 - 4, base - 54, 8, 6); }
    else { ctx.fillStyle = css(mix(b.cloth[rng.int(0, 3)], b.facadeDark, 0.4)); ctx.fillRect(gx, base - 38, cw, 8); ctx.fillStyle = css(mix(b.cloth[4], b.facadeDark, 0.4)); ctx.fillRect(gx + 1, base - 44, cw - 2, 6); }
    gx += cw + rng.range(4, 9);
  }
}

function roundedRect(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// A moored pirogue. It is painted behind the water, which then closes over the hull below the waterline.
function drawBoat(ctx, bt, b) {
  const x0 = bt.x * T, x1 = (bt.x + bt.len) * T, y = bt.y * T + 6, rng = new RNG(bt.seed);
  ctx.save();
  ctx.beginPath(); ctx.moveTo(x0 - 22, y - 8); ctx.quadraticCurveTo(x0 - 8, y + 20, x0 + 22, y + 25); ctx.lineTo(x1 - 22, y + 25); ctx.quadraticCurveTo(x1 + 8, y + 21, x1 + 28, y - 14); ctx.lineTo(x1 + 12, y - 1); ctx.lineTo(x0 - 8, y - 1); ctx.closePath();
  ctx.fillStyle = b.wood; ctx.fill();
  ctx.save(); ctx.clip();
  motifBand(ctx, x0 - 24, y + 2, x1 - x0 + 56, 8, rng.int(1, 999), [css(mix(b.paint[0], b.wood, 0.35)), b.paint[1 + rng.int(0, 3)], b.paint[2]], rgba(b.edge, 0.8));
  ctx.fillStyle = 'rgba(12,4,14,0.4)'; ctx.fillRect(x0 - 26, y + 13, x1 - x0 + 58, 16);
  ctx.strokeStyle = 'rgba(12,4,14,0.3)'; ctx.lineWidth = 1; for (let px = x0 - 10; px < x1 + 16; px += 13) { ctx.beginPath(); ctx.moveTo(px, y + 10); ctx.lineTo(px - 2, y + 25); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = b.edge; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = rgba(b.rim, 0.5); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x1 + 28, y - 14); ctx.quadraticCurveTo(x1 + 14, y + 12, x1 + 2, y + 20); ctx.stroke();
  // mooring pole and a hover lamp on the prow
  ctx.strokeStyle = b.wood; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0 - 14, y + 40); ctx.lineTo(x0 - 15, y - 30); ctx.stroke();
  ctx.fillStyle = b.rope; ctx.fillRect(x0 - 17.5, y - 14, 5, 4);
  ctx.fillStyle = b.tech; ctx.beginPath(); ctx.arc(x1 + 25, y - 15, 3, 0, TAU); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- interiors
// The walled passage: a tall dry-stone wall stands behind the walkway, open to the sky above it.
function drawPassage(ctx, room, b, lights, lvl) {
  const rng = new RNG(room.x0 * 733 + lvl.seed);
  const x = room.x0 * T, y = room.y0 * T, w = (room.x1 - room.x0 + 1) * T, h = (room.y1 - room.y0 + 1) * T, floor = y + h;
  ctx.save();
  ctx.beginPath(); ctx.moveTo(x, floor);
  for (let xx = x; xx <= x + w; xx += 16) ctx.lineTo(xx, y + 10 + Math.sin(xx * 0.013) * 9 + Math.sin(xx * 0.05) * 3);
  ctx.lineTo(x + w, floor); ctx.closePath();
  const g = ctx.createLinearGradient(0, y, 0, floor); g.addColorStop(0, b.facadeAlt); g.addColorStop(1, b.roomLow);
  ctx.fillStyle = g; ctx.fill();
  ctx.clip();
  dryStone(ctx, x, y - 6, w, h + 12, room.x0 * 17 + 3);
  // two chevron courses, the upper one alight
  for (const [yy, lit] of [[y + 44, true], [y + h * 0.55, false]]) {
    ctx.strokeStyle = rgba(b.edge, 0.65); ctx.lineWidth = 6; ctx.beginPath(); for (let i = 0; i <= w / 14; i++) ctx.lineTo(x + i * 14, yy + (i % 2 ? 0 : 10)); ctx.stroke();
    ctx.strokeStyle = lit ? rgba(b.tech, 0.85) : rgba(b.adobeLip, 0.35); ctx.lineWidth = lit ? 1.8 : 1.4; ctx.beginPath(); for (let i = 0; i <= w / 14; i++) ctx.lineTo(x + i * 14, yy + (i % 2 ? 0 : 10)); ctx.stroke();
  }
  // lamp niches
  for (let nx = x + 3 * T; nx < x + w - 2 * T; nx += 6 * T) { const ny = floor - 3.6 * T; ctx.fillStyle = b.roomDark; ctx.beginPath(); ctx.moveTo(nx - 13, ny + 30); ctx.lineTo(nx - 13, ny + 6); ctx.quadraticCurveTo(nx, ny - 10, nx + 13, ny + 6); ctx.lineTo(nx + 13, ny + 30); ctx.closePath(); ctx.fill(); ctx.fillStyle = b.lamp; ctx.beginPath(); ctx.ellipse(nx, ny + 20, 4, 6, 0, 0, TAU); ctx.fill(); bakeGlow(ctx, nx, ny + 18, 60, b.lamp, 0.36); lights.push({ x: nx, y: ny + 18, r: 130, color: 'lamp', ph: rng.next() * 9 }); }
  const sh = ctx.createLinearGradient(0, floor - 90, 0, floor); sh.addColorStop(0, 'rgba(4,6,14,0)'); sh.addColorStop(1, 'rgba(4,6,14,0.45)'); ctx.fillStyle = sh; ctx.fillRect(x, floor - 90, w, 90);
  ctx.restore();
  // monoliths stand on the wall head
  ctx.fillStyle = b.facade;
  for (let mx = x + 40; mx < x + w - 30; mx += 90 + rng.int(0, 50)) {
    const mh = 22 + rng.int(0, 26), my = y + 12 + Math.sin(mx * 0.013) * 9;
    if (rng.chance(0.4)) { birdStele(ctx, mx, my + 4, 54 + rng.int(0, 14), { fill: b.facade, rim: rgba(b.rim, 0.5), rimW: 1.3 }); ctx.fillStyle = b.facade; }
    else { ctx.beginPath(); ctx.moveTo(mx - 6, my + 4); ctx.lineTo(mx - 5, my - mh + 5); ctx.quadraticCurveTo(mx, my - mh - 2, mx + 5, my - mh + 5); ctx.lineTo(mx + 6, my + 4); ctx.closePath(); ctx.fill(); }
  }
}

function drawRoom(ctx, room, b, lights, lvl) {
  if (room.kind === 'passage') return drawPassage(ctx, room, b, lights, lvl);
  const rng = new RNG(room.x0 * 977 + room.y0 * 131 + lvl.seed);
  const x = room.x0 * T, y = room.y0 * T, w = (room.x1 - room.x0 + 1) * T, h = (room.y1 - room.y0 + 1) * T, floor = y + h;
  const g = ctx.createLinearGradient(0, y, 0, floor);
  g.addColorStop(0, b.roomDark); g.addColorStop(0.5, b.room); g.addColorStop(1, b.roomLow);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  const hall = room.kind === 'hall';
  // dado band along the floor
  ctx.fillStyle = css(mix(b.roomLow, '#000', 0.18)); ctx.fillRect(x, floor - 44, w, 44);
  motifBand(ctx, x, floor - 56, w, 12, rng.int(1, 999), [css(mix(b.paint[0], b.room, 0.72)), css(mix(b.paint[1], b.room, 0.6)), css(mix(b.paint[2], b.room, 0.6))], rgba(b.roomDark, 0.9));
  // ceiling beams: round timber ends
  for (let bx = x + 12; bx < x + w; bx += 22) { ctx.fillStyle = b.wood; ctx.beginPath(); ctx.arc(bx, y + 9, 5.5, 0, TAU); ctx.fill(); ctx.fillStyle = rgba(b.woodHi, 0.5); ctx.beginPath(); ctx.arc(bx + 1, y + 7.5, 2.4, 0, TAU); ctx.fill(); }
  ctx.fillStyle = 'rgba(10,4,14,0.35)'; ctx.fillRect(x, y + 15, w, 10);
  const bay = hall ? 5 * T : 4 * T;
  const nb = Math.max(1, Math.floor((w - 2 * T) / bay));
  const bx0 = x + (w - nb * bay) / 2;
  for (let i = 0; i <= nb; i++) { // engaged pilasters
    const px = bx0 + i * bay;
    ctx.fillStyle = b.roomTrim; ctx.fillRect(px - 9, y + 16, 18, h - 16);
    ctx.fillStyle = css(mix(b.roomTrim, '#fff', 0.1)); ctx.fillRect(px - 13, y + 16, 26, 9); ctx.fillRect(px - 12, floor - 14, 24, 14);
    ctx.fillStyle = 'rgba(10,4,14,0.3)'; ctx.fillRect(px + 9, y + 25, 4, h - 39);
  }
  for (let i = 0; i < nb; i++) {
    const cx = bx0 + (i + 0.5) * bay;
    const k = rng.next();
    const wy = hall ? y + Math.min(2.4 * T, h * 0.3) : y + 1.6 * T + (i % 2) * 2.6 * T;
    if (k < 0.5) { // arched window cut clean through to the sky
      const ww = hall ? 64 : 40, wh = hall ? 104 : 70;
      const path = () => { ctx.beginPath(); ctx.moveTo(cx - ww / 2, wy + wh); ctx.lineTo(cx - ww / 2, wy + ww / 2); ctx.arc(cx, wy + ww / 2, ww / 2, Math.PI, 0); ctx.lineTo(cx + ww / 2, wy + wh); ctx.closePath(); };
      ctx.fillStyle = css(mix(b.roomTrim, '#fff', 0.14));
      ctx.beginPath(); ctx.moveTo(cx - ww / 2 - 7, wy + wh + 6); ctx.lineTo(cx - ww / 2 - 7, wy + ww / 2); ctx.arc(cx, wy + ww / 2, ww / 2 + 7, Math.PI, 0); ctx.lineTo(cx + ww / 2 + 7, wy + wh + 6); ctx.closePath(); ctx.fill();
      ctx.save(); ctx.globalCompositeOperation = 'destination-out'; path(); ctx.fill(); ctx.restore();
      // lattice bars and a sill
      ctx.strokeStyle = b.wood; ctx.lineWidth = 3;
      ctx.beginPath(); for (let j = 1; j < 3; j++) { ctx.moveTo(cx - ww / 2 + (ww * j) / 3, wy + 8); ctx.lineTo(cx - ww / 2 + (ww * j) / 3, wy + wh); } ctx.moveTo(cx - ww / 2, wy + wh * 0.55); ctx.lineTo(cx + ww / 2, wy + wh * 0.55); ctx.stroke();
      ctx.fillStyle = css(mix(b.roomTrim, '#fff', 0.2)); ctx.fillRect(cx - ww / 2 - 10, wy + wh, ww + 20, 7);
      // light spilling onto the wall below and across the floor
      const lg = ctx.createLinearGradient(0, wy + wh, 0, floor);
      lg.addColorStop(0, rgba(b.rim, 0.2)); lg.addColorStop(1, rgba(b.rim, 0));
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(cx - ww / 2, wy + wh + 7); ctx.lineTo(cx + ww / 2, wy + wh + 7); ctx.lineTo(cx + ww / 2 - 70, floor); ctx.lineTo(cx - ww / 2 - 150, floor); ctx.closePath(); ctx.fill(); ctx.restore();
    } else if (k < 0.78) { // hanging cloth
      const cw = 58, chh = hall ? 110 : 80, c1 = b.cloth[rng.int(0, 3)], c2 = b.cloth[rng.int(0, 4)];
      ctx.fillStyle = b.wood; ctx.fillRect(cx - cw / 2 - 6, wy - 4, cw + 12, 4);
      ctx.fillStyle = css(mix(c1, b.room, 0.5)); ctx.fillRect(cx - cw / 2, wy, cw, chh);
      for (let j = 0; j < 3; j++) motifBand(ctx, cx - cw / 2, wy + 12 + j * (chh - 30) / 2.4, cw, 12, rng.int(1, 999), [css(mix(b.cloth[4], b.room, 0.45)), css(mix(c2, b.room, 0.4)), css(mix(c1, b.room, 0.3))], rgba(b.roomDark, 0.8));
      ctx.fillStyle = css(mix(c1, b.room, 0.5)); for (let j = 0; j < 8; j++) { ctx.beginPath(); ctx.moveTo(cx - cw / 2 + j * cw / 8, wy + chh); ctx.lineTo(cx - cw / 2 + (j + 0.5) * cw / 8, wy + chh + 8); ctx.lineTo(cx - cw / 2 + (j + 1) * cw / 8, wy + chh); ctx.fill(); }
      ctx.fillStyle = 'rgba(10,4,14,0.25)'; ctx.fillRect(cx + cw / 2 - 12, wy, 12, chh);
    } else { // niche with a shelf of pots
      const nw = 62, nh = 70;
      ctx.fillStyle = b.roomDark; ctx.beginPath(); ctx.moveTo(cx - nw / 2, wy + nh); ctx.lineTo(cx - nw / 2, wy + 20); ctx.quadraticCurveTo(cx, wy - 12, cx + nw / 2, wy + 20); ctx.lineTo(cx + nw / 2, wy + nh); ctx.closePath(); ctx.fill();
      ctx.fillStyle = b.wood; ctx.fillRect(cx - nw / 2, wy + nh - 4, nw, 5);
      for (let j = 0; j < 3; j++) { const px = cx - 20 + j * 20, ph = 16 + rng.int(0, 10); ctx.fillStyle = css(mix('#b8643c', b.room, 0.35 + j * 0.08)); ctx.beginPath(); ctx.ellipse(px, wy + nh - 4 - ph * 0.45, 7.5, ph * 0.5, 0, 0, TAU); ctx.fill(); ctx.fillRect(px - 3.5, wy + nh - 6 - ph, 7, 5); }
    }
    // a hanging lamp in every other bay
    if (hall && i % 2 === 0) {
      const lx = bx0 + i * bay + bay * 0.5 + (k < 0.5 ? bay * 0.32 : 0), ly = y + 62;
      ctx.strokeStyle = b.wood; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(lx, y + 14); ctx.lineTo(lx, ly - 10); ctx.stroke();
      ctx.fillStyle = b.wood; ctx.beginPath(); ctx.moveTo(lx - 9, ly - 10); ctx.lineTo(lx + 9, ly - 10); ctx.lineTo(lx + 5, ly - 4); ctx.lineTo(lx - 5, ly - 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = b.lamp; ctx.beginPath(); ctx.ellipse(lx, ly + 3, 6.5, 8.5, 0, 0, TAU); ctx.fill();
      bakeGlow(ctx, lx, ly + 3, 90, b.lamp, 0.3);
      lights.push({ x: lx, y: ly + 3, r: 190, color: 'lamp', ph: rng.next() * 9 });
    }
  }
  // grain over the wall only
  ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.globalAlpha = 0.1; ctx.fillStyle = ctx.createPattern(grainTile(), 'repeat'); ctx.fillRect(x, y, w, h); ctx.restore();
}

// ---------------------------------------------------------------- chunk painter
export class LevelArt {
  constructor(level) {
    this.lvl = level; this.scale = 0; this.cache = new Map(); this.live = 0; this.pool = []; this.b = BIOMES[level.biome] || BIOMES.clay; this.maxCache = 36; this.tick = 0; this.lowFx = false;
    dress(level);
    // one sequence of course heights for all dry-stone walls in the level
    const rows = [0]; let ry = 0, ri = 0; while (ry < level.pxH + 64) { ry += 8 + hash2(ri++, level.seed % 991, 2) * 6.5; rows.push(ry); }
    this.rowY = Float32Array.from(rows); this.rowIdx = new Int16Array(Math.ceil((level.pxH + 64) / 4) + 2);
    for (let i = 0, r = 0; i < this.rowIdx.length; i++) { while (rows[r + 1] <= i * 4) r++; this.rowIdx[i] = r; }
    this.lights = level.art.lights;
    this.lightKeys = new Set();
    this.platsBehind = level.biome === 'boss';
  }
  // Chunk resolution is capped so the cache stays within a phone's canvas memory; the back layer is a
  // little softer than the front, which also helps it sit back.
  // Painted chunks are thrown away only when they would have to be stretched. When the canvas gets coarser (a
  // quality step) they stay and are simply drawn smaller; new ones are painted at the new scale.
  // A window that grows by a hair (a phone's toolbars sliding away) is not worth repainting everything for:
  // the chunks are redone only when they would be stretched by more than a few percent.
  setScale(s) {
    this.dk = s; s = Math.min(s, 1.8);
    if (!this.scale || s > this.scale * 1.04) { for (const e of this.cache.values()) this.give(e.cv); this.cache.clear(); this.live = 0; this.scale = s; }
    else if (s < this.scale) this.scale = s;
  }
  // Chunk canvases are recycled, never left for the garbage collector: the cache holds a fixed number of backing
  // stores however far the level scrolls, and hands their memory back the moment a level is done with.
  take(n) { const cv = this.pool.pop(); if (!cv) return makeCanvas(n, n); cv.width = n; cv.height = n; return cv; } // sizing a canvas also clears it and resets its state
  give(cv) { if (!cv) return; if (this.pool.length < 8) this.pool.push(cv); else freeCanvas(cv); }
  dispose() { for (const e of this.cache.values()) freeCanvas(e.cv); this.cache.clear(); this.live = 0; for (const cv of this.pool) freeCanvas(cv); this.pool.length = 0; freeCanvas(this.refl); this.refl = null; }

  draw(ctx, view, layer) {
    this.tick++;
    const c0 = Math.floor(view.x / CHUNK), c1 = Math.floor((view.x + view.w) / CHUNK);
    const r0 = Math.floor(view.y / CHUNK), r1 = Math.floor((view.y + view.h) / CHUNK);
    const ov = 1 / (this.dk || 1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const e = this.chunk(c, r, layer);
      if (e.cv) ctx.drawImage(e.cv, c * CHUNK, r * CHUNK, CHUNK + ov, CHUNK + ov); // a one pixel overlap hides seams between chunks
    }
  }
  chunk(c, r, layer) {
    const key = layer + ':' + c + ':' + r;
    let e = this.cache.get(key);
    if (!e) {
      e = { cv: this.render(c, r, layer), used: this.tick, c, r };
      this.cache.set(key, e);
      if (e.cv) { this.live++; while (this.live > this.maxCache && this.evict()) { /* make room */ } }
    }
    e.used = this.tick;
    return e;
  }
  // Paint at most one missing chunk in the columns just outside the view, so scrolling never hitches. It only
  // ever takes the place of a chunk that is well away from the view: once the neighbourhood is painted it does
  // nothing at all, so a still scene costs no painting.
  prewarm(view, dir) {
    const c0 = Math.floor(view.x / CHUNK), c1 = Math.floor((view.x + view.w) / CHUNK);
    const r0 = Math.floor(view.y / CHUNK), r1 = Math.floor((view.y + view.h) / CHUNK);
    const cols = dir < 0 ? [c0 - 1, c1 + 1] : [c1 + 1, c0 - 1];
    for (const c of cols) for (const layer of ['front', 'back']) for (let r = r0; r <= r1; r++) {
      if (this.cache.has(layer + ':' + c + ':' + r)) continue;
      if (this.live >= this.maxCache && !this.evict((e) => e.c < c0 - 1 || e.c > c1 + 1 || e.r < r0 - 1 || e.r > r1 + 1)) return false;
      this.chunk(c, r, layer);
      return true;
    }
    return false;
  }
  // Drop the least recently used painted chunk (optionally only one that passes `far`). Empty chunks cost
  // nothing and are never dropped.
  evict(far) {
    let oldest = null, ok = null;
    for (const [k, e] of this.cache) if (e.cv && (!far || far(e)) && (!oldest || e.used < oldest.used)) { oldest = e; ok = k; }
    if (!ok) return false;
    this.give(oldest.cv); this.cache.delete(ok); this.live--;
    return true;
  }

  render(c, r, layer) {
    const lvl = this.lvl, s = this.scale;
    const tx0 = c * 16, ty0 = r * 16;
    if (tx0 >= lvl.w + 1 || tx0 + 16 < -1 || ty0 >= lvl.h || ty0 + 16 < 0) return null;
    const q = layer === 'back' ? s * 0.8 : s;
    const cv = this.take(Math.max(1, Math.ceil(CHUNK * q)));
    const ctx = cv.getContext('2d');
    ctx.scale(cv.width / CHUNK, cv.height / CHUNK);
    ctx.translate(-tx0 * T, -ty0 * T);
    const any = layer === 'back' ? this.paintBack(ctx, tx0, ty0) : this.paintFront(ctx, tx0, ty0);
    if (!any) { this.give(cv); return null; }
    return cv;
  }

  addLights(list, key) { if (this.lightKeys.has(key)) return; this.lightKeys.add(key); for (const l of list) this.lights.push(l); }

  paintBack(ctx, tx0, ty0) {
    const lvl = this.lvl, b = this.b, A = lvl.art;
    const x0 = tx0 * T, y0 = ty0 * T, x1 = x0 + CHUNK, y1 = y0 + CHUNK;
    let any = false;
    const hit = (ax0, ay0, ax1, ay1) => ax1 > x0 && ax0 < x1 && ay1 > y0 && ay0 < y1;
    for (const tr of A.trees) if (hit(tr.x * T - tr.s, tr.y * T - tr.s * 1.2, tr.x * T + tr.s, tr.y * T + 10)) { drawTree(ctx, tr, b); any = true; }
    for (const f of A.facades) {
      if (!hit(f.x * T - 40, (f.y - f.h) * T - 70, (f.x + f.w) * T + 40, f.y * T + 2.4 * T)) continue;
      const tmp = []; drawFacade(ctx, f, b, tmp); this.addLights(tmp, 'f' + f.seed); any = true;
    }
    for (const p of A.posts) if (hit(p.x * T - 70, p.y * T - 5.5 * T, p.x * T + 80, p.y * T)) { drawPost(ctx, p, b); any = true; }
    for (const st of A.stalls) if (hit(st.x * T, (st.y - 4) * T, (st.x + st.len) * T, st.y * T)) { drawStallBack(ctx, st, b); any = true; }
    for (const bt of A.boats) if (hit(bt.x * T - 30, bt.y * T - 20, (bt.x + bt.len) * T + 40, bt.y * T + 40)) { drawBoat(ctx, bt, b); any = true; }
    for (const room of lvl.rooms) {
      if (!hit(room.x0 * T, room.y0 * T, (room.x1 + 1) * T, (room.y1 + 1) * T)) continue;
      const tmp = []; drawRoom(ctx, room, b, tmp, lvl); this.addLights(tmp, 'r' + room.x0 + ':' + room.y0); any = true;
    }
    // finials stand along the back edge of every adobe roof
    const parapet = b.kind === 'stone' ? css(mix(b.adobeShade, b.edge, 0.25)) : css(mix(b.adobeLit, b.adobeShade, 0.58));
    for (let tx = tx0 - 1; tx <= tx0 + 16; tx++) {
      for (let ty = Math.max(1, ty0 - 1); ty <= ty0 + 17; ty++) {
        if (lvl.get(tx, ty) !== SOLID || lvl.get(tx, ty - 1) !== EMPTY || lvl.matAt(tx, ty) === MAT.earth) continue;
        // only where the roof is open to the sky (not a floor inside a room)
        if (A.surf[tx] !== ty) continue;
        const x = tx * T, y = ty * T;
        ctx.fillStyle = parapet;
        if (b.kind === 'stone') {
          if (tx % 4 === 1) {
            any = true;
            if (hash2(tx, ty, 5) < 0.34) birdStele(ctx, x + 15, y + 2, 52 + hash2(tx, ty, 3) * 16, { fill: parapet, rim: rgba(b.rim, 0.5), rimW: 1.3 });
            else { const mh = 20 + hash2(tx, ty, 3) * 22; ctx.beginPath(); ctx.moveTo(x + 9, y + 2); ctx.lineTo(x + 10, y - mh + 5); ctx.quadraticCurveTo(x + 15, y - mh - 2, x + 20, y - mh + 5); ctx.lineTo(x + 21, y + 2); ctx.closePath(); ctx.fill(); ctx.strokeStyle = rgba(b.rim, 0.4); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x + 21, y + 2); ctx.lineTo(x + 20, y - mh + 5); ctx.stroke(); }
          }
          continue;
        }
        // hand-shaped clay finials: stubby, rounded, the same earth as the wall, lit on the sun side
        const endL = lvl.get(tx - 1, ty) !== SOLID, endR = lvl.get(tx + 1, ty) !== SOLID;
        ctx.fillRect(x, y - 6, T, 7);
        for (const [fx, fh] of [[x + 8, endL ? 19 : 10 + hash2(tx, ty, 3) * 4], [x + 24, endR ? 19 : 10 + hash2(tx, ty, 4) * 4]]) {
          ctx.fillStyle = parapet; finial(ctx, fx, y - 5, 7.4, fh);
          ctx.strokeStyle = rgba(b.adobeLipHi, 0.5); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(fx + 1, y - 5 - fh + 1); ctx.quadraticCurveTo(fx + 7.4 * 0.6, y - 5 - fh * 0.6, fx + 7.4, y - 4); ctx.stroke();
        }
        ctx.fillStyle = rgba(b.adobeLipHi, 0.3); ctx.fillRect(x, y - 6, T, 1.4);
        any = true;
      }
    }
    if (this.platsBehind && this.paintPlats(ctx, tx0, ty0)) any = true; // drawn last: in front of the scenery, behind the fighters
    return any;
  }

  paintFront(ctx, tx0, ty0) {
    const lvl = this.lvl, b = this.b, A = lvl.art, W = lvl.w;
    let any = false;
    const solid = (x, y) => lvl.get(x, y) === SOLID;
    const adobe = (x, y) => lvl.matAt(x, y) !== MAT.earth;
    const stoneWork = b.kind === 'stone';
    const wet = (tx, ty) => lvl.water.some((w) => (tx + 0.5) * T > w.x0 && (tx + 0.5) * T < w.x1 && ty * T >= w.y - 2);
    // ---- base fill
    for (let ty = ty0 - 1; ty <= ty0 + 16; ty++) for (let tx = tx0 - 1; tx <= tx0 + 16; tx++) {
      if (!solid(tx, ty)) continue;
      any = true;
      const x = tx * T, y = ty * T;
      const inb = tx >= 0 && tx < W && ty >= 0 && ty < lvl.h;
      const top = inb ? A.runTop[ty * W + tx] : ty - 9, depth = ty - top;
      if (wet(tx, ty)) ctx.fillStyle = css(mix(b.waterDeep, b.earthDeep, 0.25));
      else if (adobe(tx, ty)) ctx.fillStyle = css(mix(b.adobeLit, b.adobeShade, clamp(depth / 7, 0, 1)));
      else ctx.fillStyle = css(mix(b.earth, b.earthDeep, clamp((depth - 0.3) / 3.2, 0, 1)));
      ctx.fillRect(x - 0.3, y - 0.3, T + 0.6, T + 0.6);
    }
    if (!any) {
      // platforms may still be present
      let plat = false;
      for (let ty = ty0; ty < ty0 + 16 && !plat; ty++) for (let tx = tx0; tx < tx0 + 16; tx++) if (lvl.get(tx, ty) === PLAT) { plat = true; break; }
      if (!plat || this.platsBehind) return false;
    }
    const X0 = (tx0 - 1) * T, Y0 = (ty0 - 1) * T, SZ = 18 * T;
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    // ---- large soft mottling so walls are not flat
    const G = 150, gi0 = Math.floor((X0 - 170) / G), gi1 = Math.floor((X0 + SZ + 170) / G), gj0 = Math.floor((Y0 - 170) / G), gj1 = Math.floor((Y0 + SZ + 170) / G);
    for (let gj = gj0; gj <= gj1; gj++) for (let gi = gi0; gi <= gi1; gi++) {
      const hx = (gi + hash2(gi, gj, 11)) * G, hy = (gj + hash2(gi, gj, 12)) * G, rr = 60 + hash2(gi, gj, 13) * 110;
      const dark = hash2(gi, gj, 14) < 0.5;
      const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, rr);
      g.addColorStop(0, dark ? 'rgba(20,6,20,0.14)' : 'rgba(255,170,120,0.035)'); g.addColorStop(1, dark ? 'rgba(20,6,20,0)' : 'rgba(255,170,120,0)');
      ctx.fillStyle = g; ctx.fillRect(hx - rr, hy - rr, rr * 2, rr * 2);
    }
    // ---- per cell decoration that depends on position inside its building
    for (let ty = ty0 - 1; ty <= ty0 + 16; ty++) for (let tx = tx0 - 1; tx <= tx0 + 16; tx++) {
      if (!solid(tx, ty) || tx < 0 || tx >= W || ty < 0 || ty >= lvl.h) continue;
      const x = tx * T, y = ty * T;
      const top = A.runTop[ty * W + tx], bot = A.runBot[ty * W + tx], depth = ty - top, runH = bot - top + 1;
      if (adobe(tx, ty) && stoneWork) {
        // dry-stone courses of uneven height (one sequence for the whole level), joints staggered, every block
        // a slightly different grey, bed joints wandering a little from stone to stone
        const RY = this.rowY;
        for (let r = this.rowIdx[Math.max(0, y) >> 2]; RY[r] < y + T; r++) {
          const cy = Math.max(RY[r], y), cy1 = Math.min(RY[r + 1], y + T + 0.5), chh = cy1 - cy;
          if (chh <= 0) continue;
          const unit = 16 + hash2(r, 3, 4) * 14, off = hash2(r, 1, 5) * unit, ends = RY[r + 1] <= y + T + 0.5, starts = RY[r] >= y;
          const k0 = Math.floor((x - off) / unit) - 1, k1 = Math.ceil((x + T - off) / unit) + 1;
          let prev = null;
          for (let k = k0; k <= k1; k++) {
            const bx = k * unit + off + (hash2(k, r, 6) - 0.5) * unit * 0.7;
            if (prev !== null) {
              const a0 = Math.max(prev, x), a1 = Math.min(bx, x + T + 0.5);
              if (a1 > a0) {
                const v = hash2(k, r, 7), jy = (hash2(k, r, 8) - 0.5) * 2.2;
                ctx.fillStyle = v > 0.5 ? `rgba(200,220,255,${(v - 0.5) * 0.2})` : `rgba(4,6,14,${(0.5 - v) * 0.32})`; ctx.fillRect(a0, cy, a1 - a0, chh);
                if (starts) { ctx.fillStyle = 'rgba(210,228,255,0.07)'; ctx.fillRect(a0, cy + Math.max(0, jy * 0.5), a1 - a0, 1.2); }
                if (ends) { ctx.fillStyle = 'rgba(4,6,14,0.46)'; ctx.fillRect(a0, cy1 - 1.3 + Math.min(0, jy), a1 - a0, 1.3); }
              }
            }
            if (bx >= x && bx < x + T) { ctx.fillStyle = 'rgba(4,6,14,0.42)'; ctx.fillRect(bx, cy + 0.6, 1.2, chh - 1.2); }
            prev = bx;
          }
        }
        // the chevron course, with a thread of light laid into it
        if (depth === 1 && runH >= 4) {
          ctx.fillStyle = css(mix(b.adobeShade, b.edge, 0.35)); ctx.fillRect(x, y + 3, T + 0.5, 24);
          const zig = (lw, col) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineJoin = 'miter'; ctx.beginPath(); for (let i = -1; i <= 3; i++) { const zx = x + i * 16; ctx.lineTo(zx, y + 22); ctx.lineTo(zx + 8, y + 8); } ctx.stroke(); };
          ctx.save(); ctx.beginPath(); ctx.rect(x, y + 3, T + 0.5, 24); ctx.clip();
          zig(6.5, css(mix(b.adobeLit, '#fff', 0.12))); zig(1.6, rgba(b.tech, 0.9));
          ctx.restore();
        }
      } else if (adobe(tx, ty) && ty >= A.street[tx] && depth > 0) {
        // below street level a building is only its footing: big rough blocks, no openings
        ctx.fillStyle = 'rgba(14,5,16,0.26)'; ctx.fillRect(x, y, T + 0.5, T + 0.5);
        for (let i = 0; i < 2; i++) {
          const row = ty * 2 + i, cy = y + i * 16, off = hash2(row, 2, 41) * 34;
          ctx.fillStyle = 'rgba(14,5,16,0.3)'; ctx.fillRect(x, cy + 14.6, T + 0.5, 1.4);
          for (let k = Math.floor((x - off) / 34) - 1; k <= Math.ceil((x + T - off) / 34); k++) { const bx = k * 34 + off + (hash2(k, row, 42) - 0.5) * 12; if (bx >= x && bx < x + T) ctx.fillRect(bx, cy + 1, 1.4, 13); const v = hash2(k, row, 43), a0 = Math.max(bx, x), a1 = Math.min(bx + 34, x + T + 0.5); if (a1 > a0 && v > 0.6) { ctx.fillStyle = `rgba(255,205,160,${(v - 0.6) * 0.14})`; ctx.fillRect(a0, cy, a1 - a0, 14.6); ctx.fillStyle = 'rgba(14,5,16,0.3)'; } }
        }
      } else if (adobe(tx, ty)) {
        // engaged pilasters every five tiles
        if (runH >= 4 && tx % 5 === 0) { ctx.fillStyle = 'rgba(255,200,150,0.07)'; ctx.fillRect(x + 10, y, 12, T); ctx.fillStyle = 'rgba(20,6,20,0.2)'; ctx.fillRect(x + 22, y, 2.5, T); }
        // rain streaks run down from the roof line
        if (depth === 0) for (let k = 0; k < 3; k++) { const sx = x + 4 + hash2(tx, ty, 20 + k) * 24, len = 26 + hash2(tx, ty, 30 + k) * 70; const g = ctx.createLinearGradient(0, y, 0, y + len); g.addColorStop(0, 'rgba(25,8,22,0.3)'); g.addColorStop(1, 'rgba(25,8,22,0)'); ctx.fillStyle = g; ctx.fillRect(sx, y + 4, 2 + hash2(tx, k, 5) * 3, len); }
        // painted frieze one tile under the roof line
        if (depth === 1 && runH >= 4) {
          let sx = tx; while (sx > 0 && solid(sx - 1, ty) && adobe(sx - 1, ty) && A.runTop[ty * W + sx - 1] === top) sx--;
          const seed = (hash2(sx, ty, 7) * 997) | 0;
          const pc = b.paint, base = css(mix(b.adobeLit, b.adobeShade, 0.3));
          ctx.save(); ctx.beginPath(); ctx.rect(x, y, T + 0.5, T); ctx.clip();
          motifBand(ctx, Math.floor(x / 24) * 24 - 24, y + 5, T + 72, 13, seed, [css(mix(pc[0], base, 0.5)), css(mix(pc[1 + (seed % 4)], base, 0.38)), css(mix(pc[1 + ((seed + 2) % 4)], base, 0.38))], rgba(b.edge, 0.75));
          ctx.restore();
          // a thin line of light is set into the wall under the frieze
          ctx.fillStyle = rgba(b.tech, 0.5); ctx.fillRect(x, y + 22, T + 0.5, 1.6);
        }
        // toron sticks
        if (runH >= 5 && depth >= 2 && (depth - 2) % 4 === 0 && bot - ty >= 1) {
          toronRow(ctx, x + 8, x + 24, y + 12, b, 1);
          // every third beam end carries a point of light: the old scaffold is the city's wiring now
          if (tx % 3 === 0) { ctx.fillStyle = rgba(b.tech, 0.95); ctx.beginPath(); ctx.arc(x + 8.4, y + 11.4, 1.25, 0, TAU); ctx.fill(); ctx.fillStyle = rgba(b.tech, 0.16); ctx.beginPath(); ctx.arc(x + 8.4, y + 11.4, 4.6, 0, TAU); ctx.fill(); }
        }
        // small grille windows on tall faces
        if (runH >= 7 && depth === 3 && (tx + ((hash2(top, 3, 9) * 3) | 0)) % 3 === 0 && solid(tx - 1, ty) && solid(tx + 1, ty)) {
          const lit = hash2(tx, ty, 41) < 0.45;
          ctx.fillStyle = 'rgba(20,6,20,0.45)'; ctx.fillRect(x + 6, y + 3, 20, 26);
          ctx.fillStyle = lit ? b.windowLit : '#1a0c18'; ctx.fillRect(x + 8, y + 5, 16, 22);
          lattice(ctx, x + 8, y + 5, 16, 22, lit ? 'rgba(90,40,20,0.95)' : 'rgba(0,0,0,0.5)');
          ctx.fillStyle = 'rgba(255,205,160,0.2)'; ctx.fillRect(x + 4, y + 27, 24, 3);
        }
      } else if (wet(tx, ty)) {
        // under the canal: nothing to see
      } else {
        // earth: strata, a few stones near the surface
        if (depth <= 4) { // strata undulate continuously from tile to tile
          const u = (n, k) => (Math.sin(n * 0.37 + ty * 1.9 + k) + Math.sin(n * 0.11 + ty * 0.7 + k * 2)) * 3;
          const band = (yy, k, th, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y + yy + u(tx, k)); ctx.lineTo(x + T + 0.5, y + yy + u(tx + 1, k)); ctx.lineTo(x + T + 0.5, y + yy + th + u(tx + 1, k)); ctx.lineTo(x, y + yy + th + u(tx, k)); ctx.closePath(); ctx.fill(); };
          band(10, 1, 2, 'rgba(15,5,14,0.2)'); band(22, 4, 2.4, 'rgba(255,190,140,0.05)');
        }
        // under the paving, a footing course of rough stone
        if (depth === 0 && !wet(tx, ty)) {
          ctx.save(); ctx.beginPath(); ctx.rect(x, y, T + 0.5, T); ctx.clip();
          const k0 = Math.floor((x - 22) / 19), k1 = Math.ceil((x + T + 22) / 19);
          for (let k = k0; k <= k1; k++) {
            const sw = 13 + hash2(k, ty, 85) * 9, sh = 8 + hash2(k, ty, 86) * 6, sx = k * 19 + (hash2(k, ty, 84) - 0.5) * 8 - sw / 2, sy = y + 12.5 + hash2(k, ty, 87) * 3.5, v = hash2(k, ty, 88);
            ctx.fillStyle = css(mix(mix(b.earth, b.stone, 0.55), v > 0.5 ? b.earthLip : b.earthDeep, Math.abs(v - 0.5) * 0.5));
            roundedRect(ctx, sx, sy, sw, sh, 3.2); ctx.fill();
            ctx.fillStyle = rgba(b.earthLipHi, 0.16); ctx.fillRect(sx + 2.5, sy + 0.6, sw - 5, 1.2);
            ctx.fillStyle = 'rgba(12,4,14,0.28)'; ctx.fillRect(sx + 1.5, sy + sh - 2, sw - 3, 2);
          }
          ctx.restore();
        }
        if (depth >= 1 && depth <= 2 && hash2(tx, ty, 5) < 0.14) { const sx = x + 6 + hash2(tx, ty, 6) * 18, sy = y + 8 + hash2(tx, ty, 7) * 14, sr = 4 + hash2(tx, ty, 8) * 6; ctx.fillStyle = rgba(b.stone, 0.75); ctx.beginPath(); ctx.ellipse(sx, sy, sr, sr * 0.62, hash2(tx, ty, 9), 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,220,180,0.14)'; ctx.beginPath(); ctx.ellipse(sx - 1, sy - sr * 0.25, sr * 0.6, sr * 0.2, 0, 0, TAU); ctx.fill(); }
      }
    }
    // ---- grain
    ctx.globalAlpha = 0.08; ctx.fillStyle = ctx.createPattern(grainTile(), 'repeat'); ctx.fillRect(X0, Y0, SZ, SZ); ctx.globalAlpha = 1;
    // ---- edges: sunlit lips, shaded undersides, rim light on the sun side
    for (let ty = ty0 - 1; ty <= ty0 + 16; ty++) for (let tx = tx0 - 1; tx <= tx0 + 16; tx++) {
      if (!solid(tx, ty)) continue;
      const x = tx * T, y = ty * T, ad = adobe(tx, ty);
      const up = !solid(tx, ty - 1), dn = !solid(tx, ty + 1), lf = !solid(tx - 1, ty), rt = !solid(tx + 1, ty);
      if (dn) { const g = ctx.createLinearGradient(0, y + T - 16, 0, y + T); g.addColorStop(0, 'rgba(12,4,14,0)'); g.addColorStop(1, 'rgba(12,4,14,0.62)'); ctx.fillStyle = g; ctx.fillRect(x, y + T - 16, T + 0.5, 16); }
      if (lf) { const g = ctx.createLinearGradient(x, 0, x + 12, 0); g.addColorStop(0, 'rgba(12,4,14,0.5)'); g.addColorStop(1, 'rgba(12,4,14,0)'); ctx.fillStyle = g; ctx.fillRect(x, y, 12, T + 0.5); }
      if (rt && !wet(tx + 1, ty)) { ctx.fillStyle = rgba(b.rim, 0.5); ctx.fillRect(x + T - 2.2, y, 2.2, T + 0.5); ctx.fillStyle = rgba(b.rim, 0.14); ctx.fillRect(x + T - 7, y, 5, T + 0.5); }
      if ((rt && wet(tx + 1, ty + 1)) || (lf && wet(tx - 1, ty + 1))) { // a quay wall darkens toward and below the waterline
        const wl = lvl.water.find((w) => Math.abs((tx + (rt ? 1.5 : -0.5)) * T - (w.x0 + w.x1) / 2) < (w.x1 - w.x0) / 2 + T);
        if (wl && y + T > wl.y) { const y0w = Math.max(y, wl.y), xa = rt ? x + T : x, xb = rt ? x + T - 20 : x + 20; const qg = ctx.createLinearGradient(xa, 0, xb, 0); qg.addColorStop(0, rgba(b.waterDeep, 0.85)); qg.addColorStop(1, rgba(b.waterDeep, 0)); ctx.fillStyle = qg; ctx.fillRect(Math.min(xa, xb), y0w, 20, y + T - y0w + 0.5); }
      }
      if (up) {
        if (ad) {
          const w1 = hash2(tx, ty, 50) * 1.6, w2 = hash2(tx + 1, ty, 50) * 1.6;
          ctx.fillStyle = b.adobeLip;
          ctx.beginPath(); ctx.moveTo(x - 0.3, y); ctx.lineTo(x + T + 0.3, y); ctx.lineTo(x + T + 0.3, y + 5 + w2); ctx.quadraticCurveTo(x + T / 2, y + 5.5 + (w1 + w2) * 0.9, x - 0.3, y + 5 + w1); ctx.closePath(); ctx.fill();
          ctx.fillStyle = b.adobeLipHi; ctx.fillRect(x - 0.3, y, T + 0.6, 1.6);
          const g = ctx.createLinearGradient(0, y + 6, 0, y + 15); g.addColorStop(0, 'rgba(12,4,14,0.4)'); g.addColorStop(1, 'rgba(12,4,14,0)'); ctx.fillStyle = g; ctx.fillRect(x, y + 6.5, T + 0.5, 9);
        } else if (wet(tx, ty)) { // the canal bed is lost in the dark
        } else {
          // flagstones: joints fall on one irregular rhythm for the whole street, so slabs run on across tiles
          const th = 9.5;
          ctx.fillStyle = b.earthLip; ctx.fillRect(x - 0.3, y, T + 0.6, th);
          const k0 = Math.floor((x - 16) / 27), k1 = Math.ceil((x + T + 16) / 27);
          let prev = null;
          for (let k = k0; k <= k1; k++) {
            const jx = k * 27 + (hash2(k, ty, 81) - 0.5) * 15;
            if (prev !== null) {
              const a0 = Math.max(prev, x - 0.3), a1 = Math.min(jx, x + T + 0.3);
              if (a1 > a0) { const v = hash2(k, ty, 82); ctx.fillStyle = v > 0.5 ? rgba(b.earthLipHi, (v - 0.5) * 0.55) : `rgba(18,7,18,${(0.5 - v) * 0.42})`; ctx.fillRect(a0, y, a1 - a0, th); if (hash2(k, ty, 83) < 0.3) { ctx.fillStyle = 'rgba(18,7,18,0.16)'; ctx.fillRect(a0, y + th - 2.4, a1 - a0, 2.4); } }
            }
            if (jx >= x - 0.7 && jx < x + T) { ctx.fillStyle = 'rgba(14,5,16,0.62)'; ctx.fillRect(jx - 0.8, y + 1, 1.6, th - 1); }
            prev = jx;
          }
          ctx.fillStyle = b.earthLipHi; ctx.fillRect(x - 0.3, y, T + 0.6, 1.5);
          ctx.fillStyle = 'rgba(14,5,16,0.66)'; ctx.fillRect(x - 0.3, y + th, T + 0.6, 1.7);
          const g = ctx.createLinearGradient(0, y + th + 1, 0, y + th + 12); g.addColorStop(0, 'rgba(12,4,14,0.42)'); g.addColorStop(1, 'rgba(12,4,14,0)'); ctx.fillStyle = g; ctx.fillRect(x, y + th + 1.6, T + 0.5, 11);
        }
      }
    }
    ctx.restore();
    // ---- round the outer corners (adobe is hand-smoothed, never sharp)
    ctx.save(); ctx.globalCompositeOperation = 'destination-out';
    for (let ty = ty0 - 1; ty <= ty0 + 16; ty++) for (let tx = tx0 - 1; tx <= tx0 + 16; tx++) {
      if (!solid(tx, ty)) continue;
      const x = tx * T, y = ty * T;
      const up = !solid(tx, ty - 1), dn = !solid(tx, ty + 1), lf = !solid(tx - 1, ty), rt = !solid(tx + 1, ty);
      const cut = (cx, cy, sx, sy, r) => { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + sx * r, cy); ctx.arc(cx + sx * r, cy + sy * r, r, sy > 0 ? -Math.PI / 2 : Math.PI / 2, sx > 0 ? Math.PI : 0, sx * sy > 0); ctx.closePath(); ctx.fill(); };
      if (up && lf) cut(x, y, 1, 1, 7); if (up && rt) cut(x + T, y, -1, 1, 7);
      if (dn && lf) cut(x, y + T, 1, -1, 5); if (dn && rt) cut(x + T, y + T, -1, -1, 5);
    }
    ctx.restore();
    // ---- dry grass stands in a few joints of the street, in front of whoever walks by
    for (let ty = ty0 - 1; ty <= ty0 + 16; ty++) for (let tx = tx0 - 1; tx <= tx0 + 16; tx++) {
      if (!solid(tx, ty) || solid(tx, ty - 1) || adobe(tx, ty) || lvl.get(tx, ty - 1) === PLAT) continue;
      if (hash2(tx, ty, 64) > 0.2 || !solid(tx - 1, ty) || !solid(tx + 1, ty) || wet(tx, ty)) continue;
      const gx = tx * T + 5 + hash2(tx, ty, 65) * 22, gy = ty * T + 1.5, nb = 3 + ((hash2(tx, ty, 66) * 3) | 0);
      for (let i = 0; i < nb; i++) {
        const a = (i - (nb - 1) / 2) * 0.42 + (hash2(tx + i, ty, 67) - 0.5) * 0.3, len = 5 + hash2(tx, ty + i, 68) * 6;
        const ex = gx + Math.sin(a) * len * 1.1, ey = gy - Math.cos(a) * len;
        ctx.strokeStyle = i % 2 ? css(mix(b.earthLip, b.edge, 0.45)) : css(mix(b.earthLipHi, b.earth, 0.35)); ctx.lineWidth = 1.3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(gx + (i - nb / 2) * 1.2, gy); ctx.quadraticCurveTo(gx + Math.sin(a) * len * 0.3, gy - len * 0.6, ex, ey); ctx.stroke();
      }
    }
    if (!this.platsBehind && this.paintPlats(ctx, tx0, ty0)) any = true;
    return any;
  }

  // One-way platforms: planks, awnings, boat decks. They belong to the front layer, except in the arena, where
  // they are painted behind the fighters so a plank never cuts across the boss's head.
  paintPlats(ctx, tx0, ty0) {
    const lvl = this.lvl, b = this.b, A = lvl.art, W = lvl.w;
    const solid = (x, y) => lvl.get(x, y) === SOLID;
    const wet = (tx, ty) => lvl.water.some((w) => (tx + 0.5) * T > w.x0 && (tx + 0.5) * T < w.x1 && ty * T >= w.y - 2);
    let any = false;
    for (let ty = ty0 - 1; ty <= ty0 + 16; ty++) for (let tx = tx0 - 1; tx <= tx0 + 16; tx++) {
      if (lvl.get(tx, ty) !== PLAT || tx < 0 || tx >= W) continue;
      any = true;
      const x = tx * T, y = ty * T, kind = A.platKind[ty * W + tx];
      const first = lvl.get(tx - 1, ty) !== PLAT, last = lvl.get(tx + 1, ty) !== PLAT;
      if (kind === 1) { // market awning
        let sx = tx; while (lvl.get(sx - 1, ty) === PLAT) sx--;
        const seed = hash2(sx, ty, 77), c1 = b.cloth[(seed * 4) | 0], c2 = b.cloth[4];
        ctx.fillStyle = 'rgba(12,4,14,0.25)'; ctx.fillRect(x, y + 9, T, 5);
        for (let i = 0; i < 2; i++) { ctx.fillStyle = (tx * 2 + i) % 2 ? c1 : c2; ctx.fillRect(x + i * 16, y, 16.4, 9); ctx.beginPath(); ctx.moveTo(x + i * 16, y + 8.6); ctx.quadraticCurveTo(x + i * 16 + 8, y + 17, x + i * 16 + 16.4, y + 8.6); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x, y, T, 1.8);
        ctx.fillStyle = 'rgba(12,4,14,0.22)'; ctx.fillRect(x, y + 5.5, T, 3.5);
      } else if (kind === 2) { // boat deck
        ctx.fillStyle = b.plank; ctx.fillRect(x, y, T + 0.5, 7); ctx.fillStyle = b.plankHi; ctx.fillRect(x, y, T + 0.5, 2);
        ctx.fillStyle = 'rgba(12,4,14,0.35)'; ctx.fillRect(x + 15.5, y + 2, 1, 5);
      } else if (wet(tx, ty)) { // a sunken step: only a dim shape under the surface
        ctx.fillStyle = css(mix(b.plank, b.waterDeep, 0.66)); ctx.fillRect(x - 0.3, y, T + 0.6, 8);
        ctx.fillStyle = css(mix(b.plankHi, b.waterDeep, 0.6)); ctx.fillRect(x - 0.3, y, T + 0.6, 1.6);
      } else { // lashed timber walkway on brackets
        ctx.fillStyle = 'rgba(12,4,14,0.3)'; ctx.fillRect(x, y + 9, T + 0.5, 4);
        ctx.fillStyle = b.plank; ctx.fillRect(x - 0.3, y, T + 0.6, 9);
        ctx.fillStyle = b.plankHi; ctx.fillRect(x - 0.3, y, T + 0.6, 2.2);
        ctx.fillStyle = 'rgba(12,4,14,0.4)'; ctx.fillRect(x + 10 + hash2(tx, ty, 2) * 12, y + 2.2, 1.2, 6.8);
        ctx.fillStyle = b.wood; ctx.beginPath(); ctx.arc(x + 16, y + 11.5, 3.6, 0, TAU); ctx.fill(); // beam end under the planks
        if (first || last) {
          const ex = first ? x : x + T;
          ctx.fillStyle = b.rope; ctx.fillRect(ex - (first ? 0 : 5), y - 1, 5, 11);
          const wallSide = first ? solid(tx - 1, ty) || solid(tx - 1, ty + 1) : solid(tx + 1, ty) || solid(tx + 1, ty + 1);
          if (wallSide) { ctx.strokeStyle = b.wood; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(ex, y + 26); ctx.lineTo(ex + (first ? 20 : -20), y + 9); ctx.stroke(); }
        }
      }
    }
    return any;
  }

  // ---------------------------------------------------------------- live layers
  // Water mirrors whatever has already been drawn above it (sky, skyline, boats, the player), squashed
  // and broken into wobbling scanlines, then tinted with depth and scattered with glints.
  drawWater(ctx, view, time, k) {
    const b = this.b, cv = ctx.canvas;
    for (const w of this.lvl.water) {
      if (w.x1 < view.x || w.x0 > view.x + view.w || w.y > view.y + view.h || (w.bed || w.y + 80) < view.y) continue;
      const bedY = w.bed || w.y + 2.6 * T;
      const x0 = w.x0, x1 = w.x1, y = w.y;
      const surf = (x) => y + Math.sin(x * 0.045 + time * 1.6) * 1.5 + Math.sin(x * 0.11 - time * 2.3) * 0.8;
      // ---- reflection, in device pixels
      const tr = ctx.getTransform();
      const dx0 = Math.max(0, Math.round(x0 * tr.a + tr.e)), dx1 = Math.min(cv.width, Math.round(x1 * tr.a + tr.e));
      const dys = Math.round(y * tr.d + tr.f), dyb = Math.min(cv.height, Math.round(bedY * tr.d + tr.f));
      if (dx1 > dx0 && dyb > dys && dys > 0) {
        // copy the strip above the surface once, then mirror it from that copy
        const sw = dx1 - dx0, depthPx = dyb - dys, srcH = Math.min(dys, Math.ceil(depthPx * 1.5) + 4);
        if (!this.refl || this.refl.width < sw || this.refl.height < srcH) { const old = this.refl; this.refl = makeCanvas(Math.max(sw, old ? old.width : 0), Math.max(srcH, old ? old.height : 0)); freeCanvas(old); }
        const rc = this.refl.getContext('2d');
        rc.globalCompositeOperation = 'copy';
        rc.drawImage(cv, dx0, dys - srcH, sw, srcH, 0, 0, sw, srcH);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath(); ctx.rect(dx0, dys, sw, depthPx); ctx.clip();
        // thin slices and a long, slow wobble: neighbouring rows shift by less than a pixel, so edges
        // ripple instead of stair-stepping
        const slice = Math.max(1, Math.round(tr.d));
        ctx.globalAlpha = 0.74;
        for (let j = 0; j < depthPx; j += slice) {
          const src = srcH - 2 - j * 1.5; // squashed mirror
          if (src < 0) break;
          const jj = j / tr.d, amp = (0.8 + jj * 0.075) * tr.a;
          const off = Math.sin(jj * 0.085 + time * 1.9) * amp + Math.sin(jj * 0.031 - time * 1.1) * amp * 0.8;
          ctx.drawImage(this.refl, 0, src, sw, slice + 1, dx0 + off, dys + j, sw, slice + 1);
        }
        ctx.restore();
      }
      // ---- ripples break the mirror: slivers of sky and of dark water cut across it, wider toward the viewer
      const span = x1 - x0, deep = bedY - y;
      ctx.save(); ctx.beginPath(); ctx.rect(x0, y - 2, span, deep + 2); ctx.clip();
      const nr = this.lowFx ? 0 : Math.min(120, Math.round(span / 9));
      for (let i = 0; i < nr; i++) {
        const light = i % 4 === 0, d0 = hash2(i, 11, 96), d = light ? d0 * d0 * 0.4 : d0, yy = y + 3 + d * (deep - 8);
        const len = (16 + hash2(i, 13, 97) * 34) * (0.7 + d * 1.2), sp = (hash2(i, 5, 98) - 0.5) * 11;
        const xx = x0 + ((((hash2(i, 3, 99) * span + time * sp) % span) + span) % span);
        const tw = 0.5 + 0.5 * Math.sin(time * (0.9 + hash2(i, 1, 100) * 1.6) + i * 2.3);
        ctx.globalAlpha = (light ? 0.06 + 0.16 * tw : 0.16 + 0.22 * tw) * (1 - d * 0.4);
        ctx.fillStyle = light ? b.waterTop : b.waterDeep;
        ctx.beginPath(); ctx.ellipse(xx, yy, len * 0.7, light ? 0.5 : 0.6 + d * 1.1, 0, 0, TAU); ctx.fill();
      }
      ctx.restore();
      // ---- tint: thin and bright at the surface, murky below
      const g = ctx.createLinearGradient(0, y, 0, bedY);
      g.addColorStop(0, rgba(b.waterTop, 0.2)); g.addColorStop(0.22, rgba(b.waterMid, 0.56)); g.addColorStop(0.62, rgba(b.waterDeep, 0.9)); g.addColorStop(1, rgba(mix(b.waterDeep, b.earthDeep, 0.25), 1));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x0, bedY);
      for (let x = x0; x <= x1 + 8; x += 8) { const xx = Math.min(x, x1); ctx.lineTo(xx, surf(xx)); }
      ctx.lineTo(x1, bedY); ctx.closePath(); ctx.fill();
      // ---- where a hull meets the water: a dark contact line under it
      for (const bt of this.lvl.art.boats) { const bx0 = bt.x * T - 9, bx1 = (bt.x + bt.len) * T + 14; if (bx1 < x0 || bx0 > x1) continue; const cg = ctx.createLinearGradient(0, y, 0, y + 22); cg.addColorStop(0, 'rgba(6,3,12,0.72)'); cg.addColorStop(0.5, 'rgba(6,3,12,0.4)'); cg.addColorStop(1, 'rgba(6,3,12,0)'); ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(bx0, y); ctx.lineTo(bx1, y); ctx.lineTo(bx1 - 14 + Math.sin(time * 1.3 + bx1) * 2, y + 22); ctx.lineTo(bx0 + 14 + Math.sin(time * 1.1 + bx0) * 2, y + 22); ctx.closePath(); ctx.fill(); }
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      // ---- lamps lay a broken column of light on the water
      if (!this.lowFx) for (const l of this.lights) {
        if (l.x < x0 + 6 || l.x > x1 - 6 || l.y > y - 6 || l.y < y - 330) continue;
        const col = l.color === 'window' ? b.windowLit : l.color === 'tech' ? b.tech : b.lamp, reach = Math.min(deep - 4, 44 + l.r * 0.5), kk = 1 - (y - l.y) / 520;
        ctx.fillStyle = col;
        for (let j = 0; j < 12; j++) {
          const f = j / 12, yy = y + 2.5 + f * reach;
          const ww = (8 + 6 * Math.sin(j * 1.9 + l.ph * 7)) * (1 - f * 0.45) * (0.8 + 0.4 * Math.sin(time * 2.3 + j * 1.4 + l.ph));
          const ox = Math.sin(time * 1.7 + j * 0.9 + l.ph * 3) * (1.5 + f * 5);
          ctx.globalAlpha = (l.color === 'tech' ? 0.4 : 0.62) * kk * Math.pow(1 - f, 1.2) * (0.7 + 0.3 * Math.sin(time * 3.1 + j * 2.2 + l.ph));
          ctx.beginPath(); ctx.ellipse(l.x + ox, yy, Math.max(2, ww), 1.2 + f * 0.9, 0, 0, TAU); ctx.fill();
        }
      }
      // ---- small bright curls where each hull cuts the surface
      ctx.strokeStyle = b.waterGlint; ctx.lineWidth = 1.2;
      for (const bt of this.lvl.art.boats) for (const ex of [bt.x * T - 10, (bt.x + bt.len) * T + 15]) { if (ex < x0 + 4 || ex > x1 - 4) continue; ctx.globalAlpha = 0.3 + 0.25 * Math.sin(time * 2.1 + ex * 0.05); ctx.beginPath(); ctx.ellipse(ex, y + 1.6, 7 + 2.5 * Math.sin(time * 1.6 + ex * 0.03), 1.5, 0, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke(); }
      // ---- glints: short bright dashes that drift and twinkle, densest near the surface
      for (let i = 0; i < 54; i++) {
        const d = hash2(i, 7, 91), yy = y + 2.5 + d * d * (bedY - y - 10);
        const ph = hash2(i, 3, 92) * span, sp = (0.5 + hash2(i, 5, 93)) * 8;
        const len = (8 + hash2(i, 9, 94) * 30) * (1 - d * 0.6);
        const xx = x0 + len / 2 + ((ph + time * sp) % Math.max(1, span - len));
        const tw = 0.5 + 0.5 * Math.sin(time * (1.2 + hash2(i, 1, 95) * 2.4) + i * 1.7);
        ctx.globalAlpha = (0.06 + 0.42 * tw * tw) * (1 - d * 0.8);
        ctx.fillStyle = b.waterGlint;
        ctx.beginPath(); ctx.ellipse(xx, yy, len / 2, 0.8 + (1 - d) * 0.5, 0, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = rgba(b.waterGlint, 0.55); ctx.lineWidth = 1.1;
      ctx.beginPath(); for (let x = x0; x <= x1 + 8; x += 8) { const xx = Math.min(x, x1); ctx.lineTo(xx, surf(xx)); } ctx.stroke();
      ctx.restore();
    }
  }

  // Drawn after the front layer: the canal bed and everything under it takes the colour the water ends in,
  // so the water has no visible bottom.
  drawWaterBed(ctx, view) {
    const b = this.b;
    ctx.fillStyle = css(mix(b.waterDeep, b.earthDeep, 0.25));
    for (const w of this.lvl.water) {
      const bedY = w.bed || w.y + 2.6 * T;
      if (w.x1 < view.x || w.x0 > view.x + view.w || bedY > view.y + view.h) continue;
      ctx.fillRect(w.x0, bedY - 0.5, w.x1 - w.x0, view.y + view.h - bedY + 2);
    }
  }

  drawLights(ctx, view, time) {
    const b = this.b;
    if (this.lowFx) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const l of this.lights) {
      if (l.x < view.x - l.r || l.x > view.x + view.w + l.r || l.y < view.y - l.r || l.y > view.y + view.h + l.r) continue;
      const fl = 0.82 + 0.1 * Math.sin(time * 7.3 + l.ph * 5) + 0.08 * Math.sin(time * 13.1 + l.ph * 11);
      ctx.globalAlpha = (l.color === 'window' ? 0.22 : 0.34) * fl;
      const r = l.r * (0.96 + 0.04 * fl);
      ctx.drawImage(glowSprite(l.color === 'window' ? b.windowLit : l.color === 'tech' ? b.tech : b.lamp, 128), l.x - r, l.y - r, r * 2, r * 2);
    }
    ctx.restore();
  }
}
