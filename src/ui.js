// Full-screen menus: title, pause with the move list, talisman pick, the rest stop, death and victory.
// Drawn on the canvas in CSS pixels; every button registers a hit region and is also reachable by keys.
import { clamp, TAU, rgba } from './util.js';
import { COLORS } from './config.js';
import { FONT_BODY, FONT_DISPLAY, roundRect, drawCowrie, keyRow } from './hud.js';
import { STRINGS, GUARD, MOVES, prepStart } from './moves.js';
import { GiraffeRig } from './rig.js';
import { TEACHINGS, TALISMANS, GRANARY, SCHOOL, techName, applyTeaching, applyTalisman, saveMeta } from './perks.js';

// Rhythm notation: '.' tap, '-' pause, '_' hold, 'v' down, '^' jump.
export function drawPattern(ctx, x, y, pattern, u, col = COLORS.bone) {
  let cx = x;
  ctx.lineCap = 'round';
  for (const ch of pattern) {
    if (ch === '.') { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx + 5 * u, y, 4.4 * u, 0, TAU); ctx.fill(); cx += 14 * u; }
    else if (ch === '-') { ctx.strokeStyle = rgba(COLORS.sun, 0.9); ctx.lineWidth = 2 * u; ctx.setLineDash([2.5 * u, 3.5 * u]); ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(cx + 16 * u, y); ctx.stroke(); ctx.setLineDash([]); cx += 20 * u; }
    else if (ch === '_') { ctx.strokeStyle = COLORS.cyan; ctx.lineWidth = 8.8 * u; ctx.beginPath(); ctx.moveTo(cx + 4.4 * u, y); ctx.lineTo(cx + 34 * u, y); ctx.stroke(); cx += 44 * u; }
    else if (ch === 'v' || ch === '^') { const d = ch === 'v' ? 1 : -1; ctx.fillStyle = COLORS.sun; ctx.beginPath(); ctx.moveTo(cx + 5 * u, y + d * 5.5 * u); ctx.lineTo(cx, y - d * 3.5 * u); ctx.lineTo(cx + 10 * u, y - d * 3.5 * u); ctx.closePath(); ctx.fill(); cx += 15 * u; }
  }
  return cx - x;
}

function wrapText(ctx, text, x, y, maxW, lh, align = 'left') {
  const words = text.split(' '); let line = '', yy = y;
  ctx.textAlign = align;
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, yy); line = w; yy += lh; } else line = t; }
  if (line) ctx.fillText(line, x, yy);
  return yy + lh;
}

export class Menus {
  constructor(game) { this.g = game; this.kind = null; this.sel = 0; this.items = []; this.t = 0; this.data = {}; this.prevX = 0; this.prevY = 0; }
  get open() { return !!this.kind; }
  show(kind, data = {}) { this.kind = kind; this.data = data; this.sel = data.sel || 0; this.t = 0; this.items = []; }
  close() { this.kind = null; this.items = []; }

  update(dt, input) {
    this.t += dt;
    if (this.kind === 'title') this.stepHero(dt);
    const e = input.edges, n = this.items.length;
    const mx = input.moveX, my = input.moveY;
    let d = 0; const px0 = this.prevX;
    if (mx && mx !== this.prevX) d = mx; else if (my && my !== this.prevY && !e.jump) d = my;
    if (e.jump && my < 0 && this.prevY >= 0) d = -1;
    this.prevX = mx; this.prevY = my;
    if (n && d) {
      const dx = mx && mx !== px0 ? mx : 0, dy = dx ? 0 : d, cur = this.items[this.sel];
      let best = -1, bs = 1e9;
      if (cur) {
        const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2;
        for (let i = 0; i < n; i++) {
          const it = this.items[i]; if (i === this.sel || it.disabled) continue;
          const ox = it.x + it.w / 2 - cx, oy = it.y + it.h / 2 - cy, along = dx ? ox * dx : oy * dy, across = Math.abs(dx ? oy : ox);
          if (along < 4) continue;
          const sc = along + across * 2.6; if (sc < bs) { bs = sc; best = i; }
        }
      }
      if (best < 0) { let k = this.sel; for (let i = 0; i < n; i++) { k = (k + d + n) % n; if (!this.items[k].disabled) break; } best = k; }
      this.sel = best; this.data.focus = null; this.g.sfx('tick');
    }
    if (this.t > 0.25 && (e.confirm || e.attack && !input.touchMode && input.atk.active === false) && n && this.items[this.sel] && !this.items[this.sel].disabled) this.items[this.sel].fn();
    if (e.pause && this.kind === 'pause') this.g.resume();
    if (this.kind === 'rest' && this.data.confirm) { this.data.confirmT = (this.data.confirmT || 0) + dt; if (e.pause) { this.data.confirm = false; this.sel = this.data.selBack || 0; this.g.sfx('tick'); } }
    if (this.kind === 'title' && this.t > 0.35 && !input.touchMode && (e.jump || e.attack || e.confirm)) this.g.begin();
  }

  // ---- shared widgets
  button(ctx, x, y, w, h, label, fn, o = {}) {
    const idx = this.items.length, sel = idx === this.sel && !this.g.input.touchMode;
    this.items.push({ x, y, w, h, fn, disabled: !!o.disabled });
    if (!o.disabled) this.g.regions.push({ x, y, w, h, fn: () => { this.sel = idx; fn(); } });
    const u = this.u;
    roundRect(ctx, x, y, w, h, 8 * u);
    const solid = !o.disabled && (sel || o.primary); // the main action is always a solid plate
    ctx.fillStyle = o.disabled ? 'rgba(243,230,207,0.05)' : solid ? COLORS.sun : 'rgba(243,230,207,0.08)'; ctx.fill();
    ctx.lineWidth = sel && o.primary ? 3 : 1.5; ctx.strokeStyle = o.disabled ? 'rgba(243,230,207,0.15)' : sel && o.primary ? '#fff6dd' : solid ? COLORS.sun : 'rgba(243,230,207,0.4)'; ctx.stroke();
    ctx.font = `700 ${Math.round((o.size || 15) * u)}px ${FONT_BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = o.disabled ? 'rgba(243,230,207,0.42)' : solid ? COLORS.ink : COLORS.bone;
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    return idx;
  }
  card(ctx, x, y, w, h, title, sub, text, fn, o = {}) {
    const idx = this.items.length, sel = idx === this.sel && !this.g.input.touchMode, u = this.u;
    this.items.push({ x, y, w, h, fn, disabled: !!o.disabled });
    if (!o.disabled) this.g.regions.push({ x, y, w, h, fn: () => { this.sel = idx; fn(); } });
    const lift = 0;
    roundRect(ctx, x, y + lift, w, h, 10 * u);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, o.disabled ? 'rgba(40,26,50,0.7)' : 'rgba(62,36,66,0.96)'); g.addColorStop(1, 'rgba(30,18,40,0.96)');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = sel ? 2.5 : 1.5; ctx.strokeStyle = o.disabled ? 'rgba(243,230,207,0.15)' : sel ? COLORS.sun : rgba(o.color || COLORS.bone, 0.45); ctx.stroke();
    // band of triangles across the top, in the card's colour
    ctx.save(); roundRect(ctx, x, y + lift, w, h, 10 * u); ctx.clip();
    ctx.fillStyle = rgba(o.color || COLORS.clay, o.disabled ? 0.42 : 0.85); ctx.fillRect(x, y + lift, w, 7 * u);
    ctx.fillStyle = 'rgba(13,10,20,0.6)'; for (let i = 0; i < w / (10 * u) + 1; i++) { ctx.beginPath(); ctx.moveTo(x + i * 10 * u, y + lift + 7 * u); ctx.lineTo(x + i * 10 * u + 5 * u, y + lift + 1 * u); ctx.lineTo(x + i * 10 * u + 10 * u, y + lift + 7 * u); ctx.fill(); }
    ctx.restore();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = `700 ${Math.round(18 * u)}px ${FONT_BODY}`; ctx.fillStyle = o.disabled ? 'rgba(243,230,207,0.64)' : COLORS.bone;
    let ty = wrapText(ctx, title.toUpperCase(), x + 14 * u, y + lift + 33 * u, w - 28 * u, 19 * u);
    if (sub) { ctx.font = `500 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.fillStyle = rgba(o.color || COLORS.sun, 0.95); ctx.fillText(sub.toUpperCase(), x + 14 * u, ty); ty += 18 * u; }
    ctx.font = `500 ${Math.round(14.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = o.disabled ? 'rgba(243,230,207,0.6)' : 'rgba(243,230,207,0.86)';
    wrapText(ctx, text, x + 14 * u, ty + 4 * u, w - 28 * u, 18 * u);
    if (o.foot) { ctx.font = `700 ${Math.round(13 * u)}px ${FONT_BODY}`; ctx.fillStyle = o.footCol || COLORS.gold; ctx.textAlign = 'right'; ctx.fillText(o.foot, x + w - 14 * u, y + lift + h - 12 * u); }
    return idx;
  }
  heading(ctx, text, sub, y, col = COLORS.bone) {
    const { play } = this.g.L, u = this.u;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = `800 ${Math.round(30 * u)}px ${FONT_DISPLAY}`; ctx.fillStyle = col; ctx.fillText(text, play.w / 2, y);
    if (sub) { ctx.font = `500 ${Math.round(16 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.sun; ctx.fillText(sub, play.w / 2, y + 24 * u); }
  }
  // On a phone the strip under the playfield is already dark, so the veil goes nearly solid to hide the join.
  veil(ctx, a) { const { w, h, deckH } = this.g.L; if (deckH) a = Math.min(1, a * 1.06); ctx.fillStyle = `rgba(13,10,20,${a})`; ctx.fillRect(0, 0, w, h); }

  draw(ctx) {
    if (!this.kind) return;
    const g = this.g, L = g.L;
    this.u = clamp(Math.min(L.h / 400, L.w / 820), 0.62, 1.5);
    this.items = [];
    ctx.save();
    this[this.kind](ctx);
    ctx.restore();
    if (this.sel >= this.items.length) this.sel = 0;
  }

  // ---- screens
  // The title's hero: a large giraffe that idles and, every few seconds, runs through a string.
  stepHero(dt) {
    if (!this.hero) { this.hero = { rig: new GiraffeRig(), p: { x: 0, y: 0, facing: -1, vx: 0, vy: 0, grounded: true, state: 'idle', move: null, moveT: 0, moveStart: { ...GUARD }, aim: 0, stance: { a: 31, az: 0, r: 0.99, hp: -40, bx: -5, by: 0, pitch: -5, crouch: 0.4 } }, t: 1.6, plan: null, k: 0, n: 0 }; }
    const H = this.hero, p = H.p;
    H.t -= dt;
    const KATA = [[['jab1', 0.15], ['jab2', 0.52], ['wheel', 0.5]], [['jab1', 0.46], ['sweep', 0.6], ['hammer2', 0.5]], [['jab1', 0.15], ['jab2', 0.15], ['jab3', 0.17], ['hammer', 0.52]]];
    if (!p.move && H.t <= 0) { H.plan = KATA[H.n++ % KATA.length]; H.k = 0; p.state = 'attack'; p.move = MOVES[H.plan[0][0]]; p.moveT = 0; p.moveStart = prepStart(p.move, { ...H.rig.pose }); }
    if (p.move) {
      p.moveT += dt;
      if (p.moveT >= H.plan[H.k][1]) {
        H.k++;
        if (H.k >= H.plan.length) { p.move = null; p.state = 'idle'; H.rig.normalizeAz(); H.t = 2.6 + Math.random() * 1.2; }
        else { H.rig.normalizeAz(); p.move = MOVES[H.plan[H.k][0]]; p.moveT = 0; p.moveStart = prepStart(p.move, { ...H.rig.pose }); }
      }
    }
    H.rig.pal = this.g.player.rig.pal;
    H.rig.update(dt, p);
  }

  title(ctx) {
    const g = this.g, { w, h } = g.L, u = this.u;
    // The street behind is dimmed, and the large giraffe on the right is modelled, inside the 3D picture
    // (see Actors3D.title): this layer only carries the words.
    const x0 = Math.max(18 * u, w * 0.065), colW = w * 0.56;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    let fs = 46 * u; ctx.font = `800 ${Math.round(fs)}px ${FONT_DISPLAY}`;
    const lines = ['TALLER', 'THAN TREES'];
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (widest > colW) { fs *= colW / widest; ctx.font = `800 ${Math.round(fs)}px ${FONT_DISPLAY}`; }
    let y = h * 0.26;
    for (const l of lines) {
      ctx.fillStyle = 'rgba(13,10,20,0.65)'; ctx.fillText(l, x0 + 3, y + 4);
      const tg = ctx.createLinearGradient(0, y - fs * 0.8, 0, y); tg.addColorStop(0, '#fff1cf'); tg.addColorStop(1, '#ffb15e');
      ctx.fillStyle = tg; ctx.fillText(l, x0, y);
      y += fs * 1.02;
    }
    y -= fs * 0.5;
    { // a soft dark band behind the words, so no line of the street behind can pass for an underline
      const bx0 = x0 - 14 * u, bx1 = Math.min(w, x0 + colW + 70 * u), gb = ctx.createLinearGradient(bx0, 0, bx1, 0);
      gb.addColorStop(0, 'rgba(14,9,22,0.74)'); gb.addColorStop(0.7, 'rgba(14,9,22,0.66)'); gb.addColorStop(1, 'rgba(14,9,22,0)');
      ctx.fillStyle = gb; roundRect(ctx, bx0, y - 19 * u, bx1 - bx0, 78 * u, 10 * u); ctx.fill();
    }
    ctx.font = `500 ${Math.round(15 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.cyan;
    ctx.fillText('T H E   W A Y   O F   T H E   N E C K - S T A F F', x0 + 2, y);
    ctx.font = `500 ${Math.round(15 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.86)';
    y += 30 * u; ctx.fillText('The Harvest machines have come for the last of the tall ones.', x0 + 2, y);
    y += 20 * u; ctx.fillText('Your neck is the staff. Your head is the hammer. Strike in rhythm.', x0 + 2, y);
    const bw = 220 * u, bh = 46 * u;
    g.regions.push({ x: 0, y: 0, w, h, fn: () => g.begin() }); // a tap anywhere starts the game
    y += 22 * u;
    this.button(ctx, x0, y, bw, bh, g.L.touch ? 'TAP TO BEGIN' : 'BEGIN', () => g.begin(), { primary: true, size: 18 });
    this.button(ctx, x0 + bw + 12 * u, y, bw * 0.9, bh, 'PRACTICE THE BOSS', () => g.practice(), { size: 14 }); // straight to the arena; nothing is kept
    ctx.globalAlpha = 0.82 + 0.12 * Math.sin(this.t * 3);
    ctx.font = `500 ${Math.round(14 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.bone; ctx.textAlign = 'left';
    if (g.L.touch) ctx.fillText('left thumb moves and jumps, right thumb strikes', x0 + 2, y + bh + 22 * u);
    else { // the keys, drawn as keys
      keyRow(ctx, x0 + 8 * u, y + bh + 28 * u, [[['A', 'D'], 'move'], [['W'], 'jump'], [['J'], 'strike'], [['K'], 'dash']], u, 1, true);
      keyRow(ctx, x0 + 8 * u, y + bh + 60 * u, [[['C'], 'heal'], [['hold J'], '+ back: guard'], [['Esc'], 'pause']], u, 1, true);
    }
    ctx.globalAlpha = 1;
    if (g.meta.best > 0 || g.meta.seeds > 0) { ctx.fillStyle = 'rgba(243,230,207,0.6)'; ctx.fillText(`furthest: district ${g.meta.best + 1}     seeds in the granary: ${g.meta.seeds}`, x0 + 2, h - 14 * u); }
  }

  pause(ctx) {
    const g = this.g, { w, h } = g.L, u = this.u;
    this.veil(ctx, 0.92);
    const colW = Math.min(w * 0.36, 280 * u), lx = Math.max(18 * u, w * 0.06), top = Math.max(26 * u, h * 0.1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = `800 ${Math.round(26 * u)}px ${FONT_DISPLAY}`; ctx.fillStyle = COLORS.bone; ctx.fillText('PAUSED', lx, top + 22 * u);
    const bh = 40 * u; let by = top + 44 * u;
    this.button(ctx, lx, by, colW, bh, 'RESUME', () => g.resume(), { primary: true }); by += bh + 10 * u;
    this.button(ctx, lx, by, colW, bh, g.audio && g.audio.muted ? 'SOUND: OFF' : 'SOUND: ON', () => g.toggleMute()); by += bh + 10 * u;
    this.button(ctx, lx, by, colW, bh, 'SCREEN SHAKE: ' + ['FULL', 'GENTLE', 'OFF'][g.meta.shake || 0], () => g.toggleShake()); by += bh + 10 * u;
    // (only where it means something: a screen that can refresh 120 times a second or more)
    if (g.fastHz() >= 95) { const hz = g.fastHz(); this.button(ctx, lx, by, colW, bh, 'FRAME RATE: ' + (g.fullRate() ? hz : Math.round(hz / 2)), () => g.toggleRate()); by += bh + 10 * u; }
    this.button(ctx, lx, by, colW, bh, 'ABANDON RUN', () => g.abandon()); by += bh + 18 * u;
    const p = g.player;
    ctx.font = `500 ${Math.round(13 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.7)';
    const owned = TEACHINGS.filter((t) => p.perks[t.id]).map((t) => t.name);
    let ky = by + 6 * u;
    if (owned.length) ky = wrapText(ctx, 'Teachings: ' + owned.join(', '), lx, ky, colW, 16 * u) + 2 * u;
    if (!g.L.touch && ky < h - 62 * u) { // the keys
      keyRow(ctx, lx, ky + 4 * u, [[['A', 'D'], 'move'], [['W'], 'jump'], [['J'], 'strike']], u * 0.92);
      keyRow(ctx, lx, ky + 26 * u, [[['K'], 'dash'], [['C'], 'heal'], [['hold J'], '+ back: guard']], u * 0.92);
      if (g.hasTech('heli')) keyRow(ctx, lx, ky + 48 * u, [[['W', 'W', 'hold W'], 'whirling neck']], u * 0.92);
    } else if (g.L.touch && ky < h - 40 * u) { ctx.textAlign = 'left'; ctx.fillText('Guard: hold strike, stick back.', lx, ky + 8 * u); if (g.hasTech('heli')) ctx.fillText('Whirl: flick up three times and keep the third held.', lx, ky + 26 * u); }
    // move list
    const mx = lx + colW + Math.max(24 * u, w * 0.05), mw = w - mx - Math.max(16 * u, w * 0.04);
    ctx.font = `800 ${Math.round(14 * u)}px ${FONT_DISPLAY}`; ctx.fillStyle = COLORS.sun; ctx.textAlign = 'left';
    ctx.fillText('THE NECK-STAFF', mx, top + 14 * u);
    ctx.font = `500 ${Math.round(12.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.65)';
    { // every sign in the list, named, with the key that plays them
      const items = [['.', g.L.touch ? 'tap' : 'tap J'], ['-', 'wait for the glint'], ['_', 'hold'], ['v', 'down'], ['^', 'in the air']]; let lx2 = mx; const ly2 = top + 29 * u;
      for (const [ch, tx2] of items) { const gw = drawPattern(ctx, lx2, ly2, ch, u * 0.66, 'rgba(243,230,207,0.8)'); lx2 += gw + 2 * u; ctx.font = `500 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.7)'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(tx2, lx2, ly2 + 0.5); lx2 += ctx.measureText(tx2).width + 11 * u; }
      ctx.textBaseline = 'alphabetic';
    }
    const rows = STRINGS.concat([{ name: 'The Guard', word: g.L.touch ? 'hold + stick back' : 'hold J + back', note: 'Stops a blow from the front. Raised just in time, it turns the blow back.', short: 'Stops a blow from the front.' }, { name: 'Dust Walker', word: 'jump x 3', note: 'A third jump in the air.' }, { name: 'Whirling Neck', word: g.L.touch ? 'hold the 3rd flick' : 'hold the 3rd jump', note: 'The neck spins like a rotor and lifts you. It cuts what it touches.', short: 'Spins like a rotor and lifts you.' }]);
    const rowH = Math.min(30 * u, (h - top - 60 * u) / rows.length);
    let y = top + 54 * u;
    for (const sdef of rows) {
      const tech = SCHOOL.find((q) => q.name === sdef.name), known = !tech || g.hasTech(tech.id);
      ctx.globalAlpha = known ? 1 : 0.5;
      if (sdef.word) { ctx.font = `600 ${Math.round(11.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.sun; ctx.textAlign = 'left'; ctx.fillText(sdef.word, mx, y); }
      const pw = sdef.pattern ? drawPattern(ctx, mx, y - 4 * u, sdef.pattern, u * 0.9) : 0;
      ctx.font = `700 ${Math.round(14 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.bone; ctx.textAlign = 'left';
      ctx.fillText(sdef.name, mx + 96 * u, y);
      if (mw > 380 * u) {
        ctx.font = `500 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.55)';
        const room = mw - 232 * u; let note = known ? sdef.note : `At the staff school, for ${tech.cost} cowries${tech.needs && !g.hasTech(tech.needs) ? ', after ' + techName(tech.needs) : ''}.`;
        if (!known && ctx.measureText(note).width > room) note = `${tech.cost} cowries${tech.needs && !g.hasTech(tech.needs) ? ', after ' + techName(tech.needs) : ' at the school'}.`;
        else if (ctx.measureText(note).width > room) note = sdef.short || note.split('. ')[0].replace(/\.$/, '') + '.';
        while (note.length > 8 && ctx.measureText(note).width > room) note = note.split(' ').slice(0, -1).join(' ').replace(/[,.]$/, '') + '\u2026';
        ctx.fillText(note, mx + 226 * u, y);
      }
      ctx.globalAlpha = 1;
      y += rowH;
    }
  }

  pick(ctx) { // talisman from a chest
    const g = this.g, { play, h } = g.L, u = this.u;
    this.veil(ctx, 0.88);
    const hy = Math.max(40 * u, (h - 170 * u) / 2 + 8 * u);
    this.heading(ctx, 'A TALISMAN', 'choose what it wakes in you', hy);
    const cw = Math.min(190 * u, (play.w - 60 * u) / 3), ch = 120 * u, gap = 14 * u, x0 = play.w / 2 - (cw * 3 + gap * 2) / 2, y = hy + 46 * u;
    TALISMANS.forEach((t, i) => this.card(ctx, x0 + i * (cw + gap), y, cw, ch, t.name, t.sub, t.text, () => { applyTalisman(g.player, t.id); g.sfx('pick'); g.resume(); }, { color: t.color }));
  }

  // The stop between districts has two halves: the shade (a teaching for this run, and supplies) and the staff
  // school (techniques and abilities, bought once and kept for good).
  rest(ctx) {
    const d = this.data;
    if (!d.confirm) { this.restBody(ctx); return; }
    // leaving cannot be undone, so it is asked first: the stop stays in view behind the question, out of reach
    const keep = this.sel; this.sel = -1; this.restBody(ctx); this.sel = keep;
    this.items.length = 0; this.g.regions.length = 0;
    this.restConfirm(ctx);
  }
  restConfirm(ctx) {
    const g = this.g, { h, w } = g.L, u = this.u, d = this.data;
    const back = () => { d.confirm = false; this.sel = d.selBack || 0; g.sfx('tick'); };
    ctx.fillStyle = 'rgba(13,10,20,0.8)'; ctx.fillRect(0, 0, w, h);
    g.regions.push({ x: 0, y: 0, w, h, fn: back }); // a tap outside the question takes it back
    const c = g.run.cowries, nBuy = SCHOOL.filter((t) => !g.hasTech(t.id) && !(t.needs && !g.hasTech(t.needs)) && c >= t.cost).length;
    const teach = !d.picked && !d.free && d.choices && d.choices.length && c >= (d.price || 0);
    const more = nBuy ? `That still buys ${nBuy === 1 ? 'one technique' : nBuy + ' techniques'} at the school.` : teach ? 'That still buys a teaching in the shade.' : '';
    const go = d.next || 'WALK ON';
    ctx.font = `700 ${Math.round(16 * u)}px ${FONT_BODY}`;
    const bh = 42 * u, bw1 = 124 * u, bw2 = Math.max(150 * u, ctx.measureText(go).width + 40 * u), bg = 14 * u;
    const pw = Math.min(w - 24 * u, Math.max(400 * u, bw1 + bw2 + bg + 56 * u)), ph = (more ? 196 : 176) * u, px = w / 2 - pw / 2, py = Math.max(8 * u, (h - ph) / 2);
    g.regions.push({ x: px, y: py, w: pw, h: ph, fn: () => {} });
    roundRect(ctx, px, py, pw, ph, 12 * u); ctx.fillStyle = 'rgba(42,26,51,0.98)'; ctx.fill(); ctx.lineWidth = 2 * u; ctx.strokeStyle = COLORS.sun; ctx.stroke();
    ctx.save(); roundRect(ctx, px, py, pw, ph, 12 * u); ctx.clip();
    ctx.fillStyle = COLORS.sun; ctx.fillRect(px, py, pw, 8 * u);
    ctx.fillStyle = 'rgba(13,10,20,0.6)'; for (let i = 0; i < pw / (10 * u) + 1; i++) { ctx.beginPath(); ctx.moveTo(px + i * 10 * u, py + 8 * u); ctx.lineTo(px + i * 10 * u + 5 * u, py + 1 * u); ctx.lineTo(px + i * 10 * u + 10 * u, py + 8 * u); ctx.fill(); }
    ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = `800 ${Math.round(21 * u)}px ${FONT_DISPLAY}`; ctx.fillStyle = COLORS.sun; ctx.fillText('READY TO WALK ON?', w / 2, py + 46 * u);
    let ty = py + 74 * u;
    ctx.font = `700 ${Math.round(16 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.gold; const carry = `You carry ${c} ${c === 1 ? 'cowrie' : 'cowries'}.`;
    ctx.fillText(carry, w / 2 + 8 * u, ty); ctx.textBaseline = 'middle'; drawCowrie(ctx, w / 2 - ctx.measureText(carry).width / 2 - 6 * u, ty - 5 * u, 6 * u); ctx.textBaseline = 'alphabetic';
    if (more) { ty += 21 * u; ctx.font = `500 ${Math.round(15.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.bone; ctx.fillText(more, w / 2, ty); }
    ty += 20 * u; ctx.font = `500 ${Math.round(13 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.66)';
    ctx.fillText('Cowries you carry are lost if you fall. What the school teaches is kept.', w / 2, ty);
    const by = py + ph - bh - 16 * u, bx = w / 2 - (bw1 + bw2 + bg) / 2;
    this.button(ctx, bx, by, bw1, bh, 'NOT YET', back, { size: 16 });
    // (a moment must pass before the answer counts, so a second press meant for the button underneath does not walk you out)
    this.button(ctx, bx + bw1 + bg, by, bw2, bh, go, () => { if ((d.confirmT || 0) < 0.4) return; d.confirm = false; g.leaveRest(); }, { primary: true, size: 16 });
  }
  restBody(ctx) {
    const g = this.g, { h, w } = g.L, u = this.u, d = this.data, p = g.player, gap = 14 * u;
    this.veil(ctx, 0.94);
    const top = Math.max(14 * u, (h - 372 * u) / 2);
    // ---- the two tabs
    const tw = Math.min(230 * u, (w - 50 * u) / 2), th = 34 * u, tx0 = w / 2 - tw - 5 * u;
    const tab = (label, id, i) => {
      const on = d.tab === id, x = tx0 + i * (tw + 10 * u), idx = this.items.length, sel = idx === this.sel && !g.input.touchMode;
      this.items.push({ x, y: top, w: tw, h: th, fn: () => { d.tab = id; g.sfx('tick'); } });
      g.regions.push({ x, y: top, w: tw, h: th, fn: () => { this.sel = idx; d.tab = id; g.sfx('tick'); } });
      roundRect(ctx, x, top, tw, th, 8 * u); ctx.fillStyle = on ? 'rgba(255,196,90,0.16)' : 'rgba(243,230,207,0.05)'; ctx.fill();
      ctx.lineWidth = sel ? 2.5 : 1.5; ctx.strokeStyle = sel ? '#fff6dd' : on ? COLORS.sun : 'rgba(243,230,207,0.28)'; ctx.stroke();
      ctx.font = `800 ${Math.round(15 * u)}px ${FONT_DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = on ? COLORS.sun : 'rgba(243,230,207,0.6)';
      ctx.fillText(label, x + tw / 2, top + th / 2 + 1);
    };
    tab('IN THE SHADE', 'shade', 0); tab('THE STAFF SCHOOL', 'school', 1);
    { // the school's tab carries a count of what the purse can buy right now
      const n = SCHOOL.filter((t) => !g.hasTech(t.id) && !(t.needs && !g.hasTech(t.needs)) && g.run.cowries >= t.cost).length;
      if (n && d.tab !== 'school') { // (in words: a bare number on a tab says nothing)
        const lab = `can buy ${n}`; ctx.font = `800 ${Math.round(10.5 * u)}px ${FONT_BODY}`;
        const pw = ctx.measureText(lab).width + 14 * u, ph = 17 * u, bx = tx0 + tw * 2 + 10 * u - pw + 8 * u, by2 = top - ph / 2 - 1 * u, pul = 0.78 + 0.22 * Math.sin(this.t * 5);
        roundRect(ctx, bx, by2, pw, ph, ph / 2); ctx.fillStyle = `rgba(255,196,90,${pul})`; ctx.fill();
        ctx.fillStyle = COLORS.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lab, bx + pw / 2, by2 + ph / 2 + 0.5);
      }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = `500 ${Math.round(15 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.sun;
    const y = top + th + 30 * u;
    let foot;
    if (d.tab === 'school') {
      { // what the signs mean, on one line with the promise
        const ly = top + th + 15 * u, items = [['.', g.L.touch ? 'tap' : 'tap J'], ['-', 'wait for the glint'], ['_', 'hold'], ['v', 'down'], ['^', 'in the air']];
        ctx.font = `500 ${Math.round(13 * u)}px ${FONT_BODY}`;
        const lead = 'yours in every run to come.   ';
        let tot = ctx.measureText(lead).width; for (const [ch, tx2] of items) tot += (ch === '_' ? 34 : ch === '-' ? 16 : 11) * u + ctx.measureText(tx2).width + 16 * u;
        let lx = w / 2 - tot / 2; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = COLORS.sun; ctx.fillText(lead, lx, ly + 0.5); lx += ctx.measureText(lead).width;
        for (const [ch, tx2] of items) { const gw = drawPattern(ctx, lx, ly, ch, u * 0.72, COLORS.bone); lx += gw * 1 + 2 * u; ctx.font = `500 ${Math.round(13 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.75)'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(tx2, lx, ly + 0.5); lx += ctx.measureText(tx2).width + 14 * u; }
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      }
      foot = this.school(ctx, y);
    } else {
      ctx.fillText(d.picked ? 'spend what you carry on this run, or visit the school' : d.free ? 'the boss is down, and the old ones left a teaching here. take one.' : `a teaching can be had here for ${d.price} cowries, or walk on without`, w / 2, top + th + 19 * u);
      const cw = Math.min(210 * u, (w - 60 * u) / 3), ch = 128 * u, x0 = w / 2 - (cw * 3 + gap * 2) / 2;
      const poor = !d.free && g.run.cowries < d.price;
      d.choices.forEach((t, i) => this.card(ctx, x0 + i * (cw + gap), y, cw, ch, t.name, null, t.text, () => { if (d.picked) return; if (!d.free) { if (g.run.cowries < d.price) { g.sfx('deny'); return; } g.run.cowries -= d.price; } d.picked = t.id; applyTeaching(p, t.id); g.sfx('pick'); }, { disabled: (!!d.picked && d.picked !== t.id) || (!d.picked && poor), color: d.picked === t.id ? COLORS.cyan : COLORS.clay, foot: d.picked === t.id ? 'LEARNED' : d.picked ? '' : d.free ? 'FREE' : `${d.price} cowries`, footCol: d.picked === t.id ? COLORS.cyan : COLORS.gold }));
      // supplies for this run
      const sy = y + ch + 16 * u, sw = Math.min(150 * u, (w - 70 * u) / 4), sh = 52 * u, sx0 = w / 2 - (sw * 4 + gap * 3) / 2;
      const buy = (label, cost, fn, i) => {
        const can = g.run.cowries >= cost, x = sx0 + i * (sw + gap);
        this.button(ctx, x, sy, sw, sh, '', () => { if (g.run.cowries < cost) { g.sfx('deny'); return; } g.run.cowries -= cost; fn(); g.sfx('buy'); }, { disabled: !can });
        const hot = this.sel === this.items.length - 1 && !g.input.touchMode;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `700 ${Math.round(14 * u)}px ${FONT_BODY}`; ctx.fillStyle = can ? (hot ? COLORS.ink : COLORS.bone) : 'rgba(243,230,207,0.35)';
        ctx.fillText(label, x + sw / 2, sy + sh * 0.36);
        ctx.fillStyle = can ? (hot ? COLORS.ink : COLORS.gold) : 'rgba(255,209,102,0.35)';
        ctx.fillText(String(cost), x + sw / 2 + 8 * u, sy + sh * 0.7); drawCowrie(ctx, x + sw / 2 - 12 * u, sy + sh * 0.7, 5.5 * u);
      };
      const c = 45 + d.bought * 20;
      buy('Ember bead  +15% damage', c, () => { applyTalisman(p, 'ember'); d.bought++; }, 0);
      buy('Gale bead  +8% speed', c, () => { applyTalisman(p, 'gale'); d.bought++; }, 1);
      buy('Root bead  +20 health', c, () => { applyTalisman(p, 'root'); d.bought++; }, 2);
      buy('Fill the calabash', 25, () => { p.flasks = p.maxFlasks; p.hp = p.maxHp; }, 3);
      foot = sy + sh;
    }
    // ---- what you carry, and the way on
    ctx.textAlign = 'center'; ctx.font = `700 ${Math.round(15 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.gold; ctx.textBaseline = 'middle';
    const carry = `you carry ${g.run.cowries}`;
    ctx.fillText(carry, w / 2 + 8 * u, foot + 17 * u); drawCowrie(ctx, w / 2 - ctx.measureText(carry).width / 2 - 6 * u, foot + 17 * u, 6 * u);
    ctx.font = `700 ${Math.round(17 * u)}px ${FONT_BODY}`;
    // the main button leads through both halves in turn: a teaching, then the school, then the road
    const must = d.free && !d.picked; // a free teaching is not left behind; a bought one is a choice
    const wl = must ? (d.tab === 'school' ? 'FIRST TAKE A TEACHING IN THE SHADE' : 'CHOOSE A TEACHING ABOVE') : d.tab === 'shade' ? 'ON TO THE STAFF SCHOOL' : d.next || 'WALK ON';
    const bw = Math.max(200 * u, ctx.measureText(wl).width + 48 * u), bh = 42 * u;
    const keys = !(g.L.touch || g.input.touchMode); // a keyboard is in use: say which keys work here
    const byb = Math.min(h - bh - (keys ? 22 : 10) * u, foot + 34 * u);
    this.button(ctx, w / 2 - bw / 2, byb, bw, bh, wl, () => { if (must) { g.sfx('deny'); d.tab = 'shade'; return; } if (d.tab === 'shade') { d.tab = 'school'; d.focus = null; g.sfx('tick'); this.sel = 2; return; } d.confirm = true; d.confirmT = 0; d.selBack = this.sel; this.sel = 1; g.sfx('tick'); }, { primary: true, disabled: must && d.tab === 'shade', size: 17 });
    if (keys) { ctx.font = `500 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.5)'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('A D W S to move about      J or Enter to choose      or click', w / 2, byb + bh + 15 * u); }
  }

  // One small picture for an ability that has no rhythm to show.
  glyph(ctx, kind, x, y, u, col) {
    ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2.2 * u; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (kind === 'jump3') { for (let i = 0; i < 3; i++) { const yy = y + (5 - i * 6.5) * u; ctx.globalAlpha = 0.45 + i * 0.27; ctx.beginPath(); ctx.moveTo(x + 2 * u, yy + 3 * u); ctx.lineTo(x + 10 * u, yy - 3 * u); ctx.lineTo(x + 18 * u, yy + 3 * u); ctx.stroke(); } }
    else if (kind === 'rotor') { ctx.beginPath(); ctx.ellipse(x + 13 * u, y - 2 * u, 14 * u, 4.2 * u, 0, 0, TAU); ctx.globalAlpha = 0.5; ctx.stroke(); ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(x + 1 * u, y - 3.5 * u); ctx.lineTo(x + 25 * u, y - 0.5 * u); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + 13 * u, y - 2 * u); ctx.lineTo(x + 13 * u, y + 8 * u); ctx.stroke(); ctx.beginPath(); ctx.arc(x + 13 * u, y - 2 * u, 2.4 * u, 0, TAU); ctx.fill(); }
    ctx.restore();
  }

  school(ctx, y) {
    const g = this.g, { w } = g.L, u = this.u, d = this.data, gap = 8 * u, cols = 4;
    const cw = Math.min(196 * u, (w - 40 * u - gap * (cols - 1)) / cols), ch = 56 * u, x0 = w / 2 - (cw * cols + gap * (cols - 1)) / 2;
    let focus = null;
    SCHOOL.forEach((t, i) => {
      const x = x0 + (i % cols) * (cw + gap), yy = y + Math.floor(i / cols) * (ch + gap), idx = this.items.length;
      const owned = g.hasTech(t.id), locked = !owned && t.needs && !g.hasTech(t.needs), can = !owned && !locked && g.run.cowries >= t.cost;
      const hot = (idx === this.sel && !g.input.touchMode) || d.focus === t.id;
      if (hot) focus = { t, owned, locked, can };
      const act = () => {
        if (this.viaPointer) { d.focus = t.id; g.sfx('tick'); return; } // a tap or click only looks; the button below buys
        if (owned || locked || !can) { g.sfx('deny'); return; }
        if (g.learn(t.id)) { g.sfx('learn'); d.focus = t.id; }
      };
      this.items.push({ x, y: yy, w: cw, h: ch, fn: act });
      g.regions.push({ x, y: yy, w: cw, h: ch, fn: () => { this.sel = idx; this.viaPointer = true; act(); this.viaPointer = false; } });
      roundRect(ctx, x, yy, cw, ch, 8 * u);
      ctx.fillStyle = owned ? 'rgba(63,224,208,0.1)' : locked ? 'rgba(40,26,50,0.6)' : 'rgba(62,36,66,0.96)'; ctx.fill();
      ctx.lineWidth = hot ? 2.5 : 1.5; ctx.strokeStyle = hot ? COLORS.sun : owned ? rgba(COLORS.cyan, 0.34) : locked ? 'rgba(243,230,207,0.14)' : 'rgba(243,230,207,0.4)'; ctx.stroke();
      const ink = owned ? COLORS.bone : locked ? 'rgba(243,230,207,0.38)' : COLORS.bone;
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = `700 ${Math.round(14.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = ink;
      ctx.fillText(t.name, x + 11 * u, yy + 21 * u);
      ctx.save(); if (locked) ctx.globalAlpha = 0.4;
      if (t.pattern) drawPattern(ctx, x + 11 * u, yy + 38 * u, t.pattern, u * 0.72, owned ? '#bff8ee' : COLORS.bone); else this.glyph(ctx, t.glyph, x + 11 * u, yy + 38 * u, u * 0.8, owned ? '#bff8ee' : COLORS.bone);
      ctx.restore();
      ctx.textAlign = 'right'; ctx.font = `700 ${Math.round(13 * u)}px ${FONT_BODY}`;
      if (owned) { ctx.fillStyle = COLORS.cyan; ctx.fillText('LEARNED', x + cw - 10 * u, yy + 42 * u); }
      else if (locked) { // what must come first, and what it will cost when it can be had
        ctx.fillStyle = 'rgba(243,230,207,0.5)'; ctx.font = `500 ${Math.round(11.5 * u)}px ${FONT_BODY}`; ctx.fillText('after ' + techName(t.needs), x + cw - 10 * u, yy + 42 * u);
        ctx.fillStyle = 'rgba(255,209,102,0.5)'; ctx.font = `700 ${Math.round(12 * u)}px ${FONT_BODY}`; const s = String(t.cost); ctx.fillText(s, x + cw - 10 * u, yy + 21 * u); ctx.textBaseline = 'middle'; ctx.save(); ctx.globalAlpha = 0.5; drawCowrie(ctx, x + cw - 15 * u - ctx.measureText(s).width, yy + 17 * u, 4.4 * u); ctx.restore(); ctx.textBaseline = 'alphabetic';
      }
      else { ctx.fillStyle = can ? COLORS.gold : 'rgba(255,209,102,0.4)'; const s = String(t.cost); ctx.fillText(s, x + cw - 10 * u, yy + 42 * u); ctx.textBaseline = 'middle'; drawCowrie(ctx, x + cw - 16 * u - ctx.measureText(s).width, yy + 38 * u, 5 * u); }
    });
    const rows = Math.ceil(SCHOOL.length / cols), gy = y + rows * (ch + gap) - gap;
    // ---- the one in hand: what it does, and the way to learn it
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    if (focus) {
      const { t, owned, locked, can } = focus;
      ctx.font = `500 ${Math.round(14 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.88)';
      let line = t.text; const room = w - 250 * u;
      while (line.length > 12 && ctx.measureText(line).width > room) line = line.split(' ').slice(0, -1).join(' ').replace(/[,.:]$/, '') + '\u2026';
      const bw = 150 * u, bh = 30 * u, tw2 = ctx.measureText(line).width, tot = tw2 + 14 * u + bw, lx = w / 2 - tot / 2;
      ctx.textAlign = 'left'; ctx.fillText(line, lx, gy + 27 * u);
      const label = owned ? 'LEARNED' : locked ? 'LOCKED' : can ? `LEARN  ${t.cost}` : `NEEDS ${t.cost}`;
      this.button(ctx, lx + tw2 + 14 * u, gy + 7 * u, bw, bh, label, () => { if (owned || locked || !can) { g.sfx('deny'); return; } if (g.learn(t.id)) g.sfx('learn'); }, { disabled: owned || locked || !can, primary: can, size: 14 });
    } else {
      ctx.font = `500 ${Math.round(14 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.6)';
      ctx.fillText('choose a technique to see what it does', w / 2, gy + 27 * u);
    }
    return gy + 40 * u;
  }

  dead(ctx) {
    const g = this.g, { w, h } = g.L, u = this.u, m = g.meta;
    const k = clamp(this.t / 0.5, 0, 1);
    this.veil(ctx, 0.92 * k);
    ctx.globalAlpha = k;
    const top = Math.max(28 * u, (h - 292 * u) / 2);
    this.heading(ctx, this.data.win ? 'THE UNDERTAKER FALLS' : 'FELLED', null, top + 10 * u, this.data.win ? COLORS.sun : COLORS.danger);
    ctx.font = `500 ${Math.round(16 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.bone; ctx.textAlign = 'center';
    const r = g.run;
    ctx.fillText(`${r.practice ? 'practice bout, nothing kept' : 'district ' + (r.depth + 1)}   \u00b7   ${r.kills} machine${r.kills === 1 ? '' : 's'} broken   \u00b7   ${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}   \u00b7   best combo ${r.bestCombo} hit${r.bestCombo === 1 ? '' : 's'}`, w / 2, top + 36 * u);
    // the score sits beside the seeds: what this run came to, and the best there has been
    ctx.font = `700 ${Math.round(15 * u)}px ${FONT_BODY}`;
    { const sc = r.practice ? '' : `score ${(r.score || 0).toLocaleString('en-US')}   (best ${Math.max(m.bestScore || 0, r.score || 0).toLocaleString('en-US')})`, sd = `${m.seeds} seeds in the granary`, gap2 = 34 * u;
      const ws = ctx.measureText(sc).width, wd = ctx.measureText(sd).width, tot = ws + (sc ? gap2 : 0) + wd; let lx = w / 2 - tot / 2;
      ctx.textAlign = 'left'; if (sc) { ctx.fillStyle = COLORS.sun; ctx.fillText(sc, lx, top + 60 * u); lx += ws + gap2; }
      ctx.fillStyle = COLORS.seed; ctx.fillText(sd, lx, top + 60 * u); ctx.textAlign = 'center'; }
    const cw = Math.min(190 * u, (w - 70 * u) / 4), ch = 138 * u, gap = 12 * u, x0 = w / 2 - (cw * 4 + gap * 3) / 2, y = top + 76 * u;
    GRANARY.forEach((it, i) => {
      const lv = m.up[it.id] || 0, maxed = lv >= it.max, cost = maxed ? 0 : it.cost[lv], can = !maxed && m.seeds >= cost;
      this.card(ctx, x0 + i * (cw + gap), y, cw, ch, it.name, `${lv} / ${it.max}`, it.text, () => { if (!can) { g.sfx('deny'); return; } m.seeds -= cost; m.up[it.id] = lv + 1; saveMeta(m); g.sfx('buy'); }, { disabled: !can && !maxed ? true : maxed, color: COLORS.seed, foot: maxed ? 'FULL' : `${cost} seeds`, footCol: can ? COLORS.seed : 'rgba(125,255,176,0.66)' });
    });
    const bw = 220 * u, bh = 46 * u;
    const by = Math.min(h - bh - 12 * u, y + ch + 22 * u);
    if (r.practice) {
      // a practice bout: go again, or back to the gate for a real run
      this.button(ctx, w / 2 - bw - 6 * u, by, bw, bh, 'SPAR AGAIN', () => g.restart(false), { primary: true, size: 18 });
      this.button(ctx, w / 2 + 6 * u, by, bw, bh, 'LEAVE THE ARENA', () => g.abandon(), { size: 15 });
      if (!this.selInit) { this.sel = this.items.length - 2; this.selInit = true; }
    } else this.button(ctx, w / 2 - bw / 2, by, bw, bh, this.data.win ? 'WALK ON, DEEPER' : 'RISE AGAIN', () => g.restart(this.data.win), { primary: true, size: 18 });
    if (!this.selInit) { this.sel = this.items.length - 1; this.selInit = true; }
    ctx.globalAlpha = 1;
  }
}
