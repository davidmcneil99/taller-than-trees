// Painting toolkit for the procedural architecture and vegetation. Everything is drawn with Canvas 2D
// into offscreen canvases once, then blitted. Shapes follow the reference: Sudano-Sahelian adobe
// (battered walls, engaged pilasters, toron stick bundles, parapet finials), painted geometric bands,
// thatched cones, baobabs and umbrella acacias, each with a small technological twist.
import { RNG, TAU, lerp, clamp, makeCanvas, hash2, fbm, mix, css, rgba, hex } from './util.js';

// ---------------------------------------------------------------- texture tiles
let _grain = null;
export function grainTile() {
  if (_grain) return _grain;
  const n = 192, c = makeCanvas(n, n), x = c.getContext('2d');
  const img = x.createImageData(n, n), d = img.data;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    // tileable noise: blend four offsets
    const u = i / n, v = j / n;
    const f = (a, b) => fbm(a * 9, b * 9, 5, 4) * 0.6 + hash2(Math.floor(a * n), Math.floor(b * n), 9) * 0.4;
    const val = (f(u, v) * (1 - u) + f(u - 1, v) * u) * (1 - v) + (f(u, v - 1) * (1 - u) + f(u - 1, v - 1) * u) * v;
    const k = (i + j * n) * 4, g = Math.floor(clamp(val, 0, 1) * 255);
    d[k] = d[k + 1] = d[k + 2] = g; d[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  _grain = c;
  return c;
}

// Overlay grain on whatever is already drawn (clipped to existing pixels).
export function applyGrain(ctx, x, y, w, h, amount = 0.22, scale = 1) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const pat = ctx.createPattern(grainTile(), 'repeat');
  ctx.globalAlpha = amount;
  ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.fillStyle = pat; ctx.globalCompositeOperation = 'source-atop';
  // darken where the noise is dark, lighten where it is bright: two passes
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillRect(0, 0, w / scale, h / scale);
  ctx.restore();
}

// ---------------------------------------------------------------- geometric bands
// Painted friezes in the manner of Ndebele and Sahelian wall decoration: bold shapes, dark outlines.
export function motifBand(ctx, x, y, w, h, seed, cols, outline = '#1d0f18') {
  const rng = new RNG(seed * 131 + 7);
  const type = rng.int(0, 5);
  const u = h * (type === 3 ? 1 : 2);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = cols[0]; ctx.fillRect(x, y, w, h);
  ctx.lineWidth = Math.max(1, h * 0.07); ctx.strokeStyle = outline; ctx.lineJoin = 'miter';
  const n = Math.ceil(w / u) + 1;
  for (let i = -1; i < n; i++) {
    const px = x + i * u;
    const a = cols[1 + (i & 1)], b = cols[2 - (i & 1)];
    if (type === 0) { // triangles point up and down
      ctx.beginPath(); ctx.moveTo(px, y + h); ctx.lineTo(px + u / 2, y); ctx.lineTo(px + u, y + h); ctx.closePath(); ctx.fillStyle = a; ctx.fill(); ctx.stroke();
    } else if (type === 1) { // diamonds
      ctx.beginPath(); ctx.moveTo(px, y + h / 2); ctx.lineTo(px + u / 2, y + h * 0.08); ctx.lineTo(px + u, y + h / 2); ctx.lineTo(px + u / 2, y + h * 0.92); ctx.closePath(); ctx.fillStyle = a; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(px + u / 2, y + h / 2, h * 0.12, 0, TAU); ctx.fillStyle = b; ctx.fill();
    } else if (type === 2) { // stepped pyramids
      const s = h / 3;
      ctx.beginPath(); ctx.moveTo(px, y + h); ctx.lineTo(px, y + h - s); ctx.lineTo(px + u * 0.17, y + h - s); ctx.lineTo(px + u * 0.17, y + h - 2 * s); ctx.lineTo(px + u * 0.34, y + h - 2 * s); ctx.lineTo(px + u * 0.34, y); ctx.lineTo(px + u * 0.66, y); ctx.lineTo(px + u * 0.66, y + h - 2 * s); ctx.lineTo(px + u * 0.83, y + h - 2 * s); ctx.lineTo(px + u * 0.83, y + h - s); ctx.lineTo(px + u, y + h - s); ctx.lineTo(px + u, y + h); ctx.closePath();
      ctx.fillStyle = a; ctx.fill(); ctx.stroke();
    } else if (type === 3) { // chevrons
      ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px + u / 2, y + h / 2); ctx.lineTo(px, y + h); ctx.lineTo(px + u / 2, y + h); ctx.lineTo(px + u, y + h / 2); ctx.lineTo(px + u / 2, y); ctx.closePath(); ctx.fillStyle = a; ctx.fill(); ctx.stroke();
    } else if (type === 4) { // zigzag line pair
      ctx.beginPath(); ctx.moveTo(px, y + h * 0.75); ctx.lineTo(px + u / 2, y + h * 0.25); ctx.lineTo(px + u, y + h * 0.75);
      ctx.strokeStyle = a; ctx.lineWidth = h * 0.22; ctx.stroke(); ctx.strokeStyle = outline; ctx.lineWidth = Math.max(1, h * 0.07);
    } else { // squares within squares
      const m = h * 0.14;
      ctx.beginPath(); ctx.rect(px + m, y + m, u - 2 * m, h - 2 * m); ctx.fillStyle = a; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.rect(px + u * 0.3, y + h * 0.3, u * 0.4, h * 0.4); ctx.fillStyle = b; ctx.fill(); ctx.stroke();
    }
  }
  ctx.beginPath(); ctx.moveTo(x, y + ctx.lineWidth / 2); ctx.lineTo(x + w, y + ctx.lineWidth / 2); ctx.moveTo(x, y + h - ctx.lineWidth / 2); ctx.lineTo(x + w, y + h - ctx.lineWidth / 2); ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- silhouettes for the skyline
// A battered Sahelian tower. Three variants: a minaret with a single spire, a square tower crowned with
// three finials and engaged pilasters, and a stepped tower. Toron sticks bristle from the flanks.
export function sahelTower(ctx, x, baseY, w, h, o) {
  const rng = new RNG(o.seed || 1);
  const variant = o.variant !== undefined ? o.variant : rng.int(0, 2);
  const wt = w * (variant === 0 ? 0.62 + rng.next() * 0.1 : 0.8 + rng.next() * 0.08), r = wt * (variant === 0 ? 0.26 : 0.1);
  const top = baseY - h;
  ctx.fillStyle = o.fill;
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(x - w / 2, baseY);
    ctx.lineTo(x - wt / 2, top + r);
    ctx.quadraticCurveTo(x - wt / 2, top, x - wt / 2 + r, top);
    ctx.lineTo(x + wt / 2 - r, top);
    ctx.quadraticCurveTo(x + wt / 2, top, x + wt / 2, top + r);
    ctx.lineTo(x + w / 2, baseY);
    ctx.closePath(); ctx.fill();
  };
  body();
  const finial = (fx, fy, fw, fh) => { ctx.beginPath(); ctx.moveTo(fx - fw, fy + 1); ctx.quadraticCurveTo(fx - fw * 0.5, fy - fh * 0.6, fx, fy - fh); ctx.quadraticCurveTo(fx + fw * 0.5, fy - fh * 0.6, fx + fw, fy + 1); ctx.closePath(); ctx.fill(); };
  let lampY = top;
  if (variant === 0) { const ph = w * (0.7 + rng.next() * 0.5); finial(x, top, wt * 0.16, ph); lampY = top - ph; }
  else if (variant === 1) { const fh = w * 0.3; for (const k of [-1, 0, 1]) finial(x + k * wt * 0.36, top, wt * 0.12, fh * (k === 0 ? 1.5 : 1)); lampY = top - fh * 1.5; }
  else { // stepped crown
    const sw2 = wt * 0.62, sh = w * 0.5;
    ctx.fillRect(x - sw2 / 2, top - sh, sw2, sh + 1);
    for (const k of [-1, 1]) finial(x + k * wt * 0.4, top, wt * 0.09, w * 0.2);
    finial(x, top - sh, sw2 * 0.2, w * 0.36); lampY = top - sh - w * 0.36;
  }
  // the egg on the pinnacle is a lamp here
  if (o.lamp) { ctx.fillStyle = o.lamp; ctx.beginPath(); ctx.arc(x, lampY - w * 0.04, Math.max(1.2, w * 0.05), 0, TAU); ctx.fill(); }
  // toron rows
  const rows = Math.max(2, Math.floor(h / (w * 0.62)));
  ctx.fillStyle = o.stick || o.fill;
  for (let i = 1; i <= rows; i++) {
    const yy = top + r + (i - 0.4) * ((h - r) / (rows + 0.6));
    const half = lerp(wt, w, (yy - top) / h) / 2;
    const len = w * 0.14, th = Math.max(1, w * 0.03);
    for (const sd of [-1, 1]) ctx.fillRect(x + sd * half - (sd < 0 ? len : 0), yy, len, th);
    if (o.detail) for (let k = -2; k <= 2; k++) ctx.fillRect(x + k * half * 0.36 - th, yy, th * 2, th * 2);
  }
  if (o.detail && variant !== 0) { // engaged pilasters
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (const k of [-0.3, 0, 0.3]) ctx.fillRect(x + k * wt - w * 0.03, top + w * 0.2, w * 0.06, h - w * 0.2);
  }
  if (o.rim) { // low sun catches one flank
    ctx.strokeStyle = o.rim; ctx.lineWidth = o.rimW || 1.5;
    ctx.beginPath(); ctx.moveTo(x + w / 2, baseY); ctx.lineTo(x + wt / 2, top + r); ctx.quadraticCurveTo(x + wt / 2, top, x + wt / 2 - r, top); ctx.stroke();
  }
  if (o.windows) {
    ctx.fillStyle = o.windows;
    const n = Math.floor(h / (w * 0.9));
    for (let i = 0; i < n; i++) if (rng.chance(0.55)) { const yy = baseY - h * 0.2 - i * (h * 0.7 / n); ctx.fillRect(x - w * 0.07 + (rng.next() - 0.5) * w * 0.3, yy, w * 0.09, w * 0.16); }
  }
}

// A flat-roofed house block with a parapet of finials.
export function parapetHouse(ctx, x, baseY, w, h, o) {
  const rng = new RNG(o.seed || 1);
  ctx.fillStyle = o.fill;
  const bat = w * 0.03;
  ctx.beginPath(); ctx.moveTo(x, baseY); ctx.lineTo(x + bat, baseY - h); ctx.lineTo(x + w - bat, baseY - h); ctx.lineTo(x + w, baseY); ctx.closePath(); ctx.fill();
  const n = Math.max(2, Math.round(w / (o.finialGap || 16)));
  const fh = o.finialH || 7;
  for (let i = 0; i <= n; i++) {
    const fx = x + bat + (i / n) * (w - 2 * bat), big = i === 0 || i === n;
    const hh = fh * (big ? 1.5 : 1), ww = fh * (big ? 0.62 : 0.45);
    ctx.beginPath(); ctx.moveTo(fx - ww, baseY - h + 0.5); ctx.quadraticCurveTo(fx - ww * 0.6, baseY - h - hh * 0.7, fx, baseY - h - hh); ctx.quadraticCurveTo(fx + ww * 0.6, baseY - h - hh * 0.7, fx + ww, baseY - h + 0.5); ctx.closePath(); ctx.fill();
  }
  if (o.rim) { ctx.strokeStyle = o.rim; ctx.lineWidth = o.rimW || 1.5; ctx.beginPath(); ctx.moveTo(x + w, baseY); ctx.lineTo(x + w - bat, baseY - h); ctx.stroke(); ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(x + bat, baseY - h); ctx.lineTo(x + w - bat, baseY - h); ctx.stroke(); ctx.globalAlpha = 1; }
  if (o.windows) {
    ctx.fillStyle = o.windows;
    const cols = Math.max(1, Math.floor(w / 22)), rows = Math.max(1, Math.floor(h / 30));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (rng.chance(0.4)) ctx.fillRect(x + (i + 0.5) * (w / cols) - 2, baseY - h + 12 + j * ((h - 14) / rows), 4, 6);
  }
  if (o.stick) { ctx.fillStyle = o.stick; const rws = Math.floor(h / 26); for (let j = 1; j <= rws; j++) for (let i = 0; i < Math.floor(w / 12); i++) ctx.fillRect(x + 6 + i * 12, baseY - h + j * 26 - 6, 3, 2); }
}

// A thatched cone: a slightly sagging profile, a ragged eave, and soft courses of straw.
// o.thatch (a colour) turns on the straw courses and the fringe; without it the cone is a plain silhouette.
export function coneRoof(ctx, x, baseY, w, h, o) {
  const hw = w / 2 + w * 0.06, rng = new RNG((o.seed || 7) + 13);
  const side = (sd) => { ctx.quadraticCurveTo(x + sd * w * 0.2, baseY - h * 0.5, x + sd * hw, baseY); };
  ctx.fillStyle = o.fill;
  ctx.beginPath(); ctx.moveTo(x - hw, baseY); ctx.quadraticCurveTo(x - w * 0.2, baseY - h * 0.5, x, baseY - h); side(1);
  if (o.thatch) { // ragged eave: uneven tufts hang below the line
    const n = Math.max(8, Math.round(w / 9));
    for (let i = n; i >= 0; i--) { const fx = x - hw + (i / n) * hw * 2; ctx.lineTo(fx + hw / n, baseY + 2 + rng.next() * 5); ctx.lineTo(fx, baseY + rng.next() * 2); }
  }
  ctx.closePath(); ctx.fill();
  if (o.thatch) {
    ctx.save(); ctx.clip();
    const rows = Math.max(4, Math.round(h / 15));
    for (let r = 1; r <= rows; r++) { // each course a shade apart, its lower edge frayed
      const f = r / rows, yy = baseY - h + h * f, half = hw * Math.pow(f, 0.86) + 3;
      ctx.fillStyle = r % 2 ? 'rgba(255,236,190,0.07)' : 'rgba(10,6,14,0.12)';
      ctx.beginPath(); ctx.moveTo(x - half, yy - h / rows); ctx.lineTo(x + half, yy - h / rows);
      const n = Math.max(6, Math.round(half / 5));
      for (let i = n; i >= 0; i--) { const fx = x - half + (i / n) * half * 2; ctx.lineTo(fx, yy + 1 + rng.next() * 3.2 - Math.abs(fx - x) / half * 2); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(10,6,14,0.3)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let i = 0; i <= n; i++) { const fx = x - half + (i / n) * half * 2, fy = yy + 1 + ((i * 7 + r * 3) % 5) * 0.6; if (i === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy); }
      ctx.stroke();
    }
    // straw runs down the slope
    ctx.strokeStyle = 'rgba(255,236,190,0.06)'; ctx.lineWidth = 1;
    for (let i = 0; i < 26; i++) { const u = rng.next() * 2 - 1, f0 = 0.15 + rng.next() * 0.7, len = 0.08 + rng.next() * 0.1; ctx.beginPath(); ctx.moveTo(x + u * hw * f0, baseY - h + h * f0); ctx.lineTo(x + u * hw * (f0 + len), baseY - h + h * (f0 + len)); ctx.stroke(); }
    ctx.restore();
  }
  if (o.rim) { ctx.strokeStyle = o.rim; ctx.lineWidth = o.rimW || 1.5; ctx.beginPath(); ctx.moveTo(x + hw, baseY); ctx.quadraticCurveTo(x + w * 0.2, baseY - h * 0.5, x, baseY - h); ctx.stroke(); }
  // a clay cap pins the peak; the lamp sits on it
  ctx.fillStyle = o.cap || o.fill; ctx.beginPath(); ctx.moveTo(x - w * 0.045, baseY - h + h * 0.07); ctx.quadraticCurveTo(x, baseY - h - h * 0.05, x + w * 0.045, baseY - h + h * 0.07); ctx.closePath(); ctx.fill();
  if (o.lamp) { ctx.fillStyle = o.lamp; ctx.beginPath(); ctx.arc(x, baseY - h - 2, Math.max(1.2, w * 0.035), 0, TAU); ctx.fill(); }
}

export function dome(ctx, x, baseY, w, h, o) {
  ctx.fillStyle = o.fill;
  ctx.beginPath(); ctx.moveTo(x - w / 2, baseY); ctx.bezierCurveTo(x - w / 2, baseY - h * 1.25, x + w / 2, baseY - h * 1.25, x + w / 2, baseY); ctx.closePath(); ctx.fill();
  if (o.rim) { ctx.strokeStyle = o.rim; ctx.lineWidth = o.rimW || 1.5; ctx.beginPath(); ctx.moveTo(x + w / 2, baseY); ctx.bezierCurveTo(x + w / 2, baseY - h * 0.9, x + w * 0.2, baseY - h * 0.96, x + w * 0.05, baseY - h * 0.94); ctx.stroke(); }
}

// ---------------------------------------------------------------- trees
// African baobab: a bottle trunk that swells low and closes at the shoulders, then a few thick limbs that
// taper fast, fork once or twice and end in short fingers. Mostly bare: the "upside-down tree".
export function baobab(ctx, x, baseY, s, o) {
  const rng = new RNG(o.seed || 3);
  const tw = s * (0.27 + rng.next() * 0.07), th = s * (0.5 + rng.next() * 0.1);
  ctx.fillStyle = o.fill; ctx.strokeStyle = o.fill; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const lean = (rng.next() - 0.5) * tw * 0.14;
  const topW = tw * (0.56 + rng.next() * 0.1), tx = x + lean, ty = baseY - th;
  const right = () => { ctx.bezierCurveTo(tx + topW * 0.58, ty + th * 0.18, x + tw * 0.52, baseY - th * 0.62, x + tw * 0.54, baseY - th * 0.36); ctx.bezierCurveTo(x + tw * 0.58, baseY - th * 0.2, x + tw * 0.5, baseY - th * 0.07, x + tw * 0.7, baseY); };
  ctx.beginPath();
  ctx.moveTo(x - tw * 0.68, baseY);
  ctx.bezierCurveTo(x - tw * 0.5, baseY - th * 0.07, x - tw * 0.57, baseY - th * 0.2, x - tw * 0.52, baseY - th * 0.36);
  ctx.bezierCurveTo(x - tw * 0.5, baseY - th * 0.62, tx - topW * 0.57, ty + th * 0.18, tx - topW * 0.5, ty);
  ctx.quadraticCurveTo(tx, ty - th * 0.07, tx + topW * 0.5, ty);
  right();
  ctx.closePath(); ctx.fill();
  const limb = (bx, by, ang, len, w0, level) => {
    const a1 = ang + (rng.next() - 0.5) * 0.55;
    const ex = bx + Math.cos(a1) * len, ey = by + Math.sin(a1) * len;
    const w1 = Math.max(s * 0.007, w0 * (level > 0 ? 0.58 : 0.44)), wm = (w0 + w1) * 0.52;
    const n0x = -Math.sin(ang), n0y = Math.cos(ang), n1x = -Math.sin(a1), n1y = Math.cos(a1);
    const mx = bx + Math.cos(ang) * len * 0.5, my = by + Math.sin(ang) * len * 0.5; // the elbow keeps the heading the limb set out on
    ctx.beginPath();
    ctx.moveTo(bx + n0x * w0 / 2, by + n0y * w0 / 2);
    ctx.quadraticCurveTo(mx + n0x * wm / 2, my + n0y * wm / 2, ex + n1x * w1 / 2, ey + n1y * w1 / 2);
    ctx.arc(ex, ey, w1 / 2, a1 + Math.PI / 2, a1 - Math.PI / 2, true);
    ctx.quadraticCurveTo(mx - n0x * wm / 2, my - n0y * wm / 2, bx - n0x * w0 / 2, by - n0y * w0 / 2);
    ctx.closePath(); ctx.fill();
    if (level > 0) {
      const kids = level === 2 && rng.chance(0.35) ? 3 : 2;
      for (let k = 0; k < kids; k++) {
        const spread = (k - (kids - 1) / 2) * (0.78 + rng.next() * 0.34) + (rng.next() - 0.5) * 0.2;
        limb(ex, ey, lerp(a1 + spread, -Math.PI / 2, 0.2), len * (0.56 + rng.next() * 0.16), w1 * 0.94, level - 1);
      }
    } else { // short fingers
      const f = 2 + rng.int(0, 1);
      ctx.lineWidth = Math.max(0.9, w1 * 0.6);
      for (let k = 0; k < f; k++) {
        const a2 = lerp(a1 + (k - (f - 1) / 2) * 0.75 + (rng.next() - 0.5) * 0.3, -Math.PI / 2, 0.22), l2 = len * (0.42 + rng.next() * 0.3);
        const fx = ex + Math.cos(a2) * l2, fy = ey + Math.sin(a2) * l2;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.quadraticCurveTo(ex + Math.cos(a1) * l2 * 0.5, ey + Math.sin(a1) * l2 * 0.5, fx, fy); ctx.stroke();
        if (o.leaf && rng.chance(0.5)) { ctx.save(); ctx.fillStyle = o.leaf; ctx.beginPath(); ctx.ellipse(fx, fy, s * 0.02, s * 0.012, rng.next() * 3, 0, TAU); ctx.fill(); ctx.restore(); }
      }
    }
  };
  const n = 4 + rng.int(0, 1);
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    const ang = lerp(-Math.PI * 0.92, -Math.PI * 0.08, f) + (rng.next() - 0.5) * 0.16;
    const bx = tx + lerp(-topW * 0.3, topW * 0.3, f), by = ty + th * 0.02 - Math.sin(f * Math.PI) * th * 0.03;
    const len = s * (0.15 + rng.next() * 0.06) * (0.86 + Math.sin(f * Math.PI) * 0.2);
    limb(bx, by, ang, len, topW * (0.36 + rng.next() * 0.08), 2);
  }
  if (o.rim) { // the lit flank
    ctx.strokeStyle = o.rim; ctx.lineWidth = o.rimW || 2;
    ctx.beginPath(); ctx.moveTo(tx + topW * 0.5, ty); right(); ctx.stroke();
  }
  if (o.fold) { // a few creases ring the foot, as on old bark
    ctx.strokeStyle = o.fold; ctx.lineWidth = Math.max(1, s * 0.006);
    for (let i = 0; i < 3; i++) { const yy = baseY - th * (0.1 + i * 0.09 + rng.next() * 0.03), hw = tw * (0.5 - i * 0.02); ctx.beginPath(); ctx.moveTo(x - hw * (0.5 + rng.next() * 0.3), yy); ctx.quadraticCurveTo(x, yy + th * 0.03, x + hw * (0.4 + rng.next() * 0.4), yy - th * 0.01); ctx.stroke(); }
  }
  return { tw, th };
}

// Umbrella thorn acacia: a slender leaning trunk that forks low, limbs fanning out under a wide, flat-topped
// crown. The crown is one solid layered mass (not scattered tufts) so it reads as foliage at any size.
export function acacia(ctx, x, baseY, s, o) {
  const rng = new RNG(o.seed || 5);
  ctx.fillStyle = o.fill; ctx.strokeStyle = o.fill; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const lean = (rng.next() - 0.5) * s * 0.22;
  const forkY = baseY - s * (0.36 + rng.next() * 0.1), forkX = x + lean;
  const crownY = baseY - s * 0.9, crownW = s * (1.2 + rng.next() * 0.35);
  const cx = forkX + lean * 0.4;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.055, baseY); ctx.quadraticCurveTo(x - s * 0.018, baseY - s * 0.1, forkX - s * 0.022, forkY);
  ctx.lineTo(forkX + s * 0.022, forkY); ctx.quadraticCurveTo(x + s * 0.03, baseY - s * 0.1, x + s * 0.06, baseY); ctx.closePath(); ctx.fill();
  const topAt = (u) => crownY + u * u * s * 0.05;
  const stroke = (x0, y0, x1, y1, w, bow) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(lerp(x0, x1, 0.45) + bow, lerp(y0, y1, 0.62), x1, y1); ctx.stroke(); };
  const n = 3 + rng.int(0, 1);
  for (let i = 0; i < n; i++) {
    const u = lerp(-0.6, 0.6, i / (n - 1)) + (rng.next() - 0.5) * 0.1;
    const mx = lerp(forkX, cx + u * crownW * 0.5, 0.55), my = lerp(forkY, topAt(u) + s * 0.05, 0.6);
    stroke(forkX, forkY, mx, my, s * 0.03, -u * s * 0.03);
    for (let k = 0; k < 2; k++) {
      const u2 = u + (k ? 0.2 : -0.2) + (rng.next() - 0.5) * 0.08;
      stroke(mx, my, cx + u2 * crownW * 0.5, topAt(u2) + s * 0.03, s * 0.017, 0); // limbs run up into the mass
    }
  }
  ctx.fillStyle = o.leaf || o.fill;
  const blob = (bx, by, rx, ry, rot) => { ctx.beginPath(); ctx.ellipse(bx, by, rx, ry, rot, 0, TAU); ctx.fill(); };
  // the body: a row of wide, heavily overlapping pads
  const pads = 11;
  for (let i = 0; i < pads; i++) {
    const u = lerp(-0.86, 0.86, i / (pads - 1)) + (rng.next() - 0.5) * 0.05, k = Math.sqrt(Math.max(0, 1 - u * u));
    blob(cx + u * crownW * 0.5, topAt(u) + s * 0.03, crownW * (0.1 + 0.05 * k), s * (0.022 + 0.03 * k), (rng.next() - 0.5) * 0.1);
  }
  // a softly bumpy flat top and a ragged, hanging underside
  for (let i = 0; i < 16; i++) { const u = (i / 15) * 1.9 - 0.95 + (rng.next() - 0.5) * 0.06; blob(cx + u * crownW * 0.5, topAt(u) + s * 0.006, s * rng.range(0.045, 0.075), s * rng.range(0.014, 0.022), (rng.next() - 0.5) * 0.12); }
  for (let i = 0; i < 20; i++) { const u = (rng.next() + rng.next() - 1) * 0.92, k = Math.sqrt(Math.max(0, 1 - u * u)); blob(cx + u * crownW * 0.5, topAt(u) + s * (0.045 + 0.03 * k) + rng.range(-s * 0.008, s * 0.012), s * rng.range(0.03, 0.06), s * rng.range(0.014, 0.024), (rng.next() - 0.5) * 0.2); }
  // one or two lower side pads, each on its own limb, as these trees layer
  for (const sd of rng.chance(0.6) ? [-1, 1] : [rng.sign()]) {
    const u = sd * (0.62 + rng.next() * 0.16), px = cx + u * crownW * 0.5, py = topAt(u) + s * (0.1 + rng.next() * 0.04);
    ctx.fillStyle = o.fill; ctx.strokeStyle = o.fill; stroke(lerp(forkX, px, 0.45), lerp(forkY, py, 0.55), px, py, s * 0.012, 0);
    ctx.fillStyle = o.leaf || o.fill;
    for (let i = 0; i < 4; i++) blob(px + (i - 1.5) * s * 0.05, py - s * 0.004 + (rng.next() - 0.5) * s * 0.008, s * rng.range(0.045, 0.065), s * rng.range(0.014, 0.02), 0);
  }
  if (o.rim) {
    ctx.strokeStyle = o.rim; ctx.lineWidth = o.rimW || 1.5; ctx.globalAlpha = 0.55;
    for (let i = 0; i < 9; i++) { const u = lerp(-0.8, 0.9, i / 8) + (rng.next() - 0.5) * 0.1, w2 = s * rng.range(0.03, 0.07); const px = cx + u * crownW * 0.5, py = topAt(u) - s * 0.012; ctx.beginPath(); ctx.moveTo(px - w2, py + 1); ctx.quadraticCurveTo(px, py - s * 0.012, px + w2, py + 1); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
}

// Soft glow baked into a canvas (used for lamps and lit windows in pre-rendered art).
export function bakeGlow(ctx, x, y, r, color, alpha = 0.6) {
  const [cr, cg, cb] = hex(color);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${cr},${cg},${cb},${alpha})`); g.addColorStop(0.35, `rgba(${cr},${cg},${cb},${alpha * 0.35})`); g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
}

// Candelabra tree (Euphorbia ingens): a short stout trunk, arms that sweep out and then stand upright,
// each forking again, all ending near one domed crown line.
export function euphorbia(ctx, x, baseY, s, o) {
  const rng = new RNG(o.seed || 9);
  ctx.strokeStyle = o.fill; ctx.fillStyle = o.fill; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const trunkH = s * (0.26 + rng.next() * 0.06), tx = x + (rng.next() - 0.5) * s * 0.03, ty = baseY - trunkH;
  ctx.beginPath(); ctx.moveTo(x - s * 0.05, baseY); ctx.quadraticCurveTo(x - s * 0.034, baseY - trunkH * 0.5, tx - s * 0.04, ty); ctx.lineTo(tx + s * 0.04, ty); ctx.quadraticCurveTo(x + s * 0.034, baseY - trunkH * 0.5, x + s * 0.055, baseY); ctx.closePath(); ctx.fill();
  const crown = (u) => baseY - s * (0.95 - u * u * 0.3) + rng.range(-s * 0.02, s * 0.02);
  const arm = (x0, y0, x1, y1, w) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.bezierCurveTo(lerp(x0, x1, 0.75), y0 - s * 0.01, x1, lerp(y0, y1, 0.25), x1, y1); ctx.stroke(); };
  const n = 7 + rng.int(0, 2), tips = [];
  for (let i = 0; i < n; i++) {
    const u = lerp(-1, 1, i / (n - 1)) + (rng.next() - 0.5) * 0.1, ex = tx + u * s * 0.34, top = crown(u);
    arm(tx + u * s * 0.03, ty + Math.abs(u) * s * 0.02, ex, top, s * 0.034);
    tips.push([ex, top]);
    // each arm forks once or twice on its way up
    const forks = Math.abs(u) < 0.15 ? 2 : 1 + (rng.chance(0.5) ? 1 : 0);
    for (let k = 0; k < forks; k++) {
      const f = 0.3 + rng.next() * 0.35, sy = lerp(ty, top, f), sd = k === 0 ? Math.sign(u || 1) : -Math.sign(u || 1);
      const fx = ex + sd * s * (0.05 + rng.next() * 0.035), u2 = (fx - tx) / (s * 0.34), ft = crown(clamp(u2, -1.2, 1.2)) + s * 0.02;
      arm(ex, sy, fx, ft, s * 0.026);
      tips.push([fx, ft]);
    }
  }
  if (o.rim) { ctx.strokeStyle = o.rim; ctx.lineWidth = o.rimW || 1.4; ctx.globalAlpha = 0.5; for (const [px, py] of tips) { if (rng.chance(0.55)) { ctx.beginPath(); ctx.moveTo(px + s * 0.014, py + s * 0.004); ctx.lineTo(px + s * 0.014, py + s * 0.09); ctx.stroke(); } } ctx.globalAlpha = 1; }
}

// The conical tower of the old stone enclosures: a solid, tapering drum of coursed blocks with a chevron
// course near the top. o.blocks (a colour for the joints) lays the coursing in.
export function conicalTower(ctx, x, baseY, w, h, o) {
  const wt = w * 0.56;
  const outline = () => { ctx.beginPath(); ctx.moveTo(x - w / 2, baseY); ctx.bezierCurveTo(x - w * 0.47, baseY - h * 0.6, x - wt / 2, baseY - h * 0.9, x - wt * 0.42, baseY - h * 0.97); ctx.quadraticCurveTo(x, baseY - h * 1.04, x + wt * 0.42, baseY - h * 0.97); ctx.bezierCurveTo(x + wt / 2, baseY - h * 0.9, x + w * 0.47, baseY - h * 0.6, x + w / 2, baseY); ctx.closePath(); };
  ctx.fillStyle = o.fill; outline(); ctx.fill();
  if (o.blocks) {
    ctx.save(); outline(); ctx.clip();
    const ch = Math.max(5, w * 0.13), seed = o.seed || 3;
    for (let r = 0, yy = baseY - h * 1.04; yy < baseY; r++, yy += ch) {
      let bx = x - w / 2 - hash2(r, seed, 31) * w * 0.3;
      // courses bow down toward the flanks, as they do round a drum
      while (bx < x + w / 2) {
        const len = w * (0.16 + hash2(Math.round(bx * 3), r + seed, 32) * 0.22), v = hash2(Math.round(bx * 3), r + seed, 33);
        const u0 = (bx - x) / (w / 2), u1 = (bx + len - x) / (w / 2), d0 = u0 * u0 * ch * 0.7, d1 = u1 * u1 * ch * 0.7;
        ctx.fillStyle = v > 0.5 ? `rgba(200,220,255,${(v - 0.5) * 0.14})` : `rgba(4,6,14,${(0.5 - v) * 0.28})`;
        ctx.beginPath(); ctx.moveTo(bx, yy + d0); ctx.lineTo(bx + len, yy + d1); ctx.lineTo(bx + len, yy + ch + d1); ctx.lineTo(bx, yy + ch + d0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = o.blocks; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(bx, yy + ch + d0); ctx.lineTo(bx + len, yy + ch + d1); ctx.moveTo(bx + len, yy + d1 + 1); ctx.lineTo(bx + len, yy + ch + d1 - 1); ctx.stroke();
        bx += len;
      }
    }
    // the drum turns away from the light on its left side
    const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0); g.addColorStop(0, 'rgba(4,6,14,0.34)'); g.addColorStop(0.55, 'rgba(4,6,14,0)'); ctx.fillStyle = g; ctx.fillRect(x - w / 2, baseY - h * 1.05, w, h * 1.05);
    ctx.restore();
  }
  if (o.band) { ctx.strokeStyle = o.band; ctx.lineWidth = Math.max(1, w * 0.035); ctx.beginPath(); const yy = baseY - h * 0.84, half = w * 0.31, n = 6; for (let i = 0; i <= n; i++) ctx.lineTo(x - half + (i / n) * half * 2, yy + (i % 2 ? -w * 0.07 : w * 0.07)); ctx.stroke(); }
  if (o.rim) { ctx.strokeStyle = o.rim; ctx.lineWidth = o.rimW || 1.5; ctx.beginPath(); ctx.moveTo(x + w / 2, baseY); ctx.bezierCurveTo(x + w * 0.47, baseY - h * 0.6, x + wt / 2, baseY - h * 0.9, x + wt * 0.42, baseY - h * 0.97); ctx.stroke(); }
}

// A stack of weathered granite boulders with one balanced on top.
export function kopje(ctx, x, baseY, s, o) {
  const rng = new RNG(o.seed || 4);
  const rocks = [];
  let lw = s, cy = baseY;
  for (let i = 0; i < 3; i++) { const n = 3 - i; for (let k = 0; k < n; k++) { const rw = (lw / n) * rng.range(0.85, 1.2), rh = rw * rng.range(0.55, 0.8); rocks.push([x + (k - (n - 1) / 2) * (lw / n) * 0.9 + rng.range(-4, 4), cy - rh * 0.42, rw / 2, rh / 2, rng.range(-0.12, 0.12)]); } cy -= (lw / n) * 0.48; lw *= 0.62; }
  rocks.push([x + rng.range(-s * 0.08, s * 0.08), cy - s * 0.12, s * 0.13, s * 0.16, rng.range(-0.3, 0.3)]);
  for (const r of rocks) { ctx.fillStyle = o.fill; ctx.beginPath(); ctx.ellipse(r[0], r[1], r[2], r[3], r[4], 0, TAU); ctx.fill(); if (o.rim) { ctx.strokeStyle = o.rim; ctx.lineWidth = o.rimW || 1.6; ctx.beginPath(); ctx.ellipse(r[0], r[1], r[2], r[3], r[4], -Math.PI * 0.45, -Math.PI * 0.02); ctx.stroke(); } if (o.shade) { ctx.fillStyle = o.shade; ctx.beginPath(); ctx.ellipse(r[0] - r[2] * 0.15, r[1] + r[3] * 0.35, r[2] * 0.8, r[3] * 0.5, r[4], 0, Math.PI); ctx.fill(); } }
}

// Round house: a low clay drum under a deep cone of thatch.
export function rondavel(ctx, x, baseY, w, h, o) {
  const wallH = h * 0.4;
  ctx.fillStyle = o.fill; ctx.fillRect(x - w * 0.4, baseY - wallH, w * 0.8, wallH);
  coneRoof(ctx, x, baseY - wallH + 2, w, h - wallH, { ...o, fill: o.roof || o.fill, cap: o.fill });
  if (o.door) { ctx.fillStyle = o.door; ctx.beginPath(); ctx.moveTo(x - w * 0.08, baseY); ctx.lineTo(x - w * 0.08, baseY - wallH * 0.55); ctx.quadraticCurveTo(x, baseY - wallH * 0.85, x + w * 0.08, baseY - wallH * 0.55); ctx.lineTo(x + w * 0.08, baseY); ctx.closePath(); ctx.fill(); }
}

// A stone pillar topped with a seated bird of prey, in the manner of the soapstone birds that stood on the
// walls of the old enclosure. Drawn as one silhouette; o.rim catches its lit side.
export function birdStele(ctx, x, baseY, h, o) {
  const w = Math.max(5, h * 0.12), by = baseY - h * 0.7; // by: where the bird sits
  ctx.fillStyle = o.fill;
  ctx.beginPath(); ctx.moveTo(x - w * 0.62, baseY); ctx.lineTo(x - w * 0.5, by + 2); ctx.lineTo(x + w * 0.5, by + 2); ctx.lineTo(x + w * 0.62, baseY); ctx.closePath(); ctx.fill();
  ctx.fillRect(x - w * 0.8, by - 1, w * 1.6, 3.4); // plinth
  const s = h * 0.3 / 30; // bird drawn at a nominal 30 high
  ctx.beginPath();
  ctx.moveTo(x - 6 * s, by);                                        // tail feathers at the back of the plinth
  ctx.quadraticCurveTo(x - 9 * s, by - 12 * s, x - 5 * s, by - 20 * s); // back
  ctx.quadraticCurveTo(x - 3 * s, by - 27 * s, x + 2 * s, by - 28 * s); // nape and crown
  ctx.quadraticCurveTo(x + 6 * s, by - 28 * s, x + 7 * s, by - 24.5 * s); // brow
  ctx.lineTo(x + 11.5 * s, by - 22 * s);                             // hooked beak
  ctx.lineTo(x + 7 * s, by - 21 * s);
  ctx.quadraticCurveTo(x + 5 * s, by - 17 * s, x + 6.5 * s, by - 11 * s); // throat and breast
  ctx.quadraticCurveTo(x + 7 * s, by - 4 * s, x + 4 * s, by);
  ctx.closePath(); ctx.fill();
  if (o.rim) { ctx.strokeStyle = o.rim; ctx.lineWidth = o.rimW || 1.2; ctx.beginPath(); ctx.moveTo(x + w * 0.62, baseY); ctx.lineTo(x + w * 0.5, by + 2); ctx.moveTo(x + 6.5 * s, by - 11 * s); ctx.quadraticCurveTo(x + 5 * s, by - 17 * s, x + 7 * s, by - 21 * s); ctx.stroke(); }
}
