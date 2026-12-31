// Breakables, chests, the training post and loose pickups.
import { TILE, COLORS } from './config.js';
import { TAU, clamp, lerp, sign } from './util.js';
import { drawCowrie } from './hud.js';
import { glowSprite } from './fx.js';

export class Prop {
  constructor(type, x, y) {
    this.type = type; this.x = x; this.y = y; this.dead = false; this.lastSwing = -1; this.wob = 0; this.wobV = 0; this.open = false; this.t = Math.random() * 10;
    if (type === 'pot') { this.hw = 11; this.h = 26; this.variant = Math.floor(Math.random() * 3); }
    else if (type === 'chest') { this.hw = 19; this.h = 24; }
    else { this.hw = 9; this.h = 78; } // post
  }
  get hurtbox() { return { x0: this.x - this.hw, y0: this.y - this.h, x1: this.x + this.hw, y1: this.y }; }
  update(dt) { this.t += dt; this.wobV += (-this.wob * 260 - this.wobV * 9) * dt; this.wob += this.wobV * dt; }
  hit(g, hitDef, dir, px, py, mult) {
    if (this.type === 'pot') {
      this.dead = true;
      g.fx.shards(this.x, this.y - 12, 9, '#b8643c', 260); g.fx.shards(this.x, this.y - 12, 4, '#e0a070', 200); g.fx.dust(this.x, this.y - 6, 5);
      g.dropLoot(this.x, this.y - 14, 1 + Math.floor(Math.random() * 2), Math.random() < 0.04 ? 1 : 0);
      g.audio && g.audio.play('pot');
      return 'break';
    }
    if (this.type === 'chest') {
      if (this.open) return null;
      this.open = true; this.wobV = dir * 3;
      g.fx.flash(this.x, this.y - 16, 30, '#ffd166'); g.fx.burst(this.x, this.y - 16, '#ffd166', 14, 260);
      g.dropLoot(this.x, this.y - 20, 8 + Math.floor(Math.random() * 5), 1);
      g.onChest(this);
      return 'open';
    }
    this.wobV = dir * (hitDef.tag === 'light' ? 5 : 9);
    const dmg = Math.round(hitDef.dmg * mult);
    g.fx.text(px, py - 14, String(dmg), '#fff3d6', hitDef.tag === 'light' ? 15 : 20);
    return 'post';
  }
  draw(ctx) {
    ctx.save(); ctx.translate(this.x, this.y);
    ctx.lineJoin = 'round'; ctx.strokeStyle = '#1c0d12'; ctx.lineWidth = 2;
    if (this.type === 'pot') {
      const v = this.variant, w = v === 1 ? 9 : 11, hh = v === 2 ? 30 : 24;
      ctx.beginPath(); ctx.moveTo(-5, -hh); ctx.lineTo(5, -hh); ctx.quadraticCurveTo(4, -hh + 5, w, -hh * 0.55); ctx.quadraticCurveTo(w + 2, -4, 6, 0); ctx.lineTo(-6, 0); ctx.quadraticCurveTo(-w - 2, -4, -w, -hh * 0.55); ctx.quadraticCurveTo(-4, -hh + 5, -5, -hh); ctx.closePath();
      ctx.stroke(); ctx.fillStyle = '#b8643c'; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = 'rgba(255,220,170,0.35)'; ctx.fillRect(-w - 2, -hh, 6, hh);
      ctx.fillStyle = '#f0d9b0'; ctx.fillRect(-w - 2, -hh * 0.62, w * 2 + 4, 3);
      ctx.fillStyle = '#2a1830'; for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 5 - 2.5, -hh * 0.5); ctx.lineTo(i * 5, -hh * 0.5 + 4); ctx.lineTo(i * 5 + 2.5, -hh * 0.5); ctx.fill(); }
      ctx.fillStyle = 'rgba(30,8,30,0.3)'; ctx.fillRect(w - 4, -hh, 8, hh);
      ctx.restore();
    } else if (this.type === 'chest') {
      ctx.rotate(this.wob * 0.05);
      ctx.beginPath(); ctx.rect(-19, -16, 38, 16); ctx.stroke(); ctx.fillStyle = '#6b3d2a'; ctx.fill();
      ctx.fillStyle = '#d9a441'; ctx.fillRect(-19, -10, 38, 2.5); ctx.fillRect(-14, -16, 3, 16); ctx.fillRect(11, -16, 3, 16);
      ctx.save(); ctx.translate(-19, -16); ctx.rotate(this.open ? -1.15 : 0);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(19, -15, 38, 0); ctx.closePath(); ctx.stroke(); ctx.fillStyle = '#84492f'; ctx.fill();
      ctx.restore();
      if (!this.open) { const gl = glowSprite('#ffd166'); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.35 + Math.sin(this.t * 3) * 0.12; ctx.drawImage(gl, -30, -44, 60, 60); }
    } else {
      ctx.translate(0, 0); ctx.rotate(this.wob * 0.06);
      ctx.beginPath(); ctx.rect(-6, -70, 12, 70); ctx.stroke(); ctx.fillStyle = '#7a5038'; ctx.fill();
      // rope lashings and a padded head
      ctx.fillStyle = '#d8c39a'; for (const yy of [-58, -40, -22]) ctx.fillRect(-7.5, yy, 15, 6);
      ctx.beginPath(); ctx.rect(-10, -80, 20, 14); ctx.stroke(); ctx.fillStyle = '#c96a3a'; ctx.fill();
      ctx.fillStyle = 'rgba(30,8,30,0.28)'; ctx.fillRect(2, -80, 8, 80);
    }
    ctx.restore();
  }
}

export class Pickup {
  constructor(type, x, y, vx, vy) { this.type = type; this.x = x; this.y = y; this.vx = vx; this.vy = vy; this.t = 0; this.dead = false; this.rot = Math.random() * TAU; this.mag = false; }
  update(dt, g) {
    this.t += dt;
    const p = g.player, dx = p.x - this.x, dy = p.y - p.h * 0.5 - this.y, d = Math.hypot(dx, dy);
    if (this.t > 0.35 && d < 150 && !p.dead) this.mag = true;
    if (this.mag) {
      const sp = 300 + this.t * 500;
      this.vx = lerp(this.vx, (dx / d) * sp, 0.14); this.vy = lerp(this.vy, (dy / d) * sp, 0.14);
      this.x += this.vx * dt; this.y += this.vy * dt;
      if (d < 26) { this.dead = true; g.collect(this); }
      return;
    }
    this.vy += 1500 * dt;
    const lvl = g.level;
    let nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
    if (lvl.solidAt(nx, this.y)) { this.vx *= -0.5; nx = this.x; }
    const below = lvl.get(Math.floor(nx / TILE), Math.floor((ny + 5) / TILE));
    if (this.vy > 0 && (below === 1 || (below === 2 && Math.floor((this.y + 5) / TILE) !== Math.floor((ny + 5) / TILE)))) { ny = Math.floor((ny + 5) / TILE) * TILE - 5; this.vy *= -0.38; this.vx *= 0.7; if (Math.abs(this.vy) < 40) this.vy = 0; }
    this.x = nx; this.y = ny;
    this.rot += this.vx * dt * 0.05;
    if (this.t > 14) this.dead = true;
  }
  draw(ctx) {
    if (this.type === 'cowrie') { ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(this.rot); drawCowrie(ctx, 0, 0, 5.5); ctx.restore(); }
    else {
      const gl = glowSprite(this.type === 'seed' ? COLORS.seed : '#ff7a8a');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(gl, this.x - 16, this.y - 16, 32, 32); ctx.restore();
      ctx.fillStyle = this.type === 'seed' ? '#eafff2' : '#fff'; ctx.beginPath(); ctx.ellipse(this.x, this.y, 3.2, 4.6, this.rot, 0, TAU); ctx.fill();
    }
  }
}

export function drawDoor(ctx, x, y, t, active) {
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = '#1c0d12'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
  // a gate in the old manner: two finialled piers, a lintel band, and a veil of light in the arch
  const pier = (px) => { ctx.beginPath(); ctx.moveTo(px - 13, 0); ctx.lineTo(px - 11, -176); ctx.quadraticCurveTo(px - 8, -196, px, -214); ctx.quadraticCurveTo(px + 8, -196, px + 11, -176); ctx.lineTo(px + 13, 0); ctx.closePath(); ctx.stroke(); ctx.fillStyle = '#7a3f2e'; ctx.fill(); ctx.fillStyle = '#ffe9b0'; ctx.beginPath(); ctx.arc(px, -218, 3.4, 0, TAU); ctx.fill(); };
  ctx.beginPath(); ctx.moveTo(-50, 0); ctx.lineTo(-50, -150); ctx.lineTo(50, -150); ctx.lineTo(50, 0); ctx.closePath(); ctx.stroke(); ctx.fillStyle = '#8a4a34'; ctx.fill();
  ctx.fillStyle = '#ead9b5'; ctx.fillRect(-50, -150, 100, 12);
  ctx.fillStyle = '#2f4494'; for (let i = 0; i < 10; i++) { ctx.beginPath(); ctx.moveTo(-50 + i * 10, -138); ctx.lineTo(-45 + i * 10, -150); ctx.lineTo(-40 + i * 10, -138); ctx.fill(); }
  pier(-52); pier(52);
  ctx.beginPath(); ctx.moveTo(-32, 0); ctx.lineTo(-32, -92); ctx.quadraticCurveTo(-32, -132, 0, -134); ctx.quadraticCurveTo(32, -132, 32, -92); ctx.lineTo(32, 0); ctx.closePath();
  ctx.fillStyle = '#120a1a'; ctx.fill();
  ctx.save(); ctx.clip(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(0, -134, 0, 0);
  g.addColorStop(0, 'rgba(63,224,208,0.05)'); g.addColorStop(1, `rgba(63,224,208,${0.4 + Math.sin(t * 2) * 0.1 + (active ? 0.3 : 0)})`);
  ctx.fillStyle = g; ctx.fillRect(-32, -136, 64, 136);
  ctx.fillStyle = 'rgba(190,255,246,0.5)';
  for (let i = 0; i < 6; i++) { const yy = -((t * 40 + i * 23) % 134); ctx.fillRect(-26 + ((i * 37) % 52), yy, 1.6, 9); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(63,224,208,0.7)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-32, 0); ctx.lineTo(-32, -92); ctx.quadraticCurveTo(-32, -132, 0, -134); ctx.quadraticCurveTo(32, -132, 32, -92); ctx.lineTo(32, 0); ctx.stroke();
  ctx.restore();
}
