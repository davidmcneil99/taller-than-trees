// Heads-up display and the touch deck. Everything here is drawn in CSS pixels.
import { clamp, lerp, TAU, rgba, heartbeat } from './util.js';
import { COLORS, PLAYER } from './config.js';
import { STRINGS } from './moves.js';
import { SCHOOL } from './perks.js';
import { drawPattern } from './ui.js';

export const FONT_BODY = '"Saira Condensed", "Arial Narrow", "Segoe UI", sans-serif';
export const FONT_DISPLAY = '"Unbounded", "Arial Black", "Segoe UI", sans-serif';

export class Hud {
  constructor(game) {
    this.g = game;
    this.beads = []; this.beadFade = 0; this.moveName = ''; this.nameT = 0; this.namePerfect = false;
    this.hpShown = 1; this.toast = null; this.cowriePop = 0;
  }
  onMove(m, opts) {
    if (opts.root) this.beads.length = 0;
    this.beads.push({ kind: opts.pause ? 'pause' : 'tap', perfect: !!opts.perfect, t: 0 });
    if (this.beads.length > 7) this.beads.shift();
    this.beadFade = 1.4;
    if (m.big || opts.perfect) { this.moveName = m.name; this.nameT = 1.2; this.namePerfect = !!opts.perfect; }
  }
  onComboEnd() { this.beadFade = Math.min(this.beadFade, 0.5); }
  say(text, sub = '', life = 2.6) { this.toast = { text, sub, life, max: life }; }
  // a few words beside the score when it changes for a reason worth saying (points lost to a fall, a bonus)
  note(text, col) { this.scoreNote = { text, col, t: 0 }; }

  update(dt) {
    for (const b of this.beads) b.t += dt;
    this.beadFade = Math.max(0, this.beadFade - dt);
    if (this.beadFade <= 0) this.beads.length = 0;
    this.nameT = Math.max(0, this.nameT - dt);
    const p = this.g.player;
    this.hpShown = lerp(this.hpShown, p.hp / p.maxHp, 1 - Math.exp(-8 * dt));
    this.cowriePop = Math.max(0, this.cowriePop - dt * 4);
    if (this.toast) { this.toast.life -= dt; if (this.toast.life <= 0) this.toast = null; }
    if (this.banked) { this.banked.t += dt; if (this.banked.t > 3.4) this.banked = null; }
    if (this.scoreNote) { this.scoreNote.t += dt; if (this.scoreNote.t > 3) this.scoreNote = null; }
  }

  draw(ctx, L) {
    const g = this.g, p = g.player, play = L.play;
    const u = L.touch ? clamp(play.h / 290, 0.96, 1.3) : clamp(play.h / 420, 0.72, 1.25); // ui scale; never under 11px text on a phone
    ctx.save();
    // ---- health
    const x = 14 * u + L.safeL, y = 12 * u, w = Math.min(250 * u, play.w * 0.3), h = 13 * u;
    ctx.fillStyle = 'rgba(12,8,20,0.72)';
    roundRect(ctx, x - 3, y - 3, w + 6, h + 6, 5); ctx.fill();
    const frac = clamp(p.hp / p.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#7a2a34'; ctx.fillRect(x, y, w * clamp(this.hpShown, 0, 1), h);
    if (p.rally > 0) { ctx.fillStyle = '#f0a04a'; ctx.fillRect(x + w * frac, y, w * clamp(p.rally / p.maxHp, 0, 1 - frac), h); }
    const hg = ctx.createLinearGradient(0, y, 0, y + h);
    hg.addColorStop(0, '#ff7a5c'); hg.addColorStop(1, '#e23a4e');
    ctx.fillStyle = hg; ctx.fillRect(x, y, w * frac, h);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x, y, w * frac, h * 0.3);
    if (frac < 0.34 && !p.dead) { // low: the bar beats, ringed in red
      const beat = heartbeat(g.time);
      ctx.fillStyle = `rgba(255,255,255,${0.35 * beat})`; ctx.fillRect(x, y, w * frac, h);
      ctx.lineWidth = 2 + 2 * beat; ctx.strokeStyle = `rgba(255,70,80,${0.55 + 0.45 * beat})`; roundRect(ctx, x - 4, y - 4, w + 8, h + 8, 6); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(12,8,20,0.55)';
    for (let i = 1; i < 10; i++) ctx.fillRect(x + (w * i) / 10 - 0.5, y, 1, h);
    ctx.font = `700 ${Math.round(11 * u)}px ${FONT_BODY}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillStyle = '#fff'; ctx.fillText(`${Math.ceil(p.hp)} / ${p.maxHp}`, x + 5, y + h / 2 + 0.5);
    // ---- breath: the one store the dash and the whirling neck draw on, marked off in dashes
    {
      const sy = y + h + 6 * u, sh = 7 * u, sw = w * 0.74, fr = clamp(p.stamina / p.maxStamina, 0, 1), no = p.stamFlash > 0 && Math.sin(g.time * 42) > 0;
      ctx.fillStyle = 'rgba(12,8,20,0.72)'; roundRect(ctx, x - 3, sy - 2.5, sw + 6, sh + 5, 3.5); ctx.fill();
      ctx.fillStyle = no ? 'rgba(255,90,90,0.5)' : 'rgba(255,255,255,0.08)'; ctx.fillRect(x, sy, sw, sh);
      ctx.fillStyle = p.stamina < PLAYER.dashCost ? '#e0a040' : '#58e6d4'; ctx.fillRect(x, sy, sw * fr, sh);
      ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(x, sy, sw * fr, sh * 0.34);
      ctx.fillStyle = 'rgba(12,8,20,0.7)'; for (let c = PLAYER.dashCost; c < p.maxStamina - 1; c += PLAYER.dashCost) ctx.fillRect(x + (sw * c) / p.maxStamina - 0.5, sy, 1.4, sh);
      ctx.font = `700 ${Math.round(9 * u)}px ${FONT_BODY}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = no ? '#ff8a8a' : 'rgba(243,230,207,0.6)'; ctx.fillText('STAMINA', x + sw + 8 * u, sy + sh / 2 + 0.5);
    }
    // ---- calabash charges, on a dark pill of their own, so that no lamp or window behind can pass for one
    const hurt = p.flasks > 0 && p.hp < p.maxHp * 0.5 && !p.dead, pulse = hurt ? 0.5 + 0.5 * Math.sin(g.time * 7) : 0;
    {
      const hint = L.touch ? 'low: tap HEAL below' : 'heal: drink a calabash';
      ctx.font = `700 ${Math.round(12 * u)}px ${FONT_BODY}`;
      const pw = p.maxFlasks * 20 * u + 8 * u + (L.touch ? 0 : 25 * u) + (hurt ? ctx.measureText(hint).width + 12 * u : 0);
      ctx.fillStyle = 'rgba(12,8,20,0.66)'; roundRect(ctx, x + w + 6 * u, y - 4 * u, pw, h + 8 * u, (h + 8 * u) / 2); ctx.fill();
    }
    for (let i = 0; i < p.maxFlasks; i++) drawCalabash(ctx, x + w + 18 * u + i * 20 * u, y + h / 2, 8 * u, i < p.flasks);
    if (!L.touch) {
      // on a keyboard the calabash wears its key, and says so out loud when a drink is due
      const kx = x + w + 18 * u + p.maxFlasks * 20 * u - 2 * u, kw = keycap(ctx, kx, y + h / 2, 'C', u, pulse);
      if (hurt) { ctx.font = `700 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffd27a'; ctx.fillText('heal: drink a calabash', kx + kw + 7 * u, y + h / 2 + 0.5); }
    } else if (hurt) { ctx.font = `700 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffd27a'; ctx.globalAlpha = 0.78 + 0.22 * pulse; ctx.fillText('low: tap HEAL below', x + w + 18 * u + p.maxFlasks * 20 * u, y + h / 2 + 0.5); ctx.globalAlpha = 1; }
    // ---- currency
    ctx.textAlign = 'right';
    const cx = play.w - 54 * u - L.safeR, cy = y + h / 2;
    const pop = 1 + this.cowriePop * 0.25;
    ctx.font = `700 ${Math.round(17 * u * pop)}px ${FONT_BODY}`;
    ctx.fillStyle = 'rgba(12,8,20,0.6)'; const tw = ctx.measureText(String(g.run.cowries)).width;
    roundRect(ctx, cx - tw - 30 * u, cy - 12 * u, tw + 36 * u, 24 * u, 12 * u); ctx.fill();
    ctx.fillStyle = COLORS.gold; ctx.fillText(String(g.run.cowries), cx, cy + 1);
    drawCowrie(ctx, cx - tw - 15 * u, cy, 7 * u);
    if (g.run.seeds > 0) { // seeds, with their own mark: a bright green bead, nothing like a cowrie
      ctx.font = `700 ${Math.round(14 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.seed; const st = `${g.run.seeds} seed${g.run.seeds === 1 ? '' : 's'}`; ctx.fillText(st, cx - tw - 40 * u, cy + 1);
      ctx.beginPath(); ctx.arc(cx - tw - 47 * u - ctx.measureText(st).width, cy, 4 * u, 0, TAU); ctx.fill();
    }
    // ---- boss bar
    if (g.boss && !g.boss.dead && g.boss.state !== 'sleep') { // it is announced when it wakes, not while the district's name is up
      // On a desktop it sits at the foot of the screen, over the masonry, so the top centre stays the hero's own
      // readout (the rhythm just played). On a phone that readout lives between the thumbs, and the bar keeps the top.
      const bw = Math.min(play.w * 0.44, 420 * u), bx = play.w / 2 - bw / 2, byy = L.touch ? 50 * u : play.h - 30 * u, bh = 9 * u, bf = clamp(g.boss.hp / g.boss.maxHp, 0, 1);
      ctx.save(); if (g.boss.state === 'dying') ctx.globalAlpha *= clamp(1 - g.boss.t / 0.45, 0, 1); // it empties with the last blow, then goes
      ctx.font = `800 ${Math.round(11 * u)}px ${FONT_DISPLAY}`; ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(12,8,20,0.7)'; ctx.strokeText('THE UNDERTAKER', play.w / 2, byy - 11 * u);
      ctx.fillStyle = COLORS.bone; ctx.fillText('THE UNDERTAKER', play.w / 2, byy - 11 * u);
      ctx.fillStyle = 'rgba(12,8,20,0.75)'; roundRect(ctx, bx - 3, byy - 3, bw + 6, bh + 6, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(bx, byy, bw, bh);
      ctx.fillStyle = '#ff3b4e'; ctx.fillRect(bx, byy, bw * bf, bh);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(bx, byy, bw * bf, bh * 0.34);
      ctx.fillStyle = 'rgba(12,8,20,0.6)'; ctx.fillRect(bx + bw * 0.5 - 0.5, byy, 1, bh); // the mark where it changes its mind
      ctx.restore();
      ctx.textAlign = 'right';
    }
    // ---- the keys, along the foot of the picture on a desktop: bright for the first half minute, then quiet
    if (!L.touch && g.state === 'play') {
      const bossUp = g.boss && !g.boss.dead && g.boss.state !== 'sleep';
      keyRow(ctx, 20 * u + L.safeL, play.h - (bossUp ? 62 : 20) * u, controlList(g), u * 0.95, clamp(1.6 - (g.run.time - 26) / 6, 0.5, 1), true);
    }
    // ---- pause button (always there for touch, small for mouse)
    {
      const bs = 30 * u, bx = play.w - bs - 10 * u - L.safeR, byy = 8 * u;
      g.regions.push({ x: bx - 6, y: byy - 6, w: bs + 12, h: bs + 12, fn: () => g.pause() });
      ctx.fillStyle = 'rgba(12,8,20,0.6)'; roundRect(ctx, bx, byy, bs, bs, 8 * u); ctx.fill();
      ctx.fillStyle = 'rgba(243,230,207,0.85)'; ctx.fillRect(bx + bs * 0.32, byy + bs * 0.28, bs * 0.12, bs * 0.44); ctx.fillRect(bx + bs * 0.56, byy + bs * 0.28, bs * 0.12, bs * 0.44);
    }
    // ---- combo beads and move name
    // the rhythm you just played: between the thumbs on a phone, top centre on a desktop
    const bx = play.w / 2, by = L.touch ? play.h + L.deckH * 0.36 : 30 * u;
    this.drawBeads(ctx, bx, by, u);
    // ---- the score, and the string of blows: how many, what each is worth now, how long before it lapses
    this.comboPop = Math.max(0, (this.comboPop || 0) - 0.08); this.scorePop = Math.max(0, (this.scorePop || 0) - 0.06);
    const rx = play.w - 14 * u - L.safeR;
    if (!g.run.practice && (g.run.score > 0 || p.comboCount > 1)) {
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      const st = g.run.score.toLocaleString('en-US'); ctx.font = `700 ${Math.round(13 * u)}px ${FONT_BODY}`; const sw2 = ctx.measureText(st).width;
      ctx.fillStyle = 'rgba(12,8,20,0.6)'; roundRect(ctx, rx - sw2 - 52 * u, 38 * u, sw2 + 60 * u, 19 * u, 9.5 * u); ctx.fill();
      ctx.fillStyle = this.scorePop > 0.5 ? '#fff6dd' : COLORS.bone; ctx.fillText(st, rx - 8 * u, 48 * u);
      ctx.font = `600 ${Math.round(9.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.62)'; ctx.fillText('SCORE', rx - sw2 - 15 * u, 48.5 * u);
      if (this.scoreNote) { // to the left of the score, on a plate of its own
        const n = this.scoreNote, a = clamp(n.t / 0.15, 0, 1) * clamp((3 - n.t) / 0.5, 0, 1), nx = rx - sw2 - 58 * u;
        ctx.globalAlpha = a; ctx.font = `700 ${Math.round(11.5 * u)}px ${FONT_BODY}`; const nw = ctx.measureText(n.text).width;
        ctx.fillStyle = 'rgba(12,8,20,0.72)'; roundRect(ctx, nx - nw - 16 * u, 38 * u, nw + 16 * u, 19 * u, 9.5 * u); ctx.fill();
        ctx.fillStyle = n.col; ctx.fillText(n.text, nx - 8 * u, 48.5 * u); ctx.globalAlpha = 1;
      } else if (g.run.stagePts > 0 && !g.run.cycleDone) { // what this stage has earned and its gate has not banked yet
        const rt = g.run.stagePts.toLocaleString('en-US'), nx = rx - sw2 - 58 * u;
        ctx.font = `700 ${Math.round(12 * u)}px ${FONT_BODY}`; const rw = ctx.measureText(rt).width;
        ctx.font = `600 ${Math.round(9.5 * u)}px ${FONT_BODY}`; const lw = ctx.measureText('AT RISK').width;
        ctx.fillStyle = 'rgba(12,8,20,0.6)'; roundRect(ctx, nx - rw - lw - 24 * u, 38 * u, rw + lw + 24 * u, 19 * u, 9.5 * u); ctx.fill();
        ctx.fillStyle = 'rgba(255,176,114,0.9)'; ctx.fillText('AT RISK', nx - rw - 15 * u, 48.5 * u);
        ctx.font = `700 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.fillStyle = '#ffd2a8'; ctx.fillText(rt, nx - 8 * u, 48 * u);
      }
    }
    if (p.comboCount > 1) {
      const n = p.comboCount, mult = g.comboMult(n), k = clamp(p.comboTimer / 2.4, 0, 1), sc = 1 + this.comboPop * 0.28, hot = mult >= 4 ? '#ff6a5a' : mult >= 2.5 ? '#ff9a4a' : COLORS.sun, y0 = 63 * u, bw2 = 96 * u;
      ctx.globalAlpha = clamp(p.comboTimer / 0.3, 0, 1);
      ctx.fillStyle = 'rgba(12,8,20,0.62)'; roundRect(ctx, rx - bw2 - 6 * u, y0 - 2 * u, bw2 + 6 * u, 50 * u, 9 * u); ctx.fill();
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'right';
      ctx.font = `800 ${Math.round(27 * u * sc)}px ${FONT_DISPLAY}`; ctx.fillStyle = hot; ctx.fillText(String(n), rx - 38 * u, y0 + 31 * u);
      ctx.textAlign = 'left';
      ctx.font = `800 ${Math.round(12.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = mult > 1 ? hot : 'rgba(243,230,207,0.55)'; ctx.fillText(`x${mult.toFixed(1)}`, rx - 34 * u, y0 + 17 * u);
      ctx.font = `700 ${Math.round(10 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.bone; ctx.fillText('HITS', rx - 34 * u, y0 + 31 * u);
      // the time it has left
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(rx - bw2, y0 + 38 * u, bw2 - 8 * u, 4 * u);
      ctx.fillStyle = hot; ctx.fillRect(rx - bw2, y0 + 38 * u, (bw2 - 8 * u) * k, 4 * u);
      ctx.globalAlpha = 1; ctx.textAlign = 'right';
    }
    // ---- toast (area name etc.)
    if (this.toast) {
      const t = this.toast, k = Math.min(1, t.life / 0.5, (t.max - t.life) / 0.4);
      ctx.globalAlpha = clamp(k, 0, 1); ctx.textAlign = 'center';
      ctx.font = `800 ${Math.round(26 * u)}px ${FONT_DISPLAY}`; ctx.fillStyle = COLORS.bone;
      const ty = Math.max(play.h * 0.27, 96 * u);
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(12,8,20,0.55)'; ctx.strokeText(t.text, play.w / 2, ty);
      ctx.fillText(t.text, play.w / 2, ty);
      if (t.sub) { ctx.font = `500 ${Math.round(14 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.sun; ctx.strokeText(t.sub, play.w / 2, ty + 24 * u); ctx.fillText(t.sub, play.w / 2, ty + 24 * u); }
      ctx.globalAlpha = 1;
    }
    // ---- a stage banked at its gate: what it earned, with the gate's bonus counted on
    if (this.banked) {
      const b = this.banked, a = clamp(b.t / 0.16, 0, 1) * clamp((3.4 - b.t) / 0.3, 0, 1), k = clamp((b.t - 0.2) / 0.4, 0, 1), ease = 1 - (1 - k) * (1 - k), fmt = (n) => n.toLocaleString('en-US');
      const sub = `${fmt(b.earned)} earned  +  ${fmt(b.bonus)} for reaching the gate`, safe = 'yours now, even if you are felled';
      ctx.font = `500 ${Math.round(12.5 * u)}px ${FONT_BODY}`;
      const pw = Math.min(play.w - 24 * u, Math.max(290 * u, ctx.measureText(sub).width + 48 * u)), ph = 108 * u, px = play.w / 2 - pw / 2, py = Math.max(play.h * 0.17, 62 * u) - (1 - clamp(b.t / 0.16, 0, 1)) * 8 * u;
      ctx.globalAlpha = a;
      roundRect(ctx, px, py, pw, ph, 10 * u); ctx.fillStyle = 'rgba(16,10,24,0.88)'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,196,90,0.75)'; ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.font = `800 ${Math.round(14 * u)}px ${FONT_DISPLAY}`; ctx.fillStyle = COLORS.cyan; ctx.fillText(`${b.name} BANKED`, play.w / 2, py + 25 * u);
      ctx.font = `700 ${Math.round(31 * u)}px ${FONT_BODY}`; ctx.fillStyle = k > 0 && k < 1 ? '#fff6dd' : COLORS.sun; ctx.fillText(fmt(Math.round(b.earned + b.bonus * ease)), play.w / 2, py + 59 * u);
      ctx.font = `500 ${Math.round(12.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.8)'; ctx.fillText(sub, play.w / 2, py + 78 * u);
      ctx.font = `700 ${Math.round(12.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.seed; ctx.fillText(safe.toUpperCase(), play.w / 2, py + 96 * u);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  drawBeads(ctx, cx, cy, u) {
    const n = this.beads.length;
    if (n < 2 && this.nameT <= 0) return; // one tap is not yet a rhythm
    const a = clamp(this.beadFade / 0.4, 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    let total = 0;
    for (const b of this.beads) total += (b.kind === 'pause' ? 30 : 16) * u;
    let x = cx - total / 2;
    ctx.lineCap = 'round';
    // string
    ctx.strokeStyle = 'rgba(243,230,207,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 6 * u, cy); ctx.lineTo(x + total + 6 * u, cy); ctx.stroke();
    for (const b of this.beads) {
      if (b.kind === 'pause') { x += 14 * u; }
      const pop = 1 + Math.max(0, 1 - b.t / 0.14) * 0.7;
      const r = (b.kind === 'pause' ? 6.5 : 4.6) * u * pop;
      ctx.beginPath(); ctx.arc(x + 8 * u, cy, r, 0, TAU);
      ctx.fillStyle = b.perfect ? COLORS.cyan : b.kind === 'pause' ? COLORS.sun : COLORS.bone; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(12,8,20,0.8)'; ctx.stroke();
      x += 16 * u;
    }
    ctx.restore();
    if (this.nameT > 0) {
      const k = clamp(this.nameT / 0.3, 0, 1);
      ctx.save(); ctx.globalAlpha = k; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(13 * u)}px ${FONT_DISPLAY}`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(12,8,20,0.8)'; ctx.strokeText(this.moveName.toUpperCase(), cx, cy + 20 * u);
      ctx.fillStyle = this.namePerfect ? COLORS.cyan : COLORS.sun; ctx.fillText(this.moveName.toUpperCase(), cx, cy + 20 * u);
      ctx.restore();
    }
  }

  // The thumb deck: a strip below the playfield so thumbs never cover the action.
  drawDeck(ctx, L, input, bare) {
    const { play, deckH } = L;
    if (!deckH || bare) return;
    const y0 = play.h, W = play.w;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + deckH);
    g.addColorStop(0, '#1d1226'); g.addColorStop(1, '#0d0914');
    ctx.fillStyle = g; ctx.fillRect(0, y0, W, deckH);
    // woven band along the top edge
    ctx.fillStyle = '#3a2338'; ctx.fillRect(0, y0, W, 5);
    ctx.fillStyle = COLORS.clay;
    for (let x = 0; x < W; x += 14) { ctx.beginPath(); ctx.moveTo(x, y0 + 5); ctx.lineTo(x + 7, y0); ctx.lineTo(x + 14, y0 + 5); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,196,90,0.5)'; ctx.fillRect(0, y0 + 5, W, 1);
    const R = input.stickRadius;
    // stick
    const s = input.stick;
    const hx = L.safeL + Math.max(R + 26, W * 0.13), hy = y0 + deckH * 0.47;
    const bx = s.active ? s.ox : hx, by = s.active ? clamp(s.oy, y0 + R * 0.5, y0 + deckH - R * 0.3) : hy;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(bx, by, R, 0, TAU); ctx.fillStyle = 'rgba(243,230,207,0.05)'; ctx.fill(); ctx.strokeStyle = 'rgba(243,230,207,0.28)'; ctx.stroke();
    // direction ticks: up is jump
    ctx.fillStyle = 'rgba(243,230,207,0.4)';
    tri(ctx, bx, by - R - 7, 5, -Math.PI / 2); tri(ctx, bx - R - 9, by, 5, Math.PI); tri(ctx, bx + R + 9, by, 5, 0);
    const kx = bx + s.nx * R, ky = by + s.ny * R;
    ctx.beginPath(); ctx.arc(kx, ky, R * 0.46, 0, TAU);
    const kg = ctx.createRadialGradient(kx - 4, ky - 5, 2, kx, ky, R * 0.46);
    kg.addColorStop(0, '#f3e6cf'); kg.addColorStop(1, '#b89a78');
    ctx.fillStyle = kg; ctx.globalAlpha = s.active ? 0.95 : 0.55; ctx.fill(); ctx.globalAlpha = 1;
    // strike pad
    const px = W - L.safeR - Math.max(R + 30, W * 0.13), py = y0 + deckH * 0.47, pr = R * 1.02;
    const pulse = input.tapPulse;
    ctx.beginPath(); ctx.arc(px, py, pr + pulse * 8, 0, TAU);
    ctx.fillStyle = `rgba(255,196,90,${0.07 + pulse * 0.25})`; ctx.fill();
    ctx.strokeStyle = `rgba(255,196,90,${0.45 + pulse * 0.5})`; ctx.lineWidth = 2 + pulse * 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(px, py, pr * 0.62, 0, TAU); ctx.strokeStyle = 'rgba(255,196,90,0.22)'; ctx.lineWidth = 1.5; ctx.stroke();
    // ossicone glyph
    ctx.strokeStyle = 'rgba(255,220,150,0.85)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px - 6, py + 9); ctx.lineTo(px - 9, py - 8); ctx.moveTo(px + 6, py + 9); ctx.lineTo(px + 9, py - 8); ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,150,0.9)'; ctx.beginPath(); ctx.arc(px - 9, py - 10, 3.6, 0, TAU); ctx.arc(px + 9, py - 10, 3.6, 0, TAU); ctx.fill();
    // charge ring
    const p = this.g.player;
    if (p.state === 'charge') { ctx.beginPath(); ctx.arc(px, py, pr + 5, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(p.chargeT / 0.4, 0, 1)); ctx.strokeStyle = COLORS.cyan; ctx.lineWidth = 3; ctx.stroke(); }
    // drink button sits between the thumbs, nearer the right
    {
      const hr = clamp(deckH * 0.2, 18, 30), hx2 = px - pr - hr - 26, hy2 = y0 + deckH * 0.42;
      this.g.regions.push({ x: hx2 - hr - 8, y: hy2 - hr - 8, w: hr * 2 + 16, h: hr * 2 + 16, fn: () => { input.edges.heal = true; } });
      ctx.beginPath(); ctx.arc(hx2, hy2, hr, 0, TAU); ctx.fillStyle = p.flasks > 0 ? 'rgba(232,161,60,0.16)' : 'rgba(243,230,207,0.04)'; ctx.fill();
      ctx.strokeStyle = p.flasks > 0 ? 'rgba(232,161,60,0.7)' : 'rgba(243,230,207,0.2)'; ctx.lineWidth = 1.5; ctx.stroke();
      drawCalabash(ctx, hx2, hy2 + 1, hr * 0.5, p.flasks > 0);
      ctx.font = `700 ${Math.round(hr * 0.55)}px ${FONT_BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(243,230,207,0.8)'; ctx.fillText(String(p.flasks), hx2 + hr * 0.78, hy2 - hr * 0.72);
      // it says what it is for, and beats when a drink is due
      const due = p.flasks > 0 && p.hp < p.maxHp * 0.5 && !p.dead, beat = 0.5 + 0.5 * Math.sin(this.g.time * 7);
      if (due) { ctx.beginPath(); ctx.arc(hx2, hy2, hr + 3 + 3 * beat, 0, TAU); ctx.strokeStyle = `rgba(255,210,122,${0.35 + 0.5 * beat})`; ctx.lineWidth = 2.5; ctx.stroke(); }
      ctx.font = `700 ${Math.round(clamp(deckH * 0.105, 10, 12))}px ${FONT_BODY}`; ctx.fillStyle = due ? '#ffd27a' : 'rgba(243,230,207,0.62)'; ctx.fillText('HEAL', hx2, hy2 + hr + 9);
    }
    // between the thumbs, when no string is being played: one rhythm from the move list at a time, as a reminder
    if (this.beadFade <= 0 && this.nameT <= 0 && this.g.state === 'play') {
      const known = STRINGS.filter((q) => { const tech = SCHOOL.find((t) => t.name === q.name); return !tech || this.g.hasTech(tech.id); });
      // the guard and the whirl take their turn among the reminders: a phone has no row of key caps to show them
      known.push({ name: 'Guard', hint: 'hold strike, stick back' }); if (this.g.hasTech('heli')) known.push({ name: 'Whirling Neck', hint: 'keep the third flick up held' });
      const T = 5.5, tt = this.g.time / T, i = Math.floor(tt) % known.length, f = tt - Math.floor(tt), sd = known[i];
      const a = Math.min(1, f / 0.1, (1 - f) / 0.1) * 0.5;
      let pw = 0; for (const ch of sd.pattern || '') pw += ch === '.' ? 14 : ch === '-' ? 20 : ch === '_' ? 44 : 15;
      ctx.save(); ctx.globalAlpha = a;
      const cx = W / 2, cy = y0 + deckH * 0.36;
      if (sd.pattern) drawPattern(ctx, cx - pw / 2, cy, sd.pattern, 1);
      else { ctx.font = `500 12px ${FONT_BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = COLORS.sun; ctx.fillText(sd.hint, cx, cy + 1); }
      ctx.font = `700 12px ${FONT_BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = COLORS.bone;
      ctx.fillText(sd.name.toUpperCase(), cx, cy + 20);
      ctx.restore();
    }
    // labels
    ctx.font = `500 ${Math.round(clamp(deckH * 0.115, 12, 14))}px ${FONT_BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(243,230,207,0.62)';
    ctx.fillText('MOVE  \u00b7  FLICK UP TO JUMP', hx, y0 + deckH - 9);
    ctx.fillText('TAP TO STRIKE  \u00b7  SWIPE TO DASH', px, y0 + deckH - 9);
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function tri(ctx, x, y, s, a) { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.6, -s * 0.8); ctx.lineTo(-s * 0.6, s * 0.8); ctx.closePath(); ctx.fill(); ctx.restore(); }

export function drawCowrie(ctx, x, y, r) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.35);
  ctx.beginPath(); ctx.ellipse(0, 0, r * 0.72, r, 0, 0, TAU); ctx.fillStyle = '#fff3d6'; ctx.fill(); ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = Math.max(1, r * 0.16); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -r * 0.72); ctx.quadraticCurveTo(r * 0.22, 0, 0, r * 0.72); ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = Math.max(1, r * 0.2); ctx.stroke();
  ctx.restore();
}
// A key cap with its letter, as on the keyboard. Returns its width.
export function keycap(ctx, x, y, label, u, hot = 0) {
  ctx.save();
  ctx.font = `700 ${Math.round(11.5 * u)}px ${FONT_BODY}`;
  const w = Math.max(17 * u, ctx.measureText(label).width + 9 * u), h = 17 * u;
  roundRect(ctx, x, y - h / 2, w, h, 4 * u);
  ctx.fillStyle = hot > 0 ? `rgba(255,196,90,${0.25 + 0.5 * hot})` : 'rgba(243,230,207,0.12)'; ctx.fill();
  ctx.lineWidth = 1.2; ctx.strokeStyle = hot > 0 ? '#ffd27a' : 'rgba(243,230,207,0.6)'; ctx.stroke();
  ctx.fillStyle = hot > 0.5 ? '#1a0f14' : '#f3e6cf'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + w / 2, y + 0.5);
  ctx.restore();
  return w;
}
// A row of key caps and what they do. Returns its width. Each entry: [keys, label, hot].
export function keyRow(ctx, x, y, list, u, alpha = 1, plate = false) {
  let cx = x;
  ctx.save(); ctx.globalAlpha *= alpha;
  if (plate) { // a dark plate behind the row, so the scene never shows through the lettering
    let w = 0; ctx.font = `700 ${Math.round(11.5 * u)}px ${FONT_BODY}`;
    for (const [keys, label] of list) { for (const k of keys) w += Math.max(17 * u, ctx.measureText(k).width + 9 * u) + 3 * u; ctx.font = `500 ${Math.round(12 * u)}px ${FONT_BODY}`; w += ctx.measureText(label).width + 17 * u; ctx.font = `700 ${Math.round(11.5 * u)}px ${FONT_BODY}`; }
    ctx.fillStyle = 'rgba(12,8,20,0.74)'; roundRect(ctx, x - 8 * u, y - 14 * u, w + 4 * u, 28 * u, 8 * u); ctx.fill();
  }
  for (const [keys, label, hot] of list) {
    for (const k of keys) cx += keycap(ctx, cx, y, k, u, hot || 0) + 3 * u;
    ctx.font = `500 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = hot ? '#ffd27a' : 'rgba(243,230,207,0.82)';
    ctx.fillText(label, cx + 2 * u, y + 0.5); cx += ctx.measureText(label).width + 15 * u;
  }
  ctx.restore();
  return cx - x;
}
export function controlList(g) {
  const list = [[['A', 'D'], 'move'], [['W'], 'jump'], [['J'], 'strike'], [['K'], 'dash'], [['C'], 'heal'], [['hold J'], '+ back: guard']];
  if (g.hasTech('heli')) list.push([['W', 'W', 'hold W'], 'whirl']);
  return list;
}

export function drawCalabash(ctx, x, y, r, full) {
  ctx.save(); ctx.translate(x, y);
  ctx.beginPath(); ctx.arc(0, r * 0.25, r * 0.85, 0, TAU); ctx.arc(0, -r * 0.6, r * 0.45, 0, TAU);
  ctx.fillStyle = full ? '#e8a13c' : 'rgba(243,230,207,0.14)'; ctx.fill();
  ctx.strokeStyle = full ? '#5a2e10' : 'rgba(243,230,207,0.4)'; ctx.lineWidth = 1.4; ctx.stroke();
  if (full) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(-r * 0.3, r * 0.05, r * 0.25, 0, TAU); ctx.fill(); }
  ctx.fillStyle = full ? '#5a2e10' : 'rgba(243,230,207,0.4)'; ctx.fillRect(-r * 0.16, -r * 1.25, r * 0.32, r * 0.28);
  ctx.restore();
}
