// The Harvest: poaching machines. Every attack is telegraphed with a wind-up and a red flare.
import { TILE } from './config.js';
import { moveBody } from './level.js';
import { clamp, approach, lerp, TAU, damp, frac, sign, DEG, mix, css, smooth } from './util.js';
import { glowSprite } from './fx.js';

const METAL = { body: '#4b4963', bodyHi: '#726f8e', bodyLo: '#2a2838', rust: '#b3602f', line: '#0b0a12', eye: '#ff3b4e', eyeHot: '#ffd0c8', bone: '#e2d9c6' };
const KEY = { clay: '#ffb574', stone: '#a9d4ff', boss: '#ff9a52' };
const RIM = { clay: 'rgba(255,200,146,0.8)', stone: 'rgba(184,220,255,0.85)', boss: 'rgba(255,172,110,0.75)' };
// A struck machine flashes toward white but keeps its own colours and lines, so it never turns into a cut-out.
const _lit = new Map();
function lit(c, k = 0.74) { const key = c + k; let v = _lit.get(key); if (!v) { v = css(mix(c, '#ffffff', k)); _lit.set(key, v); } return v; }

function boxOverlap(a, b) { return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0; }

export class Enemy {
  constructor(g, x, y, cfg) {
    Object.assign(this, {
      g, x, y, vx: 0, vy: 0, facing: -1, grounded: false, stepUp: false, drop: 0, state: 'idle', t: 0,
      flash: 0, lastSwing: -1, dead: false, homeX: x, tele: 0, cool: 0, stunT: 0.3, atkHit: false, age: Math.random() * 10,
      hw: 20, h: 40, hp: 30, kbMul: 1, launchable: true, flying: false, poise: false, dmg: 10, cowries: 3, elite: false,
    }, cfg);
    this.maxHp = this.hp;
    this.patrol = Math.random() < 0.5 ? -1 : 1;
  }
  get hurtbox() { return { x0: this.x - this.hw, y0: this.y - this.h, x1: this.x + this.hw, y1: this.y }; }
  get cx() { return this.x; }
  get cy() { return this.y - this.h * 0.5; }
  set(s) { this.state = s; this.t = 0; }
  sees(p, range, vr = 150) {
    if (p.dead) return false;
    const dx = p.x - this.x, dy = (p.y - p.h * 0.5) - this.cy;
    if (Math.abs(dx) > range || Math.abs(dy) > vr) return false;
    const lvl = this.g.level;
    for (let i = 1; i < 6; i++) if (lvl.solidAt(this.x + (dx * i) / 6, this.cy + (dy * i) / 6)) return false;
    return true;
  }
  edgeAhead(dir) { return this.g.level.groundBelow(this.x + dir * (this.hw + 8), this.y - 6, 30) < 30; }
  wallAhead(dir) { return !this.g.level.boxFree(this.x + dir * 8, this.y - 34, this.hw, this.h - 36); }

  takeHit(hit, dir, mult) {
    if (this.dead) return null;
    const res = { dmg: 0, blocked: false, killed: false };
    if (this.blocks && this.blocks(hit, dir)) { res.blocked = true; this.vx = dir * 60; return res; }
    const dmg = Math.max(1, Math.round(hit.dmg * mult));
    this.hp -= dmg; res.dmg = dmg; this.flash = 1;
    this.react(hit, dir);
    if (this.hp <= 0) { this.dead = true; res.killed = true; this.deathDir = dir; }
    return res;
  }
  react(hit, dir) {
    const kx = hit.kx * dir * this.kbMul;
    if (this.poise && hit.tag === 'light') { this.vx += kx * 0.25; return; }
    this.tele = 0;
    const aloft = this.launchable && this.state === 'launched' && !this.grounded;
    if ((hit.tag === 'launch' || hit.tag === 'trip') && this.launchable) {
      this.juggle = aloft ? (this.juggle || 0) + 1 : 0;
      this.vx = kx; this.vy = hit.tag === 'trip' ? -210 : hit.ky * Math.max(0.55, 1 - 0.12 * this.juggle); this.grounded = false; this.set('launched');
    } else if (aloft) {
      // Struck while it is in the air, it is knocked up again and stays launched: a juggle. Each blow lifts it a
      // little less than the last, so nothing can be kept up for ever.
      const n = this.juggle = (this.juggle || 0) + 1, pop = Math.max(0.42, 1 - 0.12 * n);
      this.vx = kx * 0.55; this.vy = Math.min(this.vy, -(hit.tag === 'light' ? 340 : 450) * pop); this.grounded = false; this.set('launched');
      this.g.onJuggle(this, n);
    } else {
      this.vx = kx;
      if (hit.ky < 0) { this.vy = hit.ky * 0.55; this.grounded = false; } else if (hit.slam && this.launchable) { this.vy = -260; this.grounded = false; }
      this.stunT = hit.tag === 'light' ? 0.24 : 0.46;
      this.set('stagger');
    }
  }
  // How it shows that it cannot act, for the marks drawn over it: null when it can. `broken` is a guard knocked
  // away; otherwise it is stunned. `left` and `max` are seconds.
  daze() {
    if (this.dead) return null;
    if (this.kind === 'warden' && !this.guard) return { broken: true, left: Math.max(0, this.guardT), max: 2.2 };
    if (this.state === 'stunned') return { left: Math.max(0, 1.5 - this.t), max: 1.5 };
    if (this.state === 'stagger' && this.stunT >= 0.45) return { left: Math.max(0, this.stunT - this.t), max: this.stunT };
    if (this.state === 'down') return { left: Math.max(0, 0.6 - this.t), max: 0.6 };
    return null;
  }
  physics(dt) {
    this.vy = Math.min(1050, this.vy + (this.state === 'launched' ? 1380 : 1900) * dt); // what has been launched hangs a little, long enough to be met in the air
    moveBody(this.g.level, this, dt);
  }
  common(dt) {
    this.t += dt; this.age += dt;
    this.flash = Math.max(0, this.flash - dt * 17);
    this.cool = Math.max(0, this.cool - dt);
  }
  tryHitPlayer(box, dmg, opts) {
    const p = this.g.player;
    if (this.atkHit || p.dead) return;
    if (boxOverlap(box, p.hurtbox)) { this.atkHit = true; p.takeHit(dmg, sign(p.x - this.x) || this.facing, { ...opts, src: this }); }
  }
  drawTele(ctx, x, y, r) {
    if (this.tele <= 0) return;
    const k = this.tele;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * (0.6 + k));
    g.addColorStop(0, `rgba(255,120,110,${0.75 * k})`); g.addColorStop(0.4, `rgba(255,40,70,${0.35 * k})`); g.addColorStop(1, 'rgba(255,40,70,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * (0.6 + k), 0, TAU); ctx.fill();
    ctx.restore();
  }
  // A soft backlight in the district's key colour lifts the machine off dark walls.
  drawHalo(ctx, r = 1) {
    const col = KEY[this.g.level.biome] || KEY.clay, R = Math.max(this.hw, this.h * 0.5) * 1.9 * r;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.2;
    ctx.drawImage(glowSprite(col, 128), this.x - R, this.cy - R * 0.8, R * 2, R * 1.6);
    ctx.restore();
    // a contact shadow puts its weight on the ground (fainter and smaller under anything airborne)
    const d = this.grounded && !this.flying ? 0 : this.g.level.groundBelow(this.x, this.y - 2, 300);
    if (d < 300) {
      const k = 1 - d / 300, rx = this.hw * (1.25 + 0.5 * k);
      const sp = this.g.level.supportSpan(this.x, this.y + d, rx + 6);
      ctx.save(); ctx.beginPath(); ctx.rect(this.x - sp[0] - 5, this.y + d - 20, sp[0] + sp[1] + 10, 40); ctx.clip();
      ctx.fillStyle = `rgba(10,4,16,${0.1 + 0.26 * k})`;
      ctx.beginPath(); ctx.ellipse(this.x, this.y + d + 1.5, rx, Math.max(2.5, rx * 0.17), 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
  // A thin line of key light (low sun or moon) along an upper edge, so a dark machine reads against a dark
  // wall. Call it with the edge already traced as the current path; it leaves the stroke settings as it found them.
  rim(ctx, w = 1.5) { const s0 = ctx.strokeStyle, w0 = ctx.lineWidth; ctx.strokeStyle = RIM[this.g.level.biome] || RIM.clay; ctx.lineWidth = w; ctx.stroke(); ctx.strokeStyle = s0; ctx.lineWidth = w0; }
  drawHpBar(ctx) {
    if (this.hp >= this.maxHp || this.dead) return;
    const w = Math.max(30, this.hw * 1.8), x = this.x - w / 2, y = this.y - this.h - 14;
    ctx.fillStyle = 'rgba(8,6,14,0.75)'; ctx.fillRect(x - 1, y - 1, w + 2, 5);
    ctx.fillStyle = '#ff3b4e'; ctx.fillRect(x, y, w * clamp(this.hp / this.maxHp, 0, 1), 3);
  }
}

// ------------------------------------------------------------------ Scrap Hyena: fast lunging pack hunter
export class Hyena extends Enemy {
  constructor(g, x, y) { super(g, x, y, { hw: 29, h: 50, hp: 34, dmg: 12, cowries: 3, kind: 'hyena', stepUp: true }); this.phase = Math.random(); }
  update(dt) {
    this.common(dt);
    const p = this.g.player, dx = p.x - this.x, adx = Math.abs(dx), dy = p.y - this.y;
    switch (this.state) {
      case 'idle': {
        if (!this.edgeAhead(this.patrol) || this.wallAhead(this.patrol) || Math.abs(this.x + this.patrol * 20 - this.homeX) > 150) this.patrol *= -1;
        this.facing = this.patrol;
        this.vx = approach(this.vx, this.patrol * 48, 500 * dt);
        if (this.sees(p, 420)) { this.set('alert'); this.g.onAlert(this); }
        break;
      }
      case 'alert': this.vx = approach(this.vx, 0, 900 * dt); this.facing = sign(dx) || this.facing; if (this.t > 0.34) this.set('chase'); break;
      case 'chase': {
        this.facing = sign(dx) || this.facing;
        const want = adx > 120 ? this.facing * 215 : adx < 70 ? -this.facing * 90 : 0;
        const ok = want === 0 || (this.edgeAhead(sign(want)) && !this.wallAhead(sign(want)));
        this.vx = approach(this.vx, ok ? want : 0, 1500 * dt);
        if (adx < 165 && Math.abs(dy) < 90 && this.cool <= 0 && this.grounded) this.set('windup');
        if (adx > 700 || Math.abs(dy) > 320) this.set('idle');
        break;
      }
      case 'windup':
        this.vx = approach(this.vx, -this.facing * 50, 900 * dt); this.tele = clamp(this.t / 0.42, 0, 1);
        if (this.t > 0.44) { this.set('lunge'); this.vx = this.facing * 560; this.vy = -190; this.grounded = false; this.atkHit = false; this.tele = 0; this.g.onEnemyAttack(this); }
        break;
      case 'lunge': {
        if (this.t > 0.2) this.vx = approach(this.vx, 0, 1800 * dt);
        const b = this.hurtbox; b.x0 += this.facing > 0 ? 6 : -14; b.x1 += this.facing > 0 ? 14 : -6; b.y0 += 4;
        if (this.t < 0.3) this.tryHitPlayer(b, this.dmg);
        if (this.t > 0.36 && this.grounded) { this.set('recover'); }
        break;
      }
      case 'recover': this.vx = approach(this.vx, 0, 1600 * dt); if (this.t > 0.55) { this.cool = 0.35; this.set('chase'); } break;
      case 'stagger': this.vx = approach(this.vx, 0, 900 * dt); if (this.t > this.stunT) this.set('chase'); break;
      case 'launched': if (this.grounded && this.t > 0.12) { this.set('down'); this.g.onThud(this); } break;
      case 'down': this.vx = approach(this.vx, 0, 1400 * dt); if (this.t > 0.55) this.set('chase'); break;
    }
    this.physics(dt);
    if (this.grounded) this.phase = frac(this.phase + Math.abs(this.vx) * dt / 70);
  }
  draw(ctx) {
    this.drawHalo(ctx);
    const f = this.facing, st = this.state;
    ctx.save();
    ctx.translate(this.x, this.y);
    let rot = 0, sy = 1, oy = 0;
    if (st === 'windup') { oy = 5 * this.tele; rot = -0.12 * this.tele; }
    if (st === 'lunge') rot = 0.1;
    if (st === 'launched') rot = this.t * 9 * -f;
    if (st === 'down') { rot = Math.PI * 0.5 * -f * 0.85; oy = -8; }
    if (st === 'stagger') rot = -0.25 * (1 - this.t / this.stunT);
    ctx.scale(f * 1.25, 1.25);
    ctx.translate(0, -22 + oy); ctx.rotate(rot * (st === 'launched' || st === 'down' ? f : 1));
    const fl = this.flash;
    const body = fl > 0.4 ? lit(METAL.body) : METAL.body, hi = fl > 0.4 ? lit(METAL.bodyHi) : METAL.bodyHi, rust = fl > 0.4 ? lit(METAL.rust) : METAL.rust;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = METAL.line; ctx.lineWidth = 2.2;
    // legs
    const ph = this.phase * TAU, moving = Math.abs(this.vx) > 20 && this.grounded;
    const leg = (hx, off, far) => {
      const sw = moving ? Math.sin(ph + off) * 9 : 0, lf = moving ? Math.max(0, Math.cos(ph + off)) * 6 : 0;
      const air = st === 'lunge' || st === 'launched';
      const fx = hx + (air ? (hx > 0 ? 12 : -10) : sw), fy = 22 - oy - (air ? 6 : lf);
      const kx = hx + (hx > 0 ? 3 : -4) + sw * 0.3, ky = 10;
      ctx.beginPath(); ctx.moveTo(hx, 2); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy);
      ctx.strokeStyle = METAL.line; ctx.lineWidth = 7; ctx.stroke();
      ctx.strokeStyle = far ? METAL.bodyLo : body; ctx.lineWidth = 3.6; ctx.stroke();
      ctx.fillStyle = METAL.bone; ctx.beginPath(); ctx.moveTo(fx - 3, fy); ctx.lineTo(fx + 5, fy); ctx.lineTo(fx + 1, fy - 5); ctx.closePath(); ctx.fill();
    };
    leg(-15, 0.4, true); leg(14, 3.4, true);
    // body: high shoulders sloping to a low rump
    ctx.beginPath();
    ctx.moveTo(-24, -2); ctx.quadraticCurveTo(-22, -10, -8, -13); ctx.quadraticCurveTo(6, -20, 18, -18);
    ctx.quadraticCurveTo(27, -14, 26, -3); ctx.quadraticCurveTo(22, 7, 6, 7); ctx.quadraticCurveTo(-12, 8, -22, 4); ctx.closePath();
    ctx.lineWidth = 2.8; ctx.strokeStyle = METAL.line; ctx.stroke(); ctx.fillStyle = body; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = hi; ctx.fillRect(-26, -22, 56, 8);
    ctx.fillStyle = rust; ctx.beginPath(); ctx.moveTo(-10, -14); ctx.lineTo(4, -20); ctx.lineTo(8, -8); ctx.lineTo(-6, -4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = METAL.line; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(10, -20); ctx.lineTo(13, 8); ctx.moveTo(-14, -12); ctx.lineTo(-12, 8); ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(-21.5, -7); ctx.quadraticCurveTo(-19.5, -9.2, -8, -11.2); ctx.quadraticCurveTo(6, -18.2, 17.5, -16.2); ctx.quadraticCurveTo(23.5, -13.6, 24.2, -6.5); this.rim(ctx);
    // spine fins
    ctx.fillStyle = METAL.bodyLo; ctx.strokeStyle = METAL.line; ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) { const x = -12 + i * 8, y = -13 - i * 1.9; ctx.beginPath(); ctx.moveTo(x - 3, y + 1); ctx.lineTo(x - 1, y - 6); ctx.lineTo(x + 4, y); ctx.closePath(); ctx.stroke(); ctx.fill(); }
    leg(-17, 3.6, false); leg(16, 0.2, false);
    // head with a trap jaw
    const jaw = st === 'windup' ? 0.5 * this.tele : st === 'lunge' ? 0.7 : 0.08 + Math.sin(this.age * 3) * 0.04;
    ctx.save(); ctx.translate(24, -12);
    ctx.rotate(st === 'windup' ? -0.2 * this.tele : 0);
    ctx.save(); ctx.rotate(jaw);
    ctx.beginPath(); ctx.moveTo(-2, 3); ctx.lineTo(17, 5); ctx.lineTo(15, 9); ctx.lineTo(0, 9); ctx.closePath(); ctx.strokeStyle = METAL.line; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = METAL.bodyLo; ctx.fill();
    ctx.fillStyle = METAL.bone; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(4 + i * 3.4, 5); ctx.lineTo(5.6 + i * 3.4, 1.5); ctx.lineTo(7 + i * 3.4, 5); ctx.fill(); }
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(-6, -8); ctx.quadraticCurveTo(4, -12, 12, -7); ctx.lineTo(20, -1); ctx.lineTo(18, 4); ctx.lineTo(-2, 5); ctx.quadraticCurveTo(-8, 0, -6, -8); ctx.closePath();
    ctx.strokeStyle = METAL.line; ctx.lineWidth = 2.2; ctx.stroke(); ctx.fillStyle = body; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-4.4, -6.6); ctx.quadraticCurveTo(4, -10.2, 11.4, -5.4); ctx.lineTo(18.2, -0.2); this.rim(ctx, 1.3);
    ctx.fillStyle = METAL.bone; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(5 + i * 3.4, 4); ctx.lineTo(6.6 + i * 3.4, 7.5); ctx.lineTo(8 + i * 3.4, 4); ctx.fill(); }
    // ears
    ctx.fillStyle = METAL.bodyLo; ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(-7, -17); ctx.lineTo(2, -10); ctx.closePath(); ctx.stroke(); ctx.fill();
    // eye
    const eg = this.tele > 0 ? METAL.eyeHot : METAL.eye;
    ctx.fillStyle = eg; ctx.beginPath(); ctx.moveTo(4, -5); ctx.lineTo(12, -3.4); ctx.lineTo(5, -1.4); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
    this.drawTele(ctx, this.x + f * 38, this.y - 44, 30);
    this.drawHpBar(ctx);
  }
}

// ------------------------------------------------------------------ Tsetse drone: hovers, paints a line, fires a dart
export class Drone extends Enemy {
  constructor(g, x, y) { super(g, x, y - 150, { hw: 16, h: 26, hp: 20, dmg: 9, cowries: 3, kind: 'drone', flying: true, launchable: true }); this.homeY = y - 150; this.aim = { x: 0, y: 0 }; this.side = Math.random() < 0.5 ? -1 : 1; this.wob = Math.random() * 9; }
  fly(dt, tx, ty, speed) {
    const dx = tx - this.x, dy = ty - this.cy, d = Math.hypot(dx, dy) || 1;
    const want = Math.min(speed, d * 3);
    this.vx = damp(this.vx, (dx / d) * want, 4, dt); this.vy = damp(this.vy, (dy / d) * want, 4, dt);
  }
  update(dt) {
    this.common(dt);
    const p = this.g.player, lvl = this.g.level, dx = p.x - this.x;
    const bob = Math.sin(this.age * 2.6 + this.wob) * 14;
    switch (this.state) {
      case 'idle': this.fly(dt, this.homeX + Math.sin(this.age * 0.7 + this.wob) * 60, this.homeY + bob, 60); this.facing = this.vx >= 0 ? 1 : -1; if (this.sees(p, 480, 320)) { this.set('track'); this.g.onAlert(this); } break;
      case 'track': {
        this.facing = sign(dx) || this.facing;
        if (Math.abs(dx) < 90) this.side = -sign(dx) || this.side;
        const tx = p.x + this.side * 230, ty = p.y - 185 + bob;
        this.fly(dt, tx, ty, 190);
        if (this.cool <= 0 && this.t > 0.7 && Math.abs(dx) < 420) this.set('aim');
        if (Math.abs(dx) > 800) this.set('idle');
        break;
      }
      case 'aim': {
        this.facing = sign(dx) || this.facing;
        this.vx = damp(this.vx, 0, 6, dt); this.vy = damp(this.vy, 0, 6, dt);
        this.tele = clamp(this.t / 0.7, 0, 1);
        if (this.t < 0.52) { this.aim.x = p.x; this.aim.y = p.y - p.h * 0.55; }
        if (this.t > 0.72) {
          const ax = this.aim.x - this.x, ay = this.aim.y - this.cy, d = Math.hypot(ax, ay) || 1;
          this.g.spawnProjectile(this.x + (ax / d) * 16, this.cy + (ay / d) * 16, (ax / d) * 430, (ay / d) * 430, this.dmg, { src: this });
          this.vx -= (ax / d) * 120; this.vy -= (ay / d) * 120;
          this.cool = 1.7; this.tele = 0; this.set('track'); this.g.onEnemyAttack(this);
        }
        break;
      }
      case 'stagger': case 'launched': case 'down':
        this.vx = damp(this.vx, 0, 2.5, dt); this.vy = damp(this.vy, 0, 2.5, dt);
        if (this.t > 0.5) this.set('track');
        break;
    }
    // move with simple axis separated collision
    const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
    if (lvl.boxFree(nx, this.y, this.hw, this.h)) this.x = nx; else this.vx *= -0.4;
    if (lvl.boxFree(this.x, ny, this.hw, this.h)) this.y = ny; else this.vy *= -0.4;
  }
  draw(ctx) {
    this.drawHalo(ctx);
    const f = this.facing;
    ctx.save(); ctx.translate(this.x, this.cy);
    const tilt = clamp(this.vx / 400, -0.5, 0.5) + (this.state === 'stagger' ? Math.sin(this.t * 40) * 0.3 : 0);
    ctx.rotate(tilt); ctx.scale(f, 1);
    const fl = this.flash > 0.4;
    ctx.lineJoin = 'round'; ctx.strokeStyle = METAL.line; ctx.lineWidth = 2;
    // wings: a blurred fan
    const wa = Math.sin(this.age * 90) * 0.5;
    ctx.save(); ctx.globalAlpha = 0.5;
    for (const s of [-1, 1]) { ctx.save(); ctx.translate(-3, -8); ctx.rotate(s * (0.5 + wa * 0.4) - 0.3); ctx.beginPath(); ctx.ellipse(-12, -4, 17, 5, 0.2, 0, TAU); ctx.fillStyle = 'rgba(190,220,255,0.55)'; ctx.fill(); ctx.restore(); }
    ctx.restore();
    // abdomen
    ctx.beginPath(); ctx.moveTo(-4, -7); ctx.quadraticCurveTo(-24, -6, -22, 3); ctx.quadraticCurveTo(-14, 9, -3, 6); ctx.closePath(); ctx.stroke(); ctx.fillStyle = fl ? lit(METAL.rust) : METAL.rust; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-5.5, -5.4); ctx.quadraticCurveTo(-19, -5.2, -20.4, -0.5); this.rim(ctx, 1.2);
    ctx.strokeStyle = METAL.line; ctx.lineWidth = 1.2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-8 - i * 5, -6.5); ctx.lineTo(-8 - i * 5, 6.5 - i); ctx.stroke(); }
    // thorax and head
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(1, -1, 9, 8, 0, 0, TAU); ctx.stroke(); ctx.fillStyle = fl ? lit(METAL.body) : METAL.body; ctx.fill();
    ctx.beginPath(); ctx.ellipse(10, 1, 6.5, 6, 0, 0, TAU); ctx.stroke(); ctx.fillStyle = fl ? lit(METAL.bodyHi) : METAL.bodyHi; ctx.fill();
    ctx.beginPath(); ctx.ellipse(1, -1, 7.4, 6.4, 0, Math.PI * 1.08, Math.PI * 1.66); this.rim(ctx, 1.2);
    ctx.beginPath(); ctx.ellipse(10, 1, 5, 4.5, 0, Math.PI * 1.2, Math.PI * 1.94); this.rim(ctx, 1.1);
    ctx.beginPath(); ctx.arc(12, 0, 3.2, 0, TAU); ctx.fillStyle = this.tele > 0 ? METAL.eyeHot : METAL.eye; ctx.fill();
    // stinger gun
    ctx.beginPath(); ctx.moveTo(13, 5); ctx.lineTo(24, 9); ctx.strokeStyle = METAL.line; ctx.lineWidth = 4.5; ctx.stroke(); ctx.strokeStyle = METAL.bodyHi; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    this.drawOver(ctx);
    this.drawTele(ctx, this.x + f * 12, this.cy, 20);
    this.drawHpBar(ctx);
  }
  drawOver(ctx) {
    if (this.state !== 'aim') return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const arena = this.g.level.biome === 'boss'; // red on a red dusk is lost: there the line is drawn pale
    ctx.strokeStyle = arena ? `rgba(255,232,170,${0.4 + 0.5 * this.tele})` : `rgba(255,60,80,${0.25 + 0.5 * this.tele})`; ctx.lineWidth = 1 + this.tele * 1.5; ctx.setLineDash([10, 7]);
    ctx.beginPath(); ctx.moveTo(this.x, this.cy); ctx.lineTo(this.aim.x, this.aim.y); ctx.stroke();
    ctx.restore();
  }
}

// ------------------------------------------------------------------ Warden: riot shield turns quick thrusts; break it with a heavy blow
// Shrike: a raptor of the upper air. It circles high over its ground, comes round above the hero, hangs for a
// breath with its eye lit, then stoops along a straight line and climbs away. The stoop is the moment to guard,
// to step aside, or to meet it with the neck.
export class Shrike extends Enemy {
  constructor(g, x, y) { super(g, x, y - 230, { hw: 28, h: 32, hp: 28, dmg: 11, cowries: 5, kind: 'shrike', flying: true, launchable: true }); this.homeY = y - 230; this.wob = Math.random() * 9; this.side = Math.random() < 0.5 ? -1 : 1; this.aim = { x: 0, y: 0 }; this.dvx = 0; this.dvy = 0; this.cool = 0.6 + Math.random(); }
  fly(dt, tx, ty, speed, grip = 3.2) {
    const dx = tx - this.x, dy = ty - this.cy, d = Math.hypot(dx, dy) || 1, want = Math.min(speed, d * 3);
    this.vx = damp(this.vx, (dx / d) * want, grip, dt); this.vy = damp(this.vy, (dy / d) * want, grip, dt);
  }
  update(dt) {
    this.common(dt);
    const p = this.g.player, lvl = this.g.level, dx = p.x - this.x;
    switch (this.state) {
      case 'idle':
        this.fly(dt, this.homeX + Math.cos(this.age * 0.8 + this.wob) * 110, this.homeY + Math.sin(this.age * 1.6 + this.wob) * 26, 130);
        this.facing = this.vx >= 0 ? 1 : -1;
        if (this.sees(p, 540, 460)) { this.set('hunt'); this.g.onAlert(this); }
        break;
      case 'hunt': {
        this.facing = sign(dx) || this.facing;
        if (Math.abs(dx) < 70) this.side = -sign(dx) || this.side;
        this.fly(dt, p.x + this.side * 190, p.y - 250 + Math.sin(this.age * 2.2 + this.wob) * 18, 250);
        if (this.cool <= 0 && this.t > 0.8 && Math.abs(dx) < 330 && this.cy < p.y - 120) this.set('wind');
        if (Math.abs(dx) > 900) this.set('idle');
        break;
      }
      case 'wind': // it hangs, the eye lights, and the line of the stoop is fixed a moment before it goes
        this.facing = sign(dx) || this.facing;
        this.vx = damp(this.vx, -this.facing * 40, 5, dt); this.vy = damp(this.vy, -50, 5, dt);
        this.tele = clamp(this.t / 0.62, 0, 1);
        if (this.t < 0.44) { this.aim.x = p.x + clamp(p.vx * 0.12, -40, 40); this.aim.y = p.y - p.h * 0.6; }
        if (this.t > 0.68) {
          const ax = this.aim.x - this.x, ay = this.aim.y - this.cy, d = Math.hypot(ax, ay) || 1;
          this.dvx = (ax / d) * 640; this.dvy = (ay / d) * 640; this.atkHit = false; this.tele = 0; this.set('stoop'); this.g.onEnemyAttack(this);
        }
        break;
      case 'stoop':
        this.vx = this.dvx; this.vy = this.dvy; this.facing = sign(this.dvx) || this.facing;
        this.tryHitPlayer({ x0: this.x - 30, y0: this.y - 38, x1: this.x + 30, y1: this.y + 6 }, this.dmg, { kx: 300, ky: 220 });
        if (this.t > 0.7 || this.cy > this.aim.y + 26 || this.atkHit) { this.cool = 1.5 + Math.random() * 0.8; this.set('climb'); }
        break;
      case 'climb':
        this.fly(dt, this.x + this.facing * 150, p.y - 270, 300, 4.5);
        if (this.t > 0.9 || this.cy < p.y - 235) this.set('hunt');
        break;
      case 'stagger': case 'launched': case 'down':
        this.tele = 0;
        this.vx = damp(this.vx, 0, 2.5, dt); this.vy = damp(this.vy, 30, 2.5, dt);
        if (this.t > 0.55) { this.cool = Math.max(this.cool, 0.8); this.set('hunt'); }
        break;
    }
    const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
    if (lvl.boxFree(nx, this.y, this.hw, this.h)) this.x = nx; else { this.vx *= -0.4; if (this.state === 'stoop') { this.cool = 1.4; this.set('climb'); } }
    if (lvl.boxFree(this.x, ny, this.hw, this.h)) this.y = ny; else { this.vy *= -0.4; if (this.state === 'stoop') { this.cool = 1.4; this.set('climb'); } }
  }
}

export class Warden extends Enemy {
  constructor(g, x, y) { super(g, x, y, { hw: 25, h: 84, hp: 78, dmg: 18, cowries: 6, kind: 'warden', stepUp: true, poise: true, kbMul: 0.55, launchable: false }); this.guard = true; this.phase = 0; }
  blocks(hit, dir) {
    const frontal = dir === -this.facing;
    if (!this.guard || !frontal) return false;
    if (hit.tag === 'light') return true;
    this.guard = false; this.guardT = 2.2; this.g.onGuardBreak(this); // guard broken
    return false;
  }
  react(hit, dir) {
    const kx = hit.kx * dir * this.kbMul;
    if (hit.tag === 'light' && this.state !== 'stagger') { this.vx += kx * 0.3; return; }
    this.tele = 0; this.vx = kx; this.stunT = 0.7; this.set('stagger');
  }
  update(dt) {
    this.common(dt);
    const p = this.g.player, dx = p.x - this.x, adx = Math.abs(dx), dy = p.y - this.y;
    if (!this.guard) { this.guardT -= dt; if (this.guardT <= 0 && this.state !== 'stagger') this.guard = true; }
    switch (this.state) {
      case 'idle': this.vx = approach(this.vx, 0, 600 * dt); if (this.sees(p, 380)) { this.set('alert'); this.g.onAlert(this); } break;
      case 'alert': this.facing = sign(dx) || this.facing; if (this.t > 0.4) this.set('advance'); break;
      case 'advance': {
        this.facing = sign(dx) || this.facing;
        const ok = this.edgeAhead(this.facing) && !this.wallAhead(this.facing);
        this.vx = approach(this.vx, adx > 96 && ok ? this.facing * 86 : 0, 700 * dt);
        if (adx < 124 && Math.abs(dy) < 80 && this.cool <= 0) this.set('windup');
        if (adx > 720) this.set('idle');
        break;
      }
      case 'windup':
        this.vx = approach(this.vx, -this.facing * 30, 600 * dt); this.tele = clamp(this.t / 0.55, 0, 1);
        if (this.t > 0.58) { this.set('bash'); this.vx = this.facing * 430; this.atkHit = false; this.tele = 0; this.g.onEnemyAttack(this); }
        break;
      case 'bash': {
        if (this.t > 0.18) this.vx = approach(this.vx, 0, 2600 * dt);
        const b = this.hurtbox; if (this.facing > 0) { b.x0 = this.x; b.x1 += 34; } else { b.x1 = this.x; b.x0 -= 34; }
        if (this.t < 0.24) this.tryHitPlayer(b, this.dmg, { kx: 420, ky: 260 });
        if (this.t > 0.34) { this.set('recover'); this.guard = false; this.guardT = 0.75; }
        break;
      }
      case 'recover': this.vx = approach(this.vx, 0, 1600 * dt); if (this.t > 0.75) { this.cool = 0.5; this.set('advance'); } break;
      case 'stagger': this.vx = approach(this.vx, 0, 800 * dt); if (this.t > this.stunT) this.set('advance'); break;
      default: this.set('advance');
    }
    this.physics(dt);
    if (this.grounded) this.phase = frac(this.phase + Math.abs(this.vx) * dt / 60);
  }
  draw(ctx) {
    this.drawHalo(ctx);
    const f = this.facing, st = this.state;
    ctx.save(); ctx.translate(this.x, this.y); ctx.scale(f * 1.3, 1.3);
    const fl = this.flash > 0.4;
    const body = fl ? lit(METAL.body) : METAL.body, hi = fl ? lit(METAL.bodyHi) : METAL.bodyHi;
    const lean = st === 'windup' ? -0.14 * this.tele : st === 'bash' ? 0.22 : st === 'stagger' ? -0.3 * (1 - this.t / this.stunT) : 0;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const ph = this.phase * TAU, mv = Math.abs(this.vx) > 12;
    const leg = (hx, off, far) => {
      const sw = mv ? Math.sin(ph + off) * 9 : 0, lf = mv ? Math.max(0, Math.cos(ph + off)) * 5 : 0;
      ctx.beginPath(); ctx.moveTo(hx, -26); ctx.lineTo(hx + 4 + sw * 0.4, -13); ctx.lineTo(hx + sw, -lf);
      ctx.strokeStyle = METAL.line; ctx.lineWidth = 10; ctx.stroke(); ctx.strokeStyle = far ? METAL.bodyLo : body; ctx.lineWidth = 6; ctx.stroke();
      ctx.fillStyle = METAL.bodyLo; ctx.strokeStyle = METAL.line; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.rect(hx + sw - 6, -lf - 5, 14, 5); ctx.stroke(); ctx.fill();
    };
    leg(-7, 0, true);
    ctx.save(); ctx.translate(0, -26); ctx.rotate(lean);
    // torso
    ctx.beginPath(); ctx.moveTo(-14, 2); ctx.lineTo(-17, -24); ctx.quadraticCurveTo(-2, -34, 14, -26); ctx.lineTo(12, 2); ctx.closePath();
    ctx.strokeStyle = METAL.line; ctx.lineWidth = 2.4; ctx.stroke(); ctx.fillStyle = body; ctx.fill();
    ctx.fillStyle = fl ? lit(METAL.rust) : METAL.rust; ctx.fillRect(-13, -12, 23, 5);
    // head: a hooded sensor
    ctx.beginPath(); ctx.moveTo(-8, -28); ctx.quadraticCurveTo(-8, -43, 4, -42); ctx.quadraticCurveTo(13, -40, 12, -29); ctx.closePath(); ctx.stroke(); ctx.fillStyle = hi; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-6.2, -30); ctx.quadraticCurveTo(-6.4, -41, 4, -40.2); ctx.quadraticCurveTo(11, -38.4, 10.4, -31); this.rim(ctx);
    ctx.fillStyle = this.tele > 0 ? METAL.eyeHot : METAL.eye; ctx.fillRect(2, -37, 9, 3.4);
    // shield arm
    const sx = st === 'windup' ? 4 - 10 * this.tele : st === 'bash' ? 24 : this.guard ? 15 : 2, srot = this.guard || st === 'bash' ? 0 : 0.9;
    ctx.save(); ctx.translate(sx, -12); ctx.rotate(srot);
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.quadraticCurveTo(10, -30, 10, -18); ctx.lineTo(10, 22); ctx.quadraticCurveTo(8, 30, 0, 32); ctx.quadraticCurveTo(-6, 30, -6, 22); ctx.lineTo(-6, -22); ctx.quadraticCurveTo(-6, -30, 0, -30); ctx.closePath();
    ctx.strokeStyle = METAL.line; ctx.lineWidth = 2.6; ctx.stroke(); ctx.fillStyle = fl ? lit('#3d3b52') : '#3d3b52'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-4.4, -21); ctx.quadraticCurveTo(-4.4, -28.3, 0, -28.3); ctx.quadraticCurveTo(8.3, -28.3, 8.4, -18); this.rim(ctx);
    ctx.strokeStyle = this.guard ? 'rgba(255,90,110,0.9)' : 'rgba(120,110,130,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(6, -22); ctx.lineTo(6, 22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2, -12); ctx.lineTo(6, -6); ctx.lineTo(2, 0); ctx.lineTo(6, 6); ctx.lineTo(2, 12); ctx.stroke();
    ctx.restore();
    ctx.restore();
    leg(8, Math.PI, false);
    ctx.restore();
    this.drawTele(ctx, this.x + f * 28, this.y - 58, 34);
    this.drawHpBar(ctx);
  }
}

export class Projectile {
  constructor(x, y, vx, vy, dmg) { this.x = x; this.y = y; this.vx = vx; this.vy = vy; this.dmg = dmg; this.life = 2.6; this.dead = false; this.r = 6; this.reflected = false; this.t = 0; }
  update(dt, g) {
    this.t += dt; this.life -= dt;
    // turned back, it draws a bright tail behind it
    if (this.reflected && !this.ball) { g.fx.spark(this.x, this.y, -this.vx * 0.06, -this.vy * 0.06, '#9ffff0', 0.24, 3); if (Math.random() < 0.5) g.fx.spark(this.x, this.y, -this.vx * 0.03 + (Math.random() - 0.5) * 60, -this.vy * 0.03 + (Math.random() - 0.5) * 60, '#e8fffb', 0.18, 2); }
    // and it holds its line on the machine that fired it for as long as that one stands
    if (this.reflected && this.src && !this.src.dead && !this.ball) {
      const sp = Math.hypot(this.vx, this.vy) || 1, dx = this.src.x - this.x, dy = this.src.cy - this.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, 9 * dt);
      this.vx += ((dx / d) * sp - this.vx) * k; this.vy += ((dy / d) * sp - this.vy) * k; const s2 = Math.hypot(this.vx, this.vy) || 1; this.vx *= sp / s2; this.vy *= sp / s2;
    }
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (this.life <= 0 || g.level.solidAt(this.x, this.y)) { this.dead = true; g.fx.burst(this.x, this.y, this.reflected ? '#9ff' : '#ff5a6a', 8, 160); return; }
    if (this.reflected) {
      for (const e of g.enemies) { if (e.dead) continue; const b = e.hurtbox; if (this.x > b.x0 - this.r && this.x < b.x1 + this.r && this.y > b.y0 - this.r && this.y < b.y1 + this.r) { this.dead = true; g.damageEnemy(e, { dmg: 22, kx: 200, ky: -80, stop: 0.05, shake: 0.25, tag: 'heavy' }, sign(this.vx) || 1, this.x, this.y, false); return; } }
    } else {
      const p = g.player, b = p.hurtbox;
      if (!p.dead && this.x > b.x0 - this.r && this.x < b.x1 + this.r && this.y > b.y0 - this.r && this.y < b.y1 + this.r) { if (p.takeHit(this.dmg, sign(this.vx) || 1, { kx: 160, ky: 160, proj: this })) this.dead = true; }
    }
  }
  draw(ctx) {
    const a = Math.atan2(this.vy, this.vx);
    ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(a);
    ctx.globalCompositeOperation = 'lighter';
    const c = this.reflected ? '120,255,240' : '255,70,90';
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 18);
    g.addColorStop(0, `rgba(${c},0.8)`); g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgba(${c},0.9)`; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-12, -3.4); ctx.lineTo(-6, 0); ctx.lineTo(-12, 3.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(2, 0, 5, 1.8, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

// ------------------------------------------------------------------ Tusker: a ram that charges the length of its ledge
export class Tusker extends Enemy {
  constructor(g, x, y) { super(g, x, y, { hw: 36, h: 58, hp: 66, dmg: 20, cowries: 6, kind: 'tusker', stepUp: true, poise: true, kbMul: 0.4, launchable: false }); this.phase = 0; }
  react(hit, dir) {
    const kx = hit.kx * dir * this.kbMul;
    if (this.state === 'charge' || (hit.tag === 'light' && this.state !== 'stunned')) { this.vx += kx * 0.2; return; }
    this.tele = 0; this.vx = kx; this.stunT = 0.5; if (this.state !== 'stunned') this.set('stagger');
  }
  update(dt) {
    this.common(dt);
    const p = this.g.player, dx = p.x - this.x, adx = Math.abs(dx), dy = p.y - this.y;
    switch (this.state) {
      case 'idle':
        if (!this.edgeAhead(this.patrol) || this.wallAhead(this.patrol) || Math.abs(this.x + this.patrol * 20 - this.homeX) > 120) this.patrol *= -1;
        this.facing = this.patrol; this.vx = approach(this.vx, this.patrol * 34, 300 * dt);
        if (this.sees(p, 460)) { this.set('alert'); this.g.onAlert(this); }
        break;
      case 'alert': this.vx = approach(this.vx, 0, 700 * dt); this.facing = sign(dx) || this.facing; if (this.t > 0.4) this.set('stalk'); break;
      case 'stalk':
        this.facing = sign(dx) || this.facing;
        this.vx = approach(this.vx, adx > 330 && this.edgeAhead(this.facing) && !this.wallAhead(this.facing) ? this.facing * 70 : 0, 500 * dt);
        if (adx < 520 && Math.abs(dy) < 70 && this.cool <= 0 && this.grounded) this.set('windup');
        if (adx > 800) this.set('idle');
        break;
      case 'windup':
        this.vx = approach(this.vx, -this.facing * 26, 500 * dt); this.tele = clamp(this.t / 0.65, 0, 1);
        if (this.t % 0.2 < dt) this.g.fx.dust(this.x - this.facing * 20, this.y, 2, -this.facing);
        if (this.t > 0.7) { this.set('charge'); this.atkHit = false; this.tele = 0; this.g.onEnemyAttack(this); }
        break;
      case 'charge': {
        this.vx = approach(this.vx, this.facing * 520, 2600 * dt);
        const b = this.hurtbox; b.y0 += 10;
        this.tryHitPlayer(b, this.dmg, { kx: 520, ky: 300 });
        if (this.t % 0.08 < dt) this.g.fx.dust(this.x - this.facing * 24, this.y, 1, -this.facing);
        if (this.hitWall) { this.set('stunned'); this.g.onStunned(this); this.vx = -this.facing * 150; this.vy = -200; this.g.fx.shake(0.4); this.g.fx.sparks(this.x + this.facing * 34, this.y - 30, -this.facing, -0.6, 12, '#ffd27a', 420); this.g.onThud(this); }
        else if (!this.edgeAhead(this.facing) || this.t > 1.3) this.set('recover');
        break;
      }
      case 'stunned': this.vx = approach(this.vx, 0, 900 * dt); if (this.t > 1.5) { this.cool = 0.6; this.set('stalk'); } break;
      case 'recover': this.vx = approach(this.vx, 0, 1500 * dt); if (this.t > 0.6) { this.cool = 1.0; this.set('stalk'); } break;
      case 'stagger': this.vx = approach(this.vx, 0, 900 * dt); if (this.t > this.stunT) this.set('stalk'); break;
      default: this.set('stalk');
    }
    this.physics(dt);
    if (this.grounded) this.phase = frac(this.phase + Math.abs(this.vx) * dt / 90);
  }
  draw(ctx) {
    this.drawHalo(ctx);
    const f = this.facing, st = this.state;
    ctx.save(); ctx.translate(this.x, this.y); ctx.scale(f * 1.15, 1.15);
    const fl = this.flash > 0.4, body = fl ? lit(METAL.body) : METAL.body, hi = fl ? lit(METAL.bodyHi) : METAL.bodyHi, rust = fl ? lit(METAL.rust) : METAL.rust;
    const lower = st === 'windup' ? 5 * this.tele : st === 'charge' ? 4 : 0, tilt = st === 'windup' ? 0.1 * this.tele : st === 'charge' ? 0.07 : st === 'stunned' ? -0.12 : 0;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const ph = this.phase * TAU, mv = Math.abs(this.vx) > 16 && this.grounded;
    const leg = (hx, off, far) => {
      const sw = mv ? Math.sin(ph + off) * 10 : st === 'windup' && hx > 0 && !far ? Math.sin(this.t * 22) * 7 : 0, lf = mv ? Math.max(0, Math.cos(ph + off)) * 6 : 0;
      ctx.beginPath(); ctx.moveTo(hx, -22); ctx.lineTo(hx + sw * 0.4, -10); ctx.lineTo(hx + sw, -lf);
      ctx.strokeStyle = METAL.line; ctx.lineWidth = 12; ctx.stroke(); ctx.strokeStyle = far ? METAL.bodyLo : body; ctx.lineWidth = 8; ctx.stroke();
    };
    leg(-18, 0.3, true); leg(16, 3.3, true);
    ctx.save(); ctx.translate(0, -30 + lower); ctx.rotate(tilt);
    // barrel body with armour plates
    ctx.beginPath(); ctx.moveTo(-32, 4); ctx.quadraticCurveTo(-36, -18, -14, -22); ctx.quadraticCurveTo(8, -28, 26, -20); ctx.quadraticCurveTo(36, -10, 34, 6); ctx.quadraticCurveTo(10, 16, -22, 13); ctx.closePath();
    ctx.strokeStyle = METAL.line; ctx.lineWidth = 2.6; ctx.stroke(); ctx.fillStyle = body; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = hi; ctx.fillRect(-36, -30, 76, 10); ctx.fillStyle = rust; ctx.fillRect(-10, -30, 9, 50); ctx.fillRect(12, -30, 5, 50); ctx.restore();
    ctx.beginPath(); ctx.moveTo(-32.4, -4); ctx.quadraticCurveTo(-33, -16.4, -14, -20.2); ctx.quadraticCurveTo(8, -26.2, 25.4, -18.4); ctx.quadraticCurveTo(31.6, -13, 32.4, -4); this.rim(ctx, 1.6);
    // head: a wedge with twin tusks and a ram plate
    ctx.save(); ctx.translate(30, -6);
    ctx.beginPath(); ctx.moveTo(-6, -14); ctx.lineTo(16, -12); ctx.lineTo(26, 2); ctx.lineTo(18, 12); ctx.lineTo(-4, 12); ctx.closePath(); ctx.stroke(); ctx.fillStyle = hi; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-4.6, -12.4); ctx.lineTo(15.2, -10.6); ctx.lineTo(23.6, 1.2); this.rim(ctx, 1.4);
    ctx.fillStyle = METAL.bone; ctx.strokeStyle = METAL.line; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(14, 8); ctx.quadraticCurveTo(34, 12, 38, -8); ctx.quadraticCurveTo(30, 2, 16, 2); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.fillStyle = this.tele > 0 || st === 'charge' ? METAL.eyeHot : METAL.eye; ctx.beginPath(); ctx.moveTo(4, -8); ctx.lineTo(15, -6); ctx.lineTo(5, -2); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
    leg(-22, 3.5, false); leg(20, 0.1, false);
    if (st === 'stunned') { ctx.fillStyle = '#ffe08a'; for (let i = 0; i < 3; i++) { const a = this.t * 6 + i * 2.1; ctx.beginPath(); ctx.arc(30 + Math.cos(a) * 14, -64 + Math.sin(a) * 5, 2.4, 0, TAU); ctx.fill(); } }
    ctx.restore();
    this.drawTele(ctx, this.x + f * 44, this.y - 40, 36);
    this.drawHpBar(ctx);
  }
}

// ------------------------------------------------------------------ Scarab: rolls charged spheres along the ground. Strike one to send it back.
export class Scarab extends Enemy {
  constructor(g, x, y) { super(g, x, y, { hw: 22, h: 28, hp: 30, dmg: 14, cowries: 4, kind: 'scarab', stepUp: true }); this.phase = 0; this.cool = 1 + Math.random(); }
  update(dt) {
    this.common(dt);
    const p = this.g.player, dx = p.x - this.x, adx = Math.abs(dx), dy = p.y - this.y;
    switch (this.state) {
      case 'idle': this.vx = approach(this.vx, 0, 500 * dt); if (this.sees(p, 520)) { this.set('track'); this.g.onAlert(this); } break;
      case 'track': {
        this.facing = sign(dx) || this.facing;
        const want = adx < 190 ? -this.facing * 70 : adx > 360 ? this.facing * 60 : 0;
        const ok = want === 0 || (this.edgeAhead(sign(want)) && !this.wallAhead(sign(want)));
        this.vx = approach(this.vx, ok ? want : 0, 500 * dt);
        if (this.cool <= 0 && adx < 540 && Math.abs(dy) < 90) this.set('roll');
        if (adx > 820) this.set('idle');
        break;
      }
      case 'roll':
        this.vx = approach(this.vx, 0, 900 * dt); this.tele = clamp(this.t / 0.7, 0, 1);
        if (this.t > 0.75) { this.g.spawnBall(this.x + this.facing * 30, this.y - 14, this.facing * 250, -60, this.dmg); this.cool = 2.6; this.tele = 0; this.set('track'); this.g.onEnemyAttack(this); }
        break;
      case 'stagger': this.vx = approach(this.vx, 0, 900 * dt); if (this.t > this.stunT) this.set('track'); break;
      case 'launched': if (this.grounded && this.t > 0.12) { this.set('down'); this.g.onThud(this); } break;
      case 'down': this.vx = approach(this.vx, 0, 1400 * dt); if (this.t > 0.7) this.set('track'); break;
    }
    this.physics(dt);
    if (this.grounded) this.phase = frac(this.phase + Math.abs(this.vx) * dt / 40);
  }
  draw(ctx) {
    this.drawHalo(ctx);
    const f = this.facing, st = this.state;
    ctx.save(); ctx.translate(this.x, this.y); ctx.scale(f, 1);
    if (st === 'down' || st === 'launched') { ctx.translate(0, -14); ctx.rotate(st === 'down' ? Math.PI : this.t * 10); ctx.translate(0, 14); }
    const fl = this.flash > 0.4, body = fl ? lit(METAL.body) : METAL.body, hi = fl ? lit('#3c5a6a') : '#3c5a6a';
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = METAL.line;
    const ph = this.phase * TAU;
    for (let i = 0; i < 3; i++) { const lx = -12 + i * 12, sw = Math.sin(ph + i * 2.1) * 4; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(lx, -8); ctx.lineTo(lx + (i - 1) * 6 + sw, 0); ctx.stroke(); }
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-22, -6); ctx.bezierCurveTo(-24, -34, 14, -36, 18, -8); ctx.closePath(); ctx.stroke(); ctx.fillStyle = hi; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-20.4, -8.5); ctx.bezierCurveTo(-22, -32.4, 13, -34.2, 16.6, -10.5); this.rim(ctx, 1.5);
    ctx.beginPath(); ctx.moveTo(-3, -30); ctx.lineTo(-1, -7); ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.ellipse(-8, -24, 7, 3, -0.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = METAL.line; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(16, -18); ctx.quadraticCurveTo(28, -18, 28, -8); ctx.lineTo(16, -6); ctx.closePath(); ctx.stroke(); ctx.fillStyle = body; ctx.fill();
    ctx.beginPath(); ctx.moveTo(17.2, -16.6); ctx.quadraticCurveTo(26.6, -16.6, 26.8, -9.4); this.rim(ctx, 1.2);
    ctx.fillStyle = this.tele > 0 ? METAL.eyeHot : METAL.eye; ctx.beginPath(); ctx.arc(23, -12, 2.6, 0, TAU); ctx.fill();
    // forelegs cradle a sphere while it charges
    if (st === 'roll') { const r = 4 + this.tele * 8; ctx.fillStyle = '#ff5a6a'; ctx.beginPath(); ctx.arc(32, -r, r, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffd0c8'; ctx.beginPath(); ctx.arc(32 - r * 0.3, -r * 1.3, r * 0.35, 0, TAU); ctx.fill(); }
    ctx.restore();
    this.drawTele(ctx, this.x + f * 30, this.y - 14, 24);
    this.drawHpBar(ctx);
  }
}

export class Ball extends Projectile {
  constructor(x, y, vx, vy, dmg) { super(x, y, vx, vy, dmg); this.life = 3.2; this.r = 12; this.hw = 10; this.h = 20; this.grounded = false; this.rot = 0; this.ball = true; }
  update(dt, g) {
    this.t += dt; this.life -= dt;
    this.vy = Math.min(900, this.vy + 1700 * dt);
    const vx0 = this.vx;
    this.y += 10; moveBody(g.level, this, dt); this.y -= 10;
    if (this.grounded && Math.abs(this.vx) < Math.abs(vx0)) this.vx = vx0;
    this.rot += this.vx * dt * 0.09;
    let boom = this.life <= 0 || (this.hitWall && this.t > 0.15);
    if (this.reflected) { for (const e of g.enemies) { if (e.dead) continue; const b = e.hurtbox; if (this.x > b.x0 - this.r && this.x < b.x1 + this.r && this.y > b.y0 - this.r && this.y < b.y1 + this.r) boom = true; } }
    else { const p = g.player, b = p.hurtbox; if (!p.dead && this.x > b.x0 - this.r && this.x < b.x1 + this.r && this.y > b.y0 - this.r && this.y < b.y1 + this.r && !(p.state === 'dash')) boom = true; }
    if (boom) {
      this.dead = true;
      g.fx.flash(this.x, this.y, 50, this.reflected ? '#9ffff0' : '#ff7a6a', 0.16); g.fx.ring(this.x, this.y, 8, 74, this.reflected ? '#9ffff0' : '#ff7a6a', 0.3, 5); g.fx.burst(this.x, this.y, this.reflected ? '#9ffff0' : '#ffb070', 16, 320); g.fx.shake(0.35); g.sfx('boom');
      if (this.reflected) { for (const e of g.enemies) if (!e.dead && Math.hypot(e.x - this.x, e.cy - this.y) < 90) g.damageEnemy(e, { dmg: 26, kx: 240, ky: -260, stop: 0.05, shake: 0.2, tag: 'heavy' }, sign(e.x - this.x) || 1, e.x, e.cy, false); }
      else { const p = g.player; if (Math.hypot(p.x - this.x, p.y - p.h * 0.5 - this.y) < 78) p.takeHit(this.dmg, sign(p.x - this.x) || 1, { kx: 300, ky: 280 }); }
    }
  }
  draw(ctx) {
    const c = this.reflected ? '120,255,240' : '255,90,100';
    ctx.save(); ctx.translate(this.x, this.y);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 28); g.addColorStop(0, `rgba(${c},0.55)`); g.addColorStop(1, `rgba(${c},0)`); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 28, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.rotate(this.rot);
    ctx.fillStyle = '#2b2a3a'; ctx.strokeStyle = '#0b0a12'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.stroke(); ctx.fill();
    ctx.strokeStyle = `rgb(${c})`; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, 7, 0.3, 2.2); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 7, 3.4, 5.4); ctx.stroke();
    const blink = this.life < 1 ? Math.sin(this.t * 40) > 0 : true;
    if (blink) { ctx.fillStyle = `rgb(${c})`; ctx.beginPath(); ctx.arc(0, 0, 2.8, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
}

// ------------------------------------------------------------------ The Undertaker: a marabou of scrap that fights with its beak the way you fight with your neck
export class Undertaker extends Enemy {
  constructor(g, x, y) {
    super(g, x, y, { hw: 40, h: 150, hp: 560, dmg: 15, cowries: 12, kind: 'undertaker', poise: true, launchable: false, kbMul: 0.12, isBoss: true });
    this.drop = 1e9; // never lands on one-way platforms
    this.head = { x: 58, y: -196, tx: 58, ty: -196 }; this.crouch = 0; this.wing = 0; this.pecks = 0; this.phase2 = false; this.walk = 0; this.wave = null; this.state = 'sleep'; this.facing = -1; this.aimY = -80; this.seq = 0;
    this.pkx = 150; this.pky = -60; this.strike = 0; this.faceS = -1; this.airK = 0; this.slammed = true; this.rageDue = false; this.popT = 0; this.flare = 0; this.aimed = false; this.pka = 0.3; this.lean = 0;
  }
  get hurtbox() { return { x0: this.x - 42, y0: this.y - 152, x1: this.x + 42, y1: this.y - 30 }; }
  react(hit, dir) { this.vx += hit.kx * dir * this.kbMul; if (this.state === 'stuck' && hit.tag !== 'light') this.t = Math.max(0, this.t - 0.25); }
  takeHit(hit, dir, mult) {
    if (this.state === 'dying') return null; // the last blow has already landed
    const r = super.takeHit(hit, dir, mult * (this.state === 'stuck' ? 1.5 : 1));
    if (r && r.killed) {
      // the frame outlasts the blow: it reels, sparks walk over it, the neck sags, and only then does it break apart
      this.dead = false; r.killed = false; this.hp = 0; this.set('dying'); this.tele = 0; this.wave = null; this.popT = 0.05; this.vx = dir * 90;
      this.g.onBossFalling(this);
      return r;
    }
    if (r && !this.phase2 && this.hp < this.maxHp * 0.5) { this.phase2 = true; this.rageDue = true; this.g.onBossPhase(this); }
    return r;
  }
  headTo(x, y) { this.head.tx = x; this.head.ty = y; }
  set(s) { super.set(s); this.aimed = false; } // every state starts with no aim taken
  // Neck and beak for a head position, in the boss's own frame: the same construction the drawing uses, so what
  // strikes the hero is exactly what is seen to. `s` is how far the beak has swung level for a strike.
  beak(hx, hy, s = this.strike) {
    const cr = this.crouch * 36, nbx = 30, nby = -134 + cr, y = hy + cr * 0.4;
    const mx = (nbx + hx) / 2 - 22, my = (nby + y) / 2 - 10;
    const ang = lerp(Math.atan2(y - my, hx - mx) * 0.55 + 0.55, this.pka, s);
    return { nbx, nby, qx: 0.25 * nbx + 0.5 * mx + 0.25 * hx, qy: 0.25 * nby + 0.5 * my + 0.25 * y, hx, hy: y, ang, tx: hx + Math.cos(ang) * 92, ty: y + Math.sin(ang) * 92 };
  }
  // Each peck is thrown at where the hero stands when the aim is taken: stand still and it lands, move and it
  // misses. A near target is stabbed from above, the head held high over it where it can be seen; a far one is
  // speared with the neck at full stretch.
  aimPeck(p) {
    const tx = clamp(Math.abs(p.x - this.x) + 8, 66, 252), ty = clamp(p.y - p.h * 0.55 - this.y, -150, -24);
    const a = lerp(1.38, 0.24, smooth(clamp((tx - 96) / 130, 0, 1)));
    this.pka = a; this.pkx = clamp(tx - Math.cos(a) * 92, 14, 190); this.pky = clamp(ty - Math.sin(a) * 92, -236, -30);
  }
  // where the middle of its body is, leaned as it is: the place it breaks from
  breakAt() { const s = Math.sin(this.lean), c = Math.cos(this.lean); return { x: this.x + this.facing * 112 * s, y: this.y - 112 * c }; }
  // what is left of it: beak, skull, neck, wing plates, leg struts and the two halves of the shell
  breakApart(fx) {
    const f = this.facing, gy = this.y - 3, by = -112 + this.crouch * 36, k = this.beak(this.head.x, this.head.y);
    const c = Math.cos(this.lean), sn = Math.sin(this.lean);
    const toss = (lx, ly, shape, color, flip = 1) => { const rx = lx * c - ly * sn, ry = lx * sn + ly * c; fx.chunk(this.x + f * rx, Math.min(gy - 4, this.y + ry), f * (rx * 1.6 + (Math.random() - 0.5) * 300), -320 - Math.random() * 380, shape, color, gy, f * flip); };
    toss((k.hx + k.tx) / 2, (k.hy + k.ty) / 2, 'beak', '#e6dcc8'); toss(k.hx, k.hy, 'skull', '#d06a7c'); toss((k.nbx + k.hx) / 2, (k.nby + k.hy) / 2, 'neck', '#d06a7c');
    for (let i = 0; i < 5; i++) toss(-30 - i * 8, by - 8 + i * 5, 'plate', i % 2 ? '#1c1a28' : '#3a3850');
    toss(-8, by + 44, 'strut', '#e6dcc8'); toss(10, by + 44, 'strut', '#e6dcc8'); toss(-6, -22, 'strut', '#17161f'); toss(14, -22, 'strut', '#e6dcc8');
    toss(-18, by - 6, 'shell', '#66638a'); toss(20, by + 8, 'shell', '#e6dcc8', -1);
  }
  update(dt) {
    this.common(dt);
    const g = this.g, p = g.player, dx = p.x - this.x, adx = Math.abs(dx);
    const fast = this.phase2 ? 0.78 : 1;
    let hs = 9; // head follow speed
    if (this.rageDue && this.grounded && this.state !== 'dying' && this.state !== 'leap') { this.rageDue = false; this.set('rage'); this.wing = 0; }
    switch (this.state) {
      case 'sleep': this.headTo(34, -150); if (adx < 620) { this.set('wake'); g.onBossWake(this); } break;
      case 'wake': this.headTo(58, -210); this.wing = Math.sin(this.t * 6) * 0.6 + 0.6; if (this.t > 1.5) { this.wing = 0; this.set('stalk'); this.cool = 0.6; } break;
      case 'stalk': {
        this.facing = sign(dx) || this.facing; this.wing = approach(this.wing, 0, dt * 3);
        this.headTo(58, -196 + Math.sin(this.age * 2) * 4);
        const want = adx > 190 ? this.facing * (this.phase2 ? 150 : 115) : adx < 92 ? -this.facing * 80 : 0; // it holds its ground at a neck's length
        this.vx = approach(this.vx, want, 700 * dt);
        if (this.cool <= 0) {
          this.seq++;
          if (adx < 250 && this.seq % 3 !== 0) { this.set('peckWind'); this.pecks = this.phase2 ? 4 : 3; }
          else if (this.seq % 3 === 0 || adx > 420) this.set(this.seq % 2 ? 'leapWind' : 'dartWind');
          else this.set('peckWind'), this.pecks = this.phase2 ? 4 : 3;
        }
        break;
      }
      case 'peckWind':
        this.vx = approach(this.vx, 0, 900 * dt); this.facing = sign(dx) || this.facing;
        this.tele = clamp(this.t / (0.5 * fast), 0, 1); this.headTo(8, -214);
        // it commits to where the hero stands a moment before it strikes: move in that moment and the beak finds empty ground
        if (!this.aimed && this.t > 0.52 * fast - PECK_LOCK) { this.aimed = true; this.aimPeck(p); }
        if (this.t > 0.52 * fast) { this.set('peck'); this.aimed = false; this.atkHit = false; this.tele = 0; g.onEnemyAttack(this); }
        break;
      case 'peck': {
        hs = 34;
        const out = this.t < 0.11;
        this.headTo(out ? this.pkx : 40, out ? this.pky : -190);
        if (this.t < 0.02) this.vx = this.facing * 260;
        this.vx = approach(this.vx, 0, 1400 * dt);
        if (this.t > 0.03 && this.t < 0.16) {
          // the beak and the neck behind it, as drawn, against the hero's body
          const k = this.beak(this.head.x, this.head.y), f = this.facing, b = p.hurtbox, X = (v) => this.x + f * v, Y = (v) => this.y + v;
          if (!this.atkHit && !p.dead && (segHit(X(k.hx), Y(k.hy), X(k.tx), Y(k.ty), b, 11) || segHit(X(k.qx), Y(k.qy), X(k.hx), Y(k.hy), b, 8))) { this.atkHit = true; p.takeHit(this.dmg, f, { kx: 340, ky: 220, src: this }); }
        }
        // the next peck of the flurry is aimed the same way, a moment ahead (by then the head is on its way back)
        if (!this.aimed && this.pecks > 1 && this.t > Math.max(0.115, 0.3 * fast - PECK_LOCK)) { this.aimed = true; this.facing = sign(dx) || this.facing; this.aimPeck(p); }
        if (this.t > 0.3 * fast) { this.pecks--; this.aimed = false; if (this.pecks > 0) { this.set('peck'); this.atkHit = false; g.onEnemyAttack(this); } else { this.set('rest'); } }
        break;
      }
      case 'leapWind':
        this.vx = approach(this.vx, 0, 900 * dt); this.facing = sign(dx) || this.facing;
        this.crouch = clamp(this.t / 0.45, 0, 1); this.tele = this.crouch; this.wing = this.crouch; this.headTo(40, -160);
        if (this.t > 0.5 * fast) { const T = 0.8; this.vx = clamp(dx / T, -620, 620); this.vy = -980; this.grounded = false; this.set('leap'); g.fx.dust(this.x, this.y, 12, 0, '#6a5a70', 16); g.onEnemyAttack(this); }
        break;
      case 'leap':
        // the crouch springs open and the glow dies away over the first frames of the jump rather than in one
        this.tele = approach(this.tele, 0, dt * 7); this.wing = 0.78 + Math.sin(this.t * 24) * 0.22; this.headTo(46, this.vy > 0 ? -120 : -200);
        if (this.grounded && this.t > 0.2) {
          this.set('stuck'); this.vx = 0; this.wing = 0; this.tele = 0; this.slammed = false;
          g.fx.dust(this.x, this.y, 10, 0, '#6a5a70', 16); g.sfx('land', { v: 900 });
          if (!p.dead && Math.abs(p.x - this.x) < 70 && p.y > this.y - 60) p.takeHit(this.dmg + 8, sign(p.x - this.x) || 1, { kx: 420, ky: 320, unblockable: true });
        }
        break;
      case 'stuck': // the beak is buried: the opening
        this.headTo(70, -8); hs = 30; this.vx = 0;
        if (!this.slammed && this.beak(this.head.x, this.head.y).ty > -8) {
          // the beak is the hammer, not the feet: the ring, the jolt and the ground shock all start where it bites
          this.slammed = true;
          const ix = this.x + this.facing * clamp(this.beak(this.head.x, this.head.y).tx, 50, 150);
          this.wave = { x: ix, y: this.y, t: 0, hitL: false, hitR: false };
          g.fx.shake(0.8); g.fx.ring(ix, this.y - 4, 20, 260, '#ff7a6a', 0.5, 8, 0.22); g.fx.dust(ix, this.y, 18, 0, '#6a5a70', 20); g.fx.flash(ix, this.y - 8, 44, '#ffd0a0', 0.1); g.sfx('slam');
        }
        if (this.t > (this.phase2 ? 1.25 : 1.7)) { this.set('rest'); }
        break;
      case 'rage': {
        // half beaten: it rears to its full height, throws its wings wide and shudders; from here on it burns hot
        const k = clamp(this.t / 0.18, 0, 1);
        this.vx = approach(this.vx, 0, 900 * dt); this.facing = sign(dx) || this.facing; hs = 18;
        this.headTo(lerp(58, 16, k) + Math.sin(this.t * 46) * 4 * k, lerp(-196, -236, k));
        this.wing = 0; this.flare = k * (0.88 + Math.sin(this.t * 40) * 0.12); this.tele = 0;
        this.popT -= dt; if (this.popT <= 0) { this.popT = 0.13; g.fx.ring(this.x + this.facing * 42, this.y - 124, 6, 54, '#ffc070', 0.3, 3); }
        if (this.t > 0.85) { this.cool = 0.25; this.set('stalk'); }
        break;
      }
      case 'dartWind':
        this.vx = approach(this.vx, -this.facing * 40, 600 * dt); this.facing = sign(dx) || this.facing;
        this.wing = clamp(this.t / 0.5, 0, 1); this.tele = this.wing; this.headTo(50, -205);
        if (this.t > 0.62 * fast) {
          const n = this.phase2 ? 7 : 5, bx = this.x + this.facing * 20, by = this.y - 120;
          const base = Math.atan2((p.y - p.h * 0.5) - by, p.x - bx);
          for (let i = 0; i < n; i++) { const a = base + (i - (n - 1) / 2) * 0.16; g.spawnProjectile(bx, by, Math.cos(a) * 400, Math.sin(a) * 400, 10, { src: this }); }
          this.set('rest'); this.tele = 0; g.onEnemyAttack(this);
        }
        break;
      case 'rest': this.vx = approach(this.vx, 0, 900 * dt); this.wing = approach(this.wing, 0, dt * 3); this.headTo(58, -190); if (this.t > 0.55 * fast) { this.cool = this.phase2 ? 0.35 : 0.7; this.set('stalk'); } break;
      case 'dying': {
        // beaten: the blow throws its head back and buckles its knees at once; it staggers, sparking, on legs that
        // will not hold; then it folds, the beak comes down to the ground, and the whole frame breaks apart
        const t = this.t, k = clamp(t / 1.25, 0, 1), sway = clamp((t - 0.16) / 0.14, 0, 1), fall = clamp((t - 0.78) / 0.47, 0, 1);
        this.vx = approach(this.vx, 0, 420 * dt) + Math.sin(t * 10) * 260 * dt * sway * (1 - fall); this.tele = 0;
        this.flare = clamp(t * 9, 0, 1) * (1 - fall * 0.7) * (0.74 + Math.sin(t * 34) * 0.2); this.wing = 0;
        const buckle = 0.5 * Math.sin(Math.PI * clamp(t / 0.3, 0, 1)), stagger = sway * (0.22 + 0.17 * Math.sin(t * 10));
        this.crouch = lerp(Math.max(buckle, stagger), 0.75, fall); hs = 14;
        // the whole frame is knocked back on its heels, rocks there, and goes over backwards, faster as it goes
        const rock = lerp(-0.34 * Math.sin(Math.PI * 0.5 * clamp(t / 0.14, 0, 1)), -0.13 + Math.sin(t * 10 + 0.6) * 0.1, sway);
        this.lean = lerp(rock, -1.42, fall * fall);
        this.headTo(lerp(lerp(2, 40 + Math.sin(t * 13) * 24, sway), 20, fall), lerp(lerp(-236, -206 + Math.sin(t * 11) * 14, sway), -214, fall));
        this.popT -= dt;
        if (this.popT <= 0) { this.popT = lerp(0.15, 0.07, k); g.onBossSpark(this, k); }
        if (t > 1.25) { this.dead = true; g.fx.dust(this.x - this.facing * 110, this.y, 14, 0, '#6a5a70', 18); } // flat on its back: the game breaks it apart on its next step
        break;
      }
    }
    this.head.x = damp(this.head.x, this.head.tx, hs, dt); this.head.y = damp(this.head.y, this.head.ty, hs, dt);
    if (this.state !== 'leapWind' && this.state !== 'dying') this.crouch = approach(this.crouch, 0, dt * 4);
    // nothing about the figure changes in a single frame: the beak swings level for a strike, the body turns
    // through its own thickness, the legs fold as they leave the ground
    if (this.state !== 'rage' && this.state !== 'dying') this.flare = approach(this.flare, 0, dt * 4);
    this.strike = damp(this.strike, this.state === 'peck' && this.t < 0.14 ? 1 : 0, 28, dt);
    this.faceS = damp(this.faceS, this.facing, 22, dt);
    this.airK = damp(this.airK, this.grounded ? 0 : 1, 20, dt);
    if (this.phase2 && this.state !== 'dying' && Math.random() < dt * 8) g.fx.mote(this.x + this.facing * (36 + Math.random() * 14), this.y - 124 + this.crouch * 36, (Math.random() - 0.5) * 40, -50 - Math.random() * 60, '#ff8a5a', 0.6 + Math.random() * 0.4, 1.6);
    // ground shock from the landing travels both ways; jump it
    if (this.wave) {
      const w = this.wave; w.t += dt; const r = w.t * 520;
      for (const s of [-1, 1]) {
        const wx = w.x + s * r, key = s < 0 ? 'hitL' : 'hitR';
        if (Math.random() < dt * 60) g.fx.dust(wx, w.y, 1, s, '#ff9a8a', 12);
        if (!w[key] && !p.dead && Math.abs(p.x - wx) < 26 && p.y > w.y - 22 && p.grounded) { w[key] = true; p.takeHit(12, s, { kx: 260, ky: 300 }); }
      }
      if (w.t > 0.75) this.wave = null;
    }
    this.physics(dt);
    if (this.grounded) this.walk = frac(this.walk + Math.abs(this.vx) * dt / 120);
    this.x = clamp(this.x, 3.5 * TILE + 40, g.level.pxW - 3.5 * TILE - 40);
  }
  // The frame every part is drawn in: feet at the origin, facing along +x, turned and leaned as one piece.
  place(ctx) {
    const fs = Math.abs(this.faceS) < 0.16 ? 0.16 * (this.faceS < 0 ? -1 : 1) : this.faceS; // a turn passes through its own thickness, never a mirror flip
    ctx.translate(this.x + (this.state === 'dying' ? Math.sin(this.t * 71) * 1.8 : 0), this.y); ctx.scale(fs, 1); ctx.rotate(this.lean);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    return fs;
  }
  // A striking beak is drawn over the hero rather than behind, so the blow is seen to land.
  get headFront() { return this.state === 'peck' && this.strike > 0.25; }
  draw(ctx) {
    this.drawHalo(ctx);
    const st = this.state, fl = this.flash > 0.4;
    const body = fl ? lit('#3a3850', 0.3) : '#3a3850', hi = fl ? lit('#66638a', 0.3) : '#66638a', bone = fl ? lit('#e6dcc8', 0.3) : '#e6dcc8', pink = fl ? lit('#d06a7c', 0.3) : '#d06a7c';
    ctx.save(); const fs = this.place(ctx);
    const cr = this.crouch * 36, by = -112 + cr;
    // long backward-kneed legs
    const ph = this.walk * TAU, mv = Math.abs(this.vx) > 14 && this.grounded;
    const leg = (hx, off, far) => {
      const ak = this.airK;
      const sw = mv ? Math.sin(ph + off) * 22 : 0, lf = mv ? Math.max(0, Math.cos(ph + off)) * 14 : 0;
      const fx = hx + sw - 10 * ak, fy = lerp(-lf, -26, ak);
      const kx = (hx + fx) / 2 - 20 - cr * 0.3, ky = (by + 16 + fy) / 2 + 4;
      ctx.beginPath(); ctx.moveTo(hx, by + 16); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy);
      ctx.strokeStyle = '#0b0a12'; ctx.lineWidth = 8; ctx.stroke(); ctx.strokeStyle = far ? '#17161f' : bone; ctx.lineWidth = 4.4; ctx.stroke();
      ctx.strokeStyle = '#0b0a12'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(fx - 8, fy); ctx.lineTo(fx + 16, fy); ctx.stroke(); ctx.strokeStyle = far ? '#17161f' : bone; ctx.lineWidth = 3; ctx.stroke();
    };
    leg(-8, 0, true);
    // tail fan and folded wings
    ctx.fillStyle = body; ctx.strokeStyle = '#0b0a12'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-34, by - 6); ctx.lineTo(-74, by + 14); ctx.lineTo(-66, by + 22); ctx.lineTo(-30, by + 12); ctx.closePath(); ctx.stroke(); ctx.fill();
    // body: a hunched egg
    ctx.beginPath(); ctx.ellipse(0, by, 46, 33, -0.28, 0, TAU); ctx.stroke(); ctx.fillStyle = hi; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = bone; ctx.beginPath(); ctx.ellipse(14, by + 16, 30, 20, -0.3, 0, TAU); ctx.fill(); ctx.restore();
    // wing: plates that fan open with the telegraph
    const wa = this.wing, wf = this.flare;
    ctx.save(); ctx.translate(-4, by - 12); ctx.rotate(-0.5 - wa * 1.1 + wf * 1.75);
    for (let i = 0; i < 5; i++) { ctx.save(); ctx.rotate(i * (0.12 + wa * 0.16 + wf * 0.1)); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-58 - i * 6, 8); ctx.lineTo(-52 - i * 6, 20); ctx.lineTo(0, 12); ctx.closePath(); ctx.fillStyle = i % 2 ? '#1c1a28' : body; ctx.stroke(); ctx.fill(); ctx.restore(); }
    ctx.restore();
    leg(10, Math.PI, false);
    if (!this.headFront) this.drawNeck(ctx);
    ctx.restore();
    if (!this.headFront) this.drawTele(ctx, this.x + fs * this.head.x, this.y + this.head.y, 46);
  }
  drawFront(ctx) {
    if (!this.headFront) return;
    ctx.save(); const fs = this.place(ctx); this.drawNeck(ctx); ctx.restore();
    this.drawTele(ctx, this.x + fs * this.head.x, this.y + this.head.y, 46);
  }
  drawNeck(ctx) {
    const st = this.state, fl = this.flash > 0.4;
    const hi = fl ? lit('#66638a', 0.3) : '#66638a', bone = fl ? lit('#e6dcc8', 0.3) : '#e6dcc8', pink = fl ? lit('#d06a7c', 0.3) : '#d06a7c';
    const cr = this.crouch * 36, by = -112 + cr;
    // neck: bare, with a hanging pouch that glows hot before each attack
    const nbx = 30, nby = by - 22, hx = this.head.x, hy = this.head.y + cr * 0.4;
    const mx = (nbx + hx) / 2 - 22, my = (nby + hy) / 2 - 10;
    ctx.beginPath(); ctx.moveTo(nbx, nby); ctx.quadraticCurveTo(mx, my, hx, hy);
    ctx.strokeStyle = '#0b0a12'; ctx.lineWidth = 15; ctx.stroke(); ctx.strokeStyle = pink; ctx.lineWidth = 10.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1.4; for (let i = 1; i < 6; i++) { const t = i / 6, qx = (1 - t) * (1 - t) * nbx + 2 * (1 - t) * t * mx + t * t * hx, qy = (1 - t) * (1 - t) * nby + 2 * (1 - t) * t * my + t * t * hy; ctx.beginPath(); ctx.moveTo(qx - 5, qy - 3); ctx.lineTo(qx + 5, qy + 3); ctx.stroke(); }
    const lit2 = this.phase2 && st !== 'dying';
    const sac = 9 + (lit2 ? Math.max(this.tele, 0.3 + 0.1 * Math.sin(this.age * 9)) : this.tele) * 7; // past half health the pouch never cools
    ctx.beginPath(); ctx.ellipse(nbx + 12, nby + 10, sac * 0.7, sac, 0.2, 0, TAU); ctx.strokeStyle = '#0b0a12'; ctx.lineWidth = 2.2; ctx.stroke(); ctx.fillStyle = this.tele > 0 ? '#ff6a5a' : lit2 ? '#e2584c' : pink; ctx.fill();
    // head and the great beak
    const ang = lerp(Math.atan2(hy - my, hx - mx) * 0.55 + 0.55, this.pka, this.strike); // at rest it hangs from the neck; in a strike it points where it was aimed
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(6, -9); ctx.lineTo(92, 2); ctx.lineTo(8, 11); ctx.closePath(); ctx.strokeStyle = '#0b0a12'; ctx.lineWidth = 2.6; ctx.stroke(); ctx.fillStyle = bone; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(10, 2); ctx.lineTo(84, 2.5); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, 15, 13, 0, 0, TAU); ctx.strokeStyle = '#0b0a12'; ctx.lineWidth = 2.6; ctx.stroke(); ctx.fillStyle = pink; ctx.fill();
    ctx.fillStyle = hi; ctx.beginPath(); ctx.moveTo(-14, -4); ctx.quadraticCurveTo(-4, -18, 10, -10); ctx.lineTo(-2, -4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = st === 'dying' ? (Math.sin(this.t * 37) > this.t * 1.7 - 1 ? '#ff3b4e' : '#3a1820') : this.tele > 0 ? '#ffd0c8' : '#ff3b4e'; ctx.beginPath(); ctx.arc(3, -2, 3.6, 0, TAU); ctx.fill(); // the eye gutters out
    ctx.restore();
  }
}

const PECK_LOCK = 0.15; // seconds between the boss fixing its aim and the beak arriving

function segHit(x0, y0, x1, y1, b, r) {
  const n = 6;
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n; if (x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r) return true; }
  return false;
}

export const ENEMY_TYPES = { hyena: Hyena, drone: Drone, shrike: Shrike, warden: Warden, tusker: Tusker, scarab: Scarab, undertaker: Undertaker };
