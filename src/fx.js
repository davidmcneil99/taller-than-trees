// Particles, weapon trails, impact flashes, floating numbers and screen shake.
import { TAU, clamp, lerp, makeCanvas, hex, noise1 } from './util.js';

const glowCache = new Map();
export function glowSprite(color, size = 64) {
  const key = color + size;
  let c = glowCache.get(key);
  if (c) return c;
  c = makeCanvas(size, size);
  const x = c.getContext('2d');
  const [r, g, b] = hex(color);
  const gr = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, `rgba(${r},${g},${b},1)`); gr.addColorStop(0.25, `rgba(${r},${g},${b},0.55)`); gr.addColorStop(0.6, `rgba(${r},${g},${b},0.16)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr; x.fillRect(0, 0, size, size);
  glowCache.set(key, c);
  return c;
}

const TRAIL_COL = { light: [255, 240, 205], heavy: [255, 196, 96], perfect: [140, 255, 244] };
const TRAIL_LIFE = 0.17;

export class FX {
  constructor() {
    this.parts = []; this.rings = []; this.flashes = []; this.texts = []; this.streaks = []; this.beams = []; this.trails = new Map();
    this.trauma = 0; this.shakeX = 0; this.shakeY = 0; this.time = 0; this.shakeT = 0; this.shakeScale = 1;
  }
  clear() { this.parts.length = 0; this.rings.length = 0; this.flashes.length = 0; this.texts.length = 0; this.streaks.length = 0; this.beams.length = 0; this.trails.clear(); this.trauma = 0; }

  // Shake does not pile up: a new jolt takes over from a weaker one and adds only a little to a stronger one,
  // so a long exchange of blows never builds into a constant rattle.
  shake(a) { a *= this.shakeScale; if (a > 0) this.trauma = Math.min(1, Math.max(this.trauma, a) + Math.min(this.trauma, a) * 0.25); }
  // Runs in real time, also while the world is frozen for a hit or slowed: the jolt is short, small (at most
  // five world units) and always settling. The noise is slow enough that successive frames move together: a
  // shove you can read through, not a buzz.
  tickShake(dt) {
    this.shakeT += dt;
    this.trauma = Math.max(0, this.trauma - dt * 2.8);
    const s = Math.pow(this.trauma, 1.5) * 5 * (this.shakeLens || 1);
    this.shakeX = noise1(this.shakeT * 22, 1) * s; this.shakeY = noise1(this.shakeT * 22, 2) * s * 0.8;
  }

  // Feed one sample of the weapon edge (outer = crown, inner = part way down the neck). Fast swings are
  // subdivided along an arc round the pivot so the crescent stays round instead of faceted.
  trail(x1, y1, x2, y2, kind, id, depth = 0, px = null, py = null) {
    let t = this.trails.get(id);
    if (!t) { t = { kind, pts: [] }; this.trails.set(id, t); }
    const last = t.pts[t.pts.length - 1];
    if (last && px !== null) {
      const a0 = Math.atan2(last.y1 - py, last.x1 - px), a1 = Math.atan2(y1 - py, x1 - px);
      let da = a1 - a0; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
      const n = Math.min(10, Math.floor(Math.abs(da) / 0.07));
      if (n > 0) {
        const r0 = Math.hypot(last.x1 - px, last.y1 - py), r1 = Math.hypot(x1 - px, y1 - py);
        const b0 = Math.atan2(last.y2 - py, last.x2 - px), b1 = Math.atan2(y2 - py, x2 - px);
        let db = b1 - b0; while (db > Math.PI) db -= TAU; while (db < -Math.PI) db += TAU;
        const q0 = Math.hypot(last.x2 - px, last.y2 - py), q1 = Math.hypot(x2 - px, y2 - py);
        for (let k = 1; k <= n; k++) {
          const f = k / (n + 1), ra = lerp(r0, r1, f), rb = lerp(q0, q1, f);
          t.pts.push({ x1: px + Math.cos(a0 + da * f) * ra, y1: py + Math.sin(a0 + da * f) * ra, x2: px + Math.cos(b0 + db * f) * rb, y2: py + Math.sin(b0 + db * f) * rb, age: last.age * (1 - f), d: depth });
        }
      }
    }
    t.pts.push({ x1, y1, x2, y2, age: 0, d: depth });
  }
  // A piercing streak for thrusts.
  thrust(x, y, dx, dy, color = '#fff3d6', len = 1) { this.streaks.push({ x, y, dx, dy, color, len, life: 0.11, max: 0.11 }); }
  spark(x, y, vx, vy, color = '#ffe9b0', life = 0.25, size = 2) { this.parts.push({ type: 0, x, y, vx, vy, life, max: life, size, color, grav: 500, drag: 2.5 }); }
  sparks(x, y, dirX, dirY, n, color, speed = 420) {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dirY, dirX) + (Math.random() - 0.5) * 1.9, s = speed * (0.35 + Math.random() * 0.9);
      this.spark(x, y, Math.cos(a) * s, Math.sin(a) * s, color, 0.16 + Math.random() * 0.22, 1.5 + Math.random() * 1.5);
    }
  }
  burst(x, y, color, n = 10, speed = 240) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = speed * (0.3 + Math.random()); this.spark(x, y, Math.cos(a) * s, Math.sin(a) * s, color, 0.2 + Math.random() * 0.25, 2); } }
  dust(x, y, n = 5, dirX = 0, color = '#cdb7a0', size = 10) {
    for (let i = 0; i < n; i++) this.parts.push({ type: 1, x: x + (Math.random() - 0.5) * 16, y: y - Math.random() * 4, vx: dirX * (30 + Math.random() * 70) + (Math.random() - 0.5) * 60, vy: -18 - Math.random() * 46, life: 0.35 + Math.random() * 0.35, max: 0.7, size: size * (0.6 + Math.random() * 0.8), color, grav: -20, drag: 2.2 });
  }
  shards(x, y, n, color, speed = 300) {
    for (let i = 0; i < n; i++) { const a = -Math.PI * Math.random(), s = speed * (0.4 + Math.random() * 0.8); this.parts.push({ type: 2, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80, life: 0.7 + Math.random() * 0.5, max: 1.2, size: 3 + Math.random() * 5, color, grav: 1500, drag: 0.6, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 20 }); }
  }
  // A large piece of wreckage: it tumbles, lands, bounces once or twice and lies there before it fades.
  chunk(x, y, vx, vy, shape, color, groundY, flip = 1) { const life = 2.4 + Math.random() * 0.7; this.parts.push({ type: 4, x, y, vx, vy, life, max: life, size: 1, color, grav: 1500, drag: 0.3, rot: (Math.random() - 0.5) * 0.8, vr: (Math.random() - 0.5) * 16, shape, gy: groundY, flip }); }
  mote(x, y, vx, vy, color, life, size) { this.parts.push({ type: 3, x, y, vx, vy, life, max: life, size, color, grav: 0, drag: 0.8 }); }
  ring(x, y, r0, r1, color = '#fff', life = 0.3, width = 4, squash = 1, rot = 0) { this.rings.push({ x, y, r0, r1, color, life, max: life, width, squash, rot }); }
  // a line of light from one point to another that thins away: the path a turned-back shot is about to take
  beam(x0, y0, x1, y1, color = '#9ffff0', life = 0.3, width = 3) { this.beams.push({ x0, y0, x1, y1, color, life, max: life, width }); }
  flash(x, y, size, color = '#fff', life = 0.12) { this.flashes.push({ x, y, size, color, life, max: life, rot: Math.random() * TAU }); }
  text(x, y, str, color = '#fff', size = 16, life = 0.55) {
    // nudge away from numbers that are still fresh so stacks stay readable
    for (const t of this.texts) if (t.max - t.life < 0.35 && Math.abs(t.x - x) < 26 && Math.abs(t.y - y) < 16) y -= 17;
    this.texts.push({ x: x + (Math.random() - 0.5) * 22, y, vy: -130, str, color, size, life, max: life });
  }
  // a mark that belongs to someone (alerted, stunned, juggled): it stays put over them instead of drifting off like a number
  tag(x, y, str, color = '#fff', size = 14, life = 0.8) {
    for (const t of this.texts) if (t.max - t.life < 0.35 && Math.abs(t.x - x) < 40 && Math.abs(t.y - y) < 14) y -= 16;
    this.texts.push({ x, y, vy: -40, str, color, size, life, max: life });
  }

  // Flashes burn out in real time even while the world is frozen for hit-stop, so the instant of contact
  // is a single bright frame and the weapon is visible on the target for the rest of the freeze.
  burnFlashes(dt) {
    for (let i = this.flashes.length - 1; i >= 0; i--) { this.flashes[i].life -= dt; if (this.flashes[i].life <= 0) this.flashes.splice(i, 1); }
    for (let i = this.rings.length - 1; i >= 0; i--) { this.rings[i].life -= dt * 0.7; if (this.rings[i].life <= 0) this.rings.splice(i, 1); } // shock rings keep opening too
    // the arc the weapon drew thins away during the freeze instead of hanging there like a pane of glass
    for (const [id, t] of this.trails) { for (const p of t.pts) p.age += dt; while (t.pts.length && t.pts[0].age > TRAIL_LIFE) t.pts.shift(); if (!t.pts.length) this.trails.delete(id); }
    for (let i = this.streaks.length - 1; i >= 0; i--) { this.streaks[i].life -= dt; if (this.streaks[i].life <= 0) this.streaks.splice(i, 1); }
    for (let i = this.beams.length - 1; i >= 0; i--) { this.beams[i].life -= dt; if (this.beams[i].life <= 0) this.beams.splice(i, 1); }
  }
  update(dt) {
    this.time += dt;
    const P = this.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life -= dt;
      if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr; p.vy = p.vy * dr + p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.type === 2) p.rot += p.vr * dt;
      else if (p.type === 4) {
        p.rot += p.vr * dt;
        if (p.y >= p.gy) { p.y = p.gy; if (p.vy > 150) { p.vy = -p.vy * 0.34; p.vx *= 0.62; p.vr *= 0.5; } else { p.vy = 0; const s = Math.exp(-9 * dt); p.vx *= s; p.vr *= s; } }
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) { this.rings[i].life -= dt; if (this.rings[i].life <= 0) this.rings.splice(i, 1); }
    for (let i = this.flashes.length - 1; i >= 0; i--) { this.flashes[i].life -= dt; if (this.flashes[i].life <= 0) this.flashes.splice(i, 1); }
    for (let i = this.streaks.length - 1; i >= 0; i--) { this.streaks[i].life -= dt; if (this.streaks[i].life <= 0) this.streaks.splice(i, 1); }
    // (the line to a turned-back shot's target fades here as well as during a freeze: left to the freeze alone it hung in the air)
    for (let i = this.beams.length - 1; i >= 0; i--) { this.beams[i].life -= dt; if (this.beams[i].life <= 0) this.beams.splice(i, 1); }
    for (let i = this.texts.length - 1; i >= 0; i--) { const t = this.texts[i]; t.life -= dt; t.y += t.vy * dt; t.vy *= Math.exp(-4 * dt); if (t.life <= 0) this.texts.splice(i, 1); }
    for (const [id, t] of this.trails) {
      for (const p of t.pts) p.age += dt;
      while (t.pts.length && t.pts[0].age > TRAIL_LIFE) t.pts.shift();
      if (!t.pts.length) this.trails.delete(id);
    }
  }

  // Dust and shards sit in the scene; glows are additive on top.
  drawSolid(ctx) {
    for (const p of this.parts) {
      const k = p.life / p.max;
      if (p.type === 1) {
        ctx.globalAlpha = 0.5 * k; ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - k * 0.8), 0, TAU); ctx.fill();
      } else if (p.type === 2) {
        ctx.globalAlpha = Math.min(1, k * 3);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.moveTo(-p.size, -p.size * 0.5); ctx.lineTo(p.size, 0); ctx.lineTo(-p.size * 0.4, p.size * 0.7); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else if (p.type === 4 && !this.solidChunks) { // (in the 3D build wreckage is modelled, not drawn here)
        ctx.globalAlpha = Math.min(1, p.life / 0.5);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(p.flip, 1);
        ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b0a12'; ctx.lineWidth = 2.4; ctx.fillStyle = p.color;
        ctx.beginPath();
        if (p.shape === 'beak') { ctx.moveTo(-44, -9); ctx.lineTo(46, 1); ctx.lineTo(-42, 10); }
        else if (p.shape === 'skull') ctx.arc(0, 0, 14, 0, TAU);
        else if (p.shape === 'plate') { ctx.moveTo(-30, -6); ctx.lineTo(30, -2); ctx.lineTo(26, 8); ctx.lineTo(-30, 6); }
        else if (p.shape === 'strut') ctx.rect(-26, -2.6, 52, 5.2);
        else if (p.shape === 'neck') ctx.rect(-24, -5.5, 48, 11);
        else { ctx.moveTo(-34, 8); ctx.quadraticCurveTo(-30, -26, 4, -24); ctx.quadraticCurveTo(30, -20, 34, 6); ctx.lineTo(12, 1); ctx.lineTo(-6, 10); } // half of the body shell, torn along the middle
        ctx.closePath(); ctx.stroke(); ctx.fill();
        if (p.shape === 'skull') { ctx.fillStyle = '#3a1820'; ctx.beginPath(); ctx.arc(3, -2, 3.4, 0, TAU); ctx.fill(); }
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  // Weapon trails are drawn before the hero so the head and neck always sit on top of their own arc.
  // The ribbon tapers to nothing at its tail: cream body, a thin bright edge where the crown passed.
  drawTrails(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [, t] of this.trails) {
      const c = TRAIL_COL[t.kind] || TRAIL_COL.light, pts = t.pts, e = t.kind === 'perfect' ? [150, 255, 244] : [88, 230, 212];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const ka0 = Math.max(0, 1 - a.age / TRAIL_LIFE), kb0 = Math.max(0, 1 - b.age / TRAIL_LIFE), ka = ka0 * Math.sqrt(ka0), kb = kb0 * Math.sqrt(kb0); // narrow fast: a crescent, not a band
        if (kb <= 0) continue;
        // inner edge closes toward the outer edge as the sample ages: a taper
        const ax2 = lerp(a.x1, a.x2, ka), ay2 = lerp(a.y1, a.y2, ka), bx2 = lerp(b.x1, b.x2, kb), by2 = lerp(b.y1, b.y2, kb);
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${0.34 * kb * kb0})`;
        ctx.beginPath(); ctx.moveTo(a.x1, a.y1); ctx.lineTo(b.x1, b.y1); ctx.lineTo(bx2, by2); ctx.lineTo(ax2, ay2); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = `rgba(${e[0]},${e[1]},${e[2]},${0.85 * kb * kb})`; ctx.lineWidth = 1 + 2.2 * kb; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(a.x1, a.y1); ctx.lineTo(b.x1, b.y1); ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawGlow(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      const k = p.life / p.max;
      if (p.type === 0) {
        ctx.globalAlpha = Math.min(1, k * 2.2); ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); ctx.stroke();
      } else if (p.type === 3) {
        const s = p.size * 4; ctx.globalAlpha = Math.sin(Math.min(1, k) * Math.PI) * 0.55;
        ctx.drawImage(glowSprite(p.color), p.x - s, p.y - s, s * 2, s * 2);
      }
    }
    ctx.globalAlpha = 1;
    for (const r of this.rings) {
      const k = r.life / r.max, rad = lerp(r.r1, r.r0, k * k);
      ctx.globalAlpha = k; ctx.strokeStyle = r.color; ctx.lineWidth = r.width * k + 0.5;
      ctx.beginPath(); ctx.ellipse(r.x, r.y, rad, rad * r.squash, r.rot || 0, 0, TAU); ctx.stroke();
    }
    for (const bm of this.beams) { // bright at the near end, a thread at the far one
      const k = bm.life / bm.max, dx = bm.x1 - bm.x0, dy = bm.y1 - bm.y0, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d, w = bm.width * k;
      const lg = ctx.createLinearGradient(bm.x0, bm.y0, bm.x1, bm.y1); lg.addColorStop(0, bm.color); lg.addColorStop(1, 'rgba(159,255,240,0.15)');
      ctx.globalAlpha = k; ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(bm.x0 + nx * w, bm.y0 + ny * w); ctx.lineTo(bm.x1 + nx * 0.5, bm.y1 + ny * 0.5); ctx.lineTo(bm.x1 - nx * 0.5, bm.y1 - ny * 0.5); ctx.lineTo(bm.x0 - nx * w, bm.y0 - ny * w); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const s of this.streaks) {
      const k = s.life / s.max, a = Math.atan2(s.dy, s.dx);
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(a);
      ctx.globalAlpha = k * 0.9;
      const fwd = (20 + (1 - k) * 26) * s.len, w = 3.2 * k * Math.min(1, s.len) + 0.6; // a short burst ahead of the point, not a horn
      ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.moveTo(fwd, 0); ctx.lineTo(10, -w); ctx.lineTo(4, 0); ctx.lineTo(10, w); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.globalAlpha = k;
      ctx.beginPath(); ctx.moveTo(fwd * 0.8, 0); ctx.lineTo(12, -w * 0.35); ctx.lineTo(12, w * 0.35); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    for (const f of this.flashes) {
      const k = f.life / f.max, s = f.size * (1.25 - k * 0.45);
      ctx.globalAlpha = k;
      ctx.globalAlpha = k * 0.55; ctx.drawImage(glowSprite(f.color), f.x - s * 1.2, f.y - s * 1.2, s * 2.4, s * 2.4); ctx.globalAlpha = k * k;
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, rr = i % 2 ? s * 0.1 : s * (i % 4 === 0 ? 1.1 : 0.6); ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // `ks` enlarges world-space text where the world is drawn small (a phone), so numbers stay readable.
  drawText(ctx, font, ks = 1) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const k = clamp(t.life / t.max, 0, 1);
      const pop = 1 + Math.max(0, k - 0.8) * 2.2;
      ctx.globalAlpha = Math.min(1, k * 2.5);
      ctx.font = `700 ${Math.round(t.size * pop * ks)}px ${font}`;
      ctx.lineWidth = 4 * ks; ctx.strokeStyle = 'rgba(14,8,20,0.85)'; ctx.strokeText(t.str, t.x, t.y);
      ctx.fillStyle = t.color; ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }
}
