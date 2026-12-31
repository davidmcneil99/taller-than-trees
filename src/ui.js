// Full-screen menus: title, pause with the move list, talisman pick, the rest stop, death and victory.
// Drawn on the canvas in CSS pixels; every button registers a hit region and is also reachable by keys.
import { clamp, TAU, rgba } from './util.js';
import { COLORS, STAGE_NAMES } from './config.js';
import { cleanName, nameOk } from './board.js';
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
  // A screen opened from another one (the leaderboard from the title, the name entry from the leaderboard) remembers
  // where it came from, and back() returns there.
  go(kind, data = {}) { const from = { kind: this.kind, data: this.data, sel: this.sel }; this.show(kind, { ...data, from }); this.g.sfx('tick'); }
  back() {
    const f = this.data && this.data.from, e = this.g.input.edges;
    this.g.input.textSink = null; e.confirm = e.attack = e.jump = e.pause = false; // (the press that led back acts on nothing else)
    if (f && f.kind) { this.show(f.kind, f.data); this.sel = f.sel || 0; this.selInit = true; this.t = 1; } else this.close();
    this.g.sfx('tick');
  }
  show(kind, data = {}) { this.kind = kind; this.data = data; this.sel = data.sel || 0; this.t = 0; this.items = []; this.settle = 0.2; this.shownAt = performance.now(); }
  // A fifth of a second must pass after a change of screen before a tap counts on the new one: the second tap of a
  // double tap was meant for the screen before. (By the clock on the wall, since it is about fingers; by the game's
  // own clock when a test is stepping the game by hand.)
  settled() { return this.g.manual ? !(this.settle > 0) : performance.now() - (this.shownAt || 0) >= 200; }
  close() { this.kind = null; this.items = []; }

  update(dt, input) {
    this.t += dt; this.settle = Math.max(0, (this.settle || 0) - dt);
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
      this.sel = best; this.data.focus = null; this.data.nav = true; this.g.sfx('tick');
    }
    if (this.t > 0.25 && (e.confirm || e.attack && !input.touchMode && input.atk.active === false) && n && this.items[this.sel] && !this.items[this.sel].disabled) this.items[this.sel].fn();
    if ((this.kind === 'rest' || this.kind === 'pause') && this.data.confirm) { this.data.confirmT = (this.data.confirmT || 0) + dt; if (e.pause) { this.data.confirm = false; this.sel = this.data.selBack || 0; this.g.sfx('tick'); e.pause = false; } }
    if (e.pause && this.kind === 'pause') this.g.resume();
    if (e.pause && (this.kind === 'board' || this.kind === 'name')) this.back();
    if (this.kind === 'title' && this.t > 0.35 && !input.touchMode && (e.jump || e.attack || e.confirm)) this.g.begin();
  }

  // ---- shared widgets
  button(ctx, x, y, w, h, label, fn, o = {}) {
    const idx = this.items.length, sel = idx === this.sel && !this.g.input.touchMode;
    this.items.push({ x, y, w, h, fn, disabled: !!o.disabled });
    if (!o.disabled) this.g.regions.push({ x, y, w, h, fn: () => { this.sel = idx; fn(); } });
    const u = this.u;
    roundRect(ctx, x, y, w, h, 8 * u);
    // Only the main action is a solid plate. The button the keys are on wears a bright ring, whichever it is, so
    // that it is never mistaken for the main one.
    const solid = !o.disabled && !!o.primary, ring = sel && !o.disabled;
    ctx.fillStyle = o.disabled ? 'rgba(243,230,207,0.05)' : solid ? COLORS.sun : ring ? 'rgba(255,196,90,0.2)' : 'rgba(243,230,207,0.08)'; ctx.fill();
    ctx.lineWidth = ring ? 3 : 1.5; ctx.strokeStyle = o.disabled ? 'rgba(243,230,207,0.15)' : ring ? '#fff6dd' : solid ? COLORS.sun : o.stroke || 'rgba(243,230,207,0.4)'; ctx.stroke();
    ctx.font = `700 ${Math.round((o.size || 15) * u)}px ${FONT_BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = o.disabled ? 'rgba(243,230,207,0.42)' : solid ? COLORS.ink : o.color || COLORS.bone;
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
    // the leaderboard, top right (under the viewer's own share control, where one is showing)
    let ly = 14 * u;
    if (g.shareEl && !g.shareEl.hidden && !g.sideways) { const sr = g.shareEl.getBoundingClientRect(); if (sr.height > 4) ly = Math.max(ly, sr.bottom + 8); }
    { const lw = (g.L.touch ? 168 : 150) * u, lh = (g.L.touch ? 44 : 34) * u; this.button(ctx, w - lw - 14 * u, ly, lw, lh, 'LEADERBOARD', () => this.go('board'), { size: g.L.touch ? 14 : 13 }); }
    ctx.globalAlpha = 0.82 + 0.12 * Math.sin(this.t * 3);
    ctx.font = `500 ${Math.round(14 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.bone; ctx.textAlign = 'left';
    if (g.L.touch) ctx.fillText('left thumb moves and jumps, right thumb strikes', x0 + 2, y + bh + 22 * u);
    else { // the keys, drawn as keys
      keyRow(ctx, x0 + 8 * u, y + bh + 28 * u, [[['A', 'D'], 'move'], [['W'], 'jump'], [['J'], 'strike'], [['K'], 'dash']], u, 1, true);
      keyRow(ctx, x0 + 8 * u, y + bh + 60 * u, [[['C'], 'heal'], [['hold J'], '+ back: guard'], [['Esc'], 'pause']], u, 1, true);
    }
    ctx.globalAlpha = 1;
    if (g.meta.best > 0 || g.meta.seeds > 0 || g.meta.bestScore > 0) { ctx.fillStyle = 'rgba(243,230,207,0.6)'; ctx.fillText(`furthest: district ${g.meta.best + 1}     seeds in the granary: ${g.meta.seeds}${g.meta.bestScore > 0 ? '     best cycle: ' + g.meta.bestScore.toLocaleString('en-US') : ''}`, x0 + 2, h - 14 * u); }
    if (g.appleTab()) { ctx.fillStyle = 'rgba(243,230,207,0.6)'; ctx.textAlign = 'right'; ctx.fillText('for a full screen: Share, then Add to Home Screen', w - 16 * u, h - 14 * u); ctx.textAlign = 'left'; }
  }

  pause(ctx) {
    const d = this.data;
    if (!d.confirm) { this.pauseBody(ctx); return; }
    // leaving the run cannot be undone, so it is asked first: the menu stays in view behind the question, out of reach
    const keep = this.sel; this.sel = -1; this.pauseBody(ctx); this.sel = keep;
    this.items.length = 0; this.g.regions.length = 0;
    this.pauseConfirm(ctx);
  }
  pauseConfirm(ctx) {
    const g = this.g, { h, w } = g.L, u = this.u, d = this.data, r = g.run, fmt = (n) => n.toLocaleString('en-US');
    const back = () => { d.confirm = false; this.sel = d.selBack || 0; g.sfx('tick'); };
    ctx.fillStyle = 'rgba(13,10,20,0.8)'; ctx.fillRect(0, 0, w, h);
    g.regions.push({ x: 0, y: 0, w, h, fn: back }); // a tap outside the question takes it back
    const keep = Math.floor((r.stagePts || 0) * 0.5), ends = (r.score || 0) - (r.stagePts || 0) + keep, lost = (r.stagePts || 0) - keep;
    const lines = [lost > 0 ? `Half of this stage is lost, as in a fall: ${fmt(lost)} points.` : 'Nothing is lost that a fall would not take.', 'The seeds you carry go to the granary. The cowries are left behind.'];
    const bh = 42 * u, bw1 = 170 * u, bw2 = 150 * u, bg = 14 * u, pw = Math.min(w - 24 * u, 470 * u), ph = 190 * u, px = w / 2 - pw / 2, py = Math.max(8 * u, (h - ph) / 2);
    g.regions.push({ x: px, y: py, w: pw, h: ph, fn: () => {} });
    roundRect(ctx, px, py, pw, ph, 12 * u); ctx.fillStyle = 'rgba(42,26,51,0.98)'; ctx.fill(); ctx.lineWidth = 2 * u; ctx.strokeStyle = '#ff8a8a'; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = `800 ${Math.round(21 * u)}px ${FONT_DISPLAY}`; ctx.fillStyle = '#ff8a8a'; ctx.fillText('ABANDON THIS RUN?', w / 2, py + 42 * u);
    ctx.font = `700 ${Math.round(16 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.sun; ctx.fillText(`The cycle ends here, with ${fmt(ends)} points.`, w / 2, py + 72 * u);
    ctx.font = `500 ${Math.round(14 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.8)';
    lines.forEach((t, i) => ctx.fillText(t, w / 2, py + (95 + i * 19) * u));
    const by = py + ph - bh - 16 * u, bx = w / 2 - (bw1 + bw2 + bg) / 2;
    this.button(ctx, bx, by, bw1, bh, 'KEEP PLAYING', back, { primary: true, size: 16 });
    // (a moment must pass before the answer counts, so a second press meant for the button underneath does not end the run)
    this.button(ctx, bx + bw1 + bg, by, bw2, bh, 'ABANDON', () => { if ((d.confirmT || 0) < 0.4) return; d.confirm = false; g.abandon(); }, { size: 16, stroke: 'rgba(255,138,138,0.8)', color: '#ffb0b0' });
  }
  pauseBody(ctx) {
    const g = this.g, { w, h } = g.L, u = this.u, d = this.data;
    this.veil(ctx, 0.92);
    const colW = Math.min(w * 0.36, 280 * u), lx = Math.max(18 * u, w * 0.06), top = Math.max(26 * u, h * 0.1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = `800 ${Math.round(26 * u)}px ${FONT_DISPLAY}`; ctx.fillStyle = COLORS.bone; ctx.fillText('PAUSED', lx, top + 22 * u);
    const bh = 42 * u, bg = 8 * u, half = (colW - bg) / 2; let by = top + 44 * u;
    this.button(ctx, lx, by, colW, bh, 'RESUME', () => g.resume(), { primary: true }); by += bh + bg;
    // the settings, two to a row (two of them show only where they mean something: a screen that can refresh 120
    // times a second or more, and a browser that can give the game the whole screen)
    const opts = [[g.audio && g.audio.muted ? 'SOUND: OFF' : 'SOUND: ON', () => g.toggleMute()], ['SHAKE: ' + ['FULL', 'GENTLE', 'OFF'][g.meta.shake || 0], () => g.toggleShake()]];
    if (g.fastHz() >= 95) { const hz = g.fastHz(); opts.push(['FRAME RATE: ' + (g.fullRate() ? hz : Math.round(hz / 2)), () => g.toggleRate()]); }
    if (g.canFull()) opts.push(['FULL SCREEN: ' + (g.fullSet() ? 'ON' : 'OFF'), () => g.toggleFull()]);
    opts.forEach((o, i) => { const alone = i === opts.length - 1 && i % 2 === 0; this.button(ctx, lx + (i % 2) * (half + bg), by + Math.floor(i / 2) * (bh + bg), alone ? colW : half, bh, o[0], o[1], { size: 13.5 }); });
    by += Math.ceil(opts.length / 2) * (bh + bg) + 8 * u;
    // leaving the run: set apart from the settings, and asked about first (a practice bout has nothing to lose)
    const leave = this.items.length;
    this.button(ctx, lx, by, colW, bh, g.run.practice ? 'LEAVE THE ARENA' : 'ABANDON RUN', () => { if (g.run.practice) { g.abandon(); return; } d.confirm = true; d.confirmT = 0; d.selBack = leave; this.sel = 0; g.sfx('tick'); }, { size: 14, stroke: 'rgba(255,138,138,0.6)', color: '#ffb0b0' }); by += bh + 14 * u;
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
    const g = this.g, { w, h } = g.L, u = this.u, m = g.meta, r = g.run, res = r.practice ? null : r.result, B = g.board, d = this.data;
    const k = clamp(this.t / 0.5, 0, 1), fmt = (n) => (n || 0).toLocaleString('en-US');
    this.veil(ctx, 0.92 * k);
    ctx.globalAlpha = k;
    const cw = Math.min(190 * u, (w - 70 * u) / 4), gap = 12 * u, rowW = cw * 4 + gap * 3, x0 = w / 2 - rowW / 2;
    // (under the score there is a line about the shared board, or the offer to join it: where there is neither, as in
    // a copy of the game with no shared board, the space closes up)
    const ask = !!res && res.fair && res.total > 0 && B.on && !m.name, line = res && !ask ? this.boardLine(res) : null, slot = ask || (line && line.text) ? 40 * u : 16 * u;
    const top = Math.max(2 * u, (h - (res ? 328 * u + slot : 300 * u)) / 2);
    this.heading(ctx, d.win ? 'THE UNDERTAKER FALLS' : 'FELLED', null, top + 28 * u, d.win ? COLORS.sun : COLORS.danger);
    ctx.font = `500 ${Math.round(15 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.bone; ctx.textAlign = 'center';
    ctx.fillText(`${r.practice ? 'practice bout, nothing kept' : 'district ' + (r.depth + 1)}   \u00b7   ${r.kills} machine${r.kills === 1 ? '' : 's'} broken   \u00b7   ${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}   \u00b7   best combo ${r.bestCombo} hit${r.bestCombo === 1 ? '' : 's'}`, w / 2, top + 50 * u);
    let y = top + 60 * u, offer = null;
    if (res) {
      this.cycleScore(ctx, res, x0, y, rowW); y += 76 * u;
      // under it, one of two things: where the score stands on the shared board, or (while the player has no name
      // there) the offer to put it up, which says what would go and where it would stand
      const sy = y + 5 * u, sh = 30 * u;
      if (ask) {
        const best = Math.max(res.total, ...(m.mine || []).map((q) => q.t));
        if (d.wouldFor !== best) { d.wouldFor = best; d.would = 0; B.place(best).then((rk) => { if (d.wouldFor === best) d.would = rk; }); }
        const lab = `PUT ${best > res.total ? 'YOUR BEST, ' + fmt(best) + ',' : fmt(best)} ON THE LEADERBOARD${d.would ? '  \u00b7  IT WOULD BE ' + nth(d.would).toUpperCase() : ''}`;
        ctx.font = `700 ${Math.round(13.5 * u)}px ${FONT_BODY}`;
        offer = { x: 0, y: sy, w: Math.min(rowW, ctx.measureText(lab).width + 44 * u), h: sh, lab }; offer.x = w / 2 - offer.w / 2;
      } else {
        if (line.text) { ctx.font = `700 ${Math.round((line.tone === 'top' ? 15.5 : 14) * u)}px ${FONT_BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = line.tone === 'top' ? COLORS.sun : line.tone === 'dim' ? 'rgba(243,230,207,0.6)' : COLORS.cyan; ctx.fillText(line.text, w / 2, sy + sh / 2 + 1); ctx.textBaseline = 'alphabetic'; }
      }
      y += slot;
    }
    // the granary
    ctx.textBaseline = 'alphabetic'; ctx.font = `600 ${Math.round(11.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(125,255,176,0.85)';
    ctx.textAlign = 'left'; ctx.fillText('THE GRANARY: WHAT SEEDS BUY IS KEPT FOR EVERY RUN', x0 + 2 * u, y + 9 * u);
    ctx.textAlign = 'right'; ctx.font = `700 ${Math.round(13 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.seed; ctx.fillText(`${m.seeds} seed${m.seeds === 1 ? '' : 's'} to spend`, x0 + rowW - 2 * u, y + 9 * u);
    y += 16 * u;
    const ch = (res ? 112 : 138) * u;
    GRANARY.forEach((it, i) => {
      const lv = m.up[it.id] || 0, maxed = lv >= it.max, cost = maxed ? 0 : it.cost[lv], can = !maxed && m.seeds >= cost;
      this.card(ctx, x0 + i * (cw + gap), y, cw, ch, it.name, `${lv} / ${it.max}`, it.text, () => { if (!can) { g.sfx('deny'); return; } m.seeds -= cost; m.up[it.id] = lv + 1; saveMeta(m); g.sfx('buy'); }, { disabled: !can && !maxed ? true : maxed, color: COLORS.seed, foot: maxed ? 'FULL' : `${cost} seeds`, footCol: can ? COLORS.seed : 'rgba(125,255,176,0.66)' });
    });
    // the way on and the board: always in the same two places
    const bw = 210 * u, sw = 164 * u, bh = 44 * u, by = Math.min(h - bh - 6 * u, y + ch + 12 * u), bx = w / 2 - (bw + sw + 10 * u) / 2, main = this.items.length;
    if (r.practice) {
      // a practice bout: go again, or back to the gate for a real run
      this.button(ctx, bx, by, bw, bh, 'SPAR AGAIN', () => g.restart(false), { primary: true, size: 18 });
      this.button(ctx, bx + bw + 10 * u, by, sw, bh, 'LEAVE THE ARENA', () => g.abandon(), { size: 14 });
    } else {
      this.button(ctx, bx, by, bw, bh, d.win ? 'WALK ON, DEEPER' : 'RISE AGAIN', () => g.restart(d.win), { primary: true, size: 18 });
      this.button(ctx, bx + bw + 10 * u, by, sw, bh, 'LEADERBOARD', () => this.go('board'), { size: 14 });
      if (offer) this.button(ctx, offer.x, offer.y, offer.w, offer.h, offer.lab, () => this.go('name'), { size: 13.5, stroke: COLORS.cyan, color: COLORS.cyan });
    }
    if (!this.selInit) { this.sel = main; this.selInit = true; }
    ctx.globalAlpha = 1;
  }

  // What a finished cycle came to: a plate for each of its three stages, and one for the sum.
  cycleScore(ctx, res, x0, y, pw) {
    const u = this.u, m = this.g.meta, og = 26 * u, sw = (pw - og * 3) / 4.3, tw = pw - og * 3 - sw * 3, ph = 76 * u, fmt = (n) => n.toLocaleString('en-US');
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ['clay', 'stone', 'boss'].forEach((kk, i) => {
      const st = res.stages[i], px = x0 + i * (sw + og), cx = px + sw / 2, fell = !!(st && st.lost !== undefined), how = res.how === 'left' ? 'left' : 'fell';
      roundRect(ctx, px, y, sw, ph, 9 * u); ctx.fillStyle = st ? 'rgba(40,26,50,0.82)' : 'rgba(40,26,50,0.4)'; ctx.fill();
      ctx.lineWidth = 1.3; ctx.strokeStyle = fell ? 'rgba(255,138,138,0.6)' : st ? 'rgba(243,230,207,0.24)' : 'rgba(243,230,207,0.1)'; ctx.stroke();
      ctx.font = `600 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.fillStyle = st ? 'rgba(243,230,207,0.8)' : 'rgba(243,230,207,0.42)'; ctx.fillText(STAGE_NAMES[kk].toUpperCase(), cx, y + 19 * u);
      ctx.font = `700 ${Math.round(24 * u)}px ${FONT_BODY}`; ctx.fillStyle = !st ? 'rgba(243,230,207,0.34)' : fell ? '#ff8a8a' : COLORS.bone; ctx.fillText(st ? fmt(st.pts) : '-', cx, y + 47 * u);
      ctx.font = `500 ${Math.round(12 * u)}px ${FONT_BODY}`;
      if (fell) { ctx.fillStyle = '#ff9a9a'; ctx.fillText(st.lost > 0 ? `${how} here: half of ${fmt(st.pts + st.lost)} kept` : `${how} here`, cx, y + 66 * u); }
      else if (st) { ctx.fillStyle = 'rgba(125,255,176,0.9)'; ctx.fillText('banked', cx, y + 66 * u); }
      else { ctx.fillStyle = 'rgba(243,230,207,0.42)'; ctx.fillText('not reached', cx, y + 66 * u); }
      // the sign in the gap after it
      ctx.font = `700 ${Math.round(19 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.62)'; ctx.fillText(i < 2 ? '+' : '=', px + sw + og / 2, y + ph / 2 + 7 * u);
    });
    const px = x0 + 3 * (sw + og), tx = px + tw / 2;
    roundRect(ctx, px, y, tw, ph, 9 * u); ctx.fillStyle = 'rgba(255,196,90,0.15)'; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,196,90,0.7)'; ctx.stroke();
    ctx.font = `600 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.sun; ctx.fillText(res.cycle > 1 ? `CYCLE ${res.cycle} SCORE` : 'CYCLE SCORE', tx, y + 19 * u);
    ctx.font = `700 ${Math.round(30 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.sun; ctx.fillText(fmt(res.total), tx, y + 49 * u);
    ctx.font = `500 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.fillStyle = res.best ? COLORS.cyan : 'rgba(243,230,207,0.66)'; ctx.fillText(res.best ? 'your best yet' : `your best: ${fmt(m.bestScore || 0)}`, tx, y + 66 * u);
  }

  // One line on where a finished cycle stands with the shared board: { text, tone: 'top' | 'ok' | 'dim' }.
  boardLine(res) {
    const g = this.g, B = g.board, m = g.meta, fmt = (n) => n.toLocaleString('en-US'), say = (text, tone = 'ok') => ({ text, tone });
    if (res.total <= 0) return say('');
    if (!res.fair) return say('not counted for the leaderboard: a try-out setting was on', 'dim');
    if (!B.on || !m.name || !res.posted || B.who !== m.name) return say('');
    if (B.sent === 'sending') return say(`posting as ${m.name}...`);
    if (B.sent === 'waiting') return say('not sent yet: it goes on the leaderboard next time', 'dim');
    if (B.sent === 'refused') return say('the leaderboard would not take this score', 'dim');
    if (B.sent === 'sent' || B.sent === 'kept') {
      const place = B.rank ? `${nth(B.rank)}${B.count >= B.rank ? ' of ' + B.count : ''}` : '', tone = B.rank && B.rank <= 3 ? 'top' : 'ok';
      if (B.best > res.total) return say(place ? `${m.name} stays ${place} on the leaderboard, with ${fmt(B.best)}` : `${m.name} keeps a better score on the leaderboard`, tone);
      if (B.rank === 1) return say(`${m.name} is top of the leaderboard${B.count > 1 ? ', first of ' + B.count : ''}`, 'top');
      return say(place ? `on the leaderboard as ${m.name}: ${place}` : `on the leaderboard as ${m.name}`, tone);
    }
    return say('');
  }

  // The leaderboard. With a shared board: each name's best cycle, best first, read afresh when the screen opens.
  // Without one (the artifact, the phone app): this player's own best cycles, kept on the device.
  board(ctx) {
    const g = this.g, { w, h } = g.L, u = this.u, B = g.board, d = this.data, m = g.meta;
    this.veil(ctx, 0.95);
    if (!d.asked) { d.asked = true; d.page = d.page || 0; if (B.on) B.refresh(m.name); }
    const fmt = (n) => (n || 0).toLocaleString('en-US'), top = Math.max(2 * u, (h - 440 * u) / 2);
    // ---- the rows
    let rows;
    if (B.on) {
      rows = (B.rows || []).map((q) => ({ ...q, me: !!m.name && q.name === m.name }));
      rows.forEach((q, i) => { q.rank = i && q.total === rows[i - 1].total ? rows[i - 1].rank : i + 1; });
      if (B.own && m.name === B.own.name && !rows.some((q) => q.me)) rows.push({ ...B.own, me: true });
    } else rows = (m.mine || []).map((q, i) => ({ name: q.at > 1e11 ? new Date(q.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '', total: q.t, s: q.s || [], reached: q.r, cycle: q.c || 1, rank: i + 1, me: false }));
    const players = B.on ? Math.max(B.count || 0, rows.length) : 0;
    this.heading(ctx, 'LEADERBOARD', B.on ? `${players ? fmt(players) + (players === 1 ? ' player' : ' players') + '. ' : ''}Each row is a player's best cycle: the three stages added up.` : 'Your best cycles on this device. A cycle is the three stages added up.', top + 30 * u, COLORS.sun);
    { // how things stand with the board itself, small, at the top right
      const note = !B.on ? '' : B.status === 'error' && rows.length ? 'could not refresh: the last copy seen' : B.status === 'loading' && rows.length ? 'refreshing...' : '';
      if (note) { ctx.font = `500 ${Math.round(11.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.6)'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.fillText(note, w - 16 * u, top + 16 * u); }
    }
    const tw = Math.min(w - 28 * u, 720 * u), x0 = w / 2 - tw / 2, bh = 44 * u, footY = Math.min(h - bh - 6 * u, top + 440 * u - bh), yh = top + 72 * u, y0 = yh + 8 * u, wide = tw > 540 * u;
    const avail = footY - 8 * u - y0, gapOwn = 9 * u, rh = clamp((avail - gapOwn) / 10, 19 * u, 27 * u), fit = Math.max(3, Math.floor((avail - gapOwn) / rh));
    // as many rows as fit; with more, the board turns in pages, and the player's own row keeps the last line of any page it is not on
    const mine = rows.findIndex((q) => q.me), paged = rows.length > fit, per = paged && mine >= 0 ? fit - 1 : fit, pages = Math.max(1, Math.ceil(rows.length / per));
    if (d.page >= pages) d.page = 0;
    let show = rows.slice(d.page * per, d.page * per + per);
    if (paged && mine >= 0 && !show.includes(rows[mine])) show = show.concat([rows[mine]]);
    // ---- the columns: place, name, how far the cycle got, the three stages, the sum
    const cRank = x0 + 21 * u, cName = x0 + 42 * u, cFar = x0 + tw * (wide ? 0.265 : 0.42), cTot = x0 + tw - 12 * u, cS = [0.665, 0.775, 0.882].map((f) => x0 + tw * f);
    if (show.length) {
      ctx.textBaseline = 'alphabetic'; ctx.font = `600 ${Math.round(11.5 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.66)';
      ctx.textAlign = 'left'; ctx.fillText(B.on ? 'NAME' : 'WHEN', cName, yh); ctx.fillText('HOW FAR THE CYCLE GOT', cFar, yh);
      ctx.textAlign = 'right'; ctx.fillStyle = COLORS.sun; ctx.fillText('CYCLE SCORE', cTot, yh);
      ctx.fillStyle = 'rgba(243,230,207,0.66)'; if (wide) ['CLAY', 'GRANITE', 'BOSS'].forEach((t, i) => ctx.fillText(t, cS[i], yh));
      ctx.fillStyle = 'rgba(243,230,207,0.2)'; ctx.fillRect(x0, yh + 5 * u, tw, 1);
    }
    const far = (q) => (q.reached >= 3 ? 'beat the Undertaker' : q.reached === 2 ? 'fell to the Undertaker' : q.reached === 1 ? 'fell in the Granite Enclosure' : 'fell in the Clay Quarter') + (q.cycle > 1 ? `, cycle ${q.cycle}` : '');
    const medal = ['#ffc45a', '#d8d2c8', '#d98a5a'];
    show.forEach((q, i) => {
      const apart = i > 0 && rows.indexOf(q) !== rows.indexOf(show[i - 1]) + 1, ry = y0 + rh * i + (apart ? gapOwn : 0), yy = ry + rh * 0.5;
      if (apart) { ctx.fillStyle = 'rgba(243,230,207,0.3)'; ctx.fillRect(x0, ry - gapOwn / 2, tw, 1); } // a rule above the player's own row, when it is shown out of its place
      if (q.me) { ctx.fillStyle = 'rgba(255,196,90,0.14)'; roundRect(ctx, x0, ry + 1, tw, rh - 2, 6 * u); ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,196,90,0.5)'; ctx.stroke(); }
      else if (i % 2 === 1) { ctx.fillStyle = 'rgba(243,230,207,0.035)'; ctx.fillRect(x0, ry, tw, rh); }
      const fs = Math.min(15.5 * u, rh * 0.62); ctx.textBaseline = 'middle';
      // the place: a bead for the first three
      ctx.font = `700 ${Math.round(fs * 0.9)}px ${FONT_BODY}`; ctx.textAlign = 'center';
      if (q.rank <= 3) { ctx.beginPath(); ctx.arc(cRank, yy, rh * 0.36, 0, TAU); ctx.fillStyle = medal[q.rank - 1]; ctx.fill(); ctx.fillStyle = COLORS.ink; ctx.fillText(String(q.rank), cRank, yy + 1); }
      else { ctx.fillStyle = 'rgba(243,230,207,0.66)'; ctx.fillText(String(q.rank), cRank, yy + 1); }
      ctx.textAlign = 'left';
      if (B.on) { ctx.font = `700 ${Math.round(fs)}px ${FONT_BODY}`; ctx.fillStyle = q.me ? COLORS.sun : COLORS.bone; ctx.fillText(q.name, cName, yy + 1); }
      else { ctx.font = `500 ${Math.round(fs * 0.9)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.8)'; ctx.fillText(q.name, cName, yy + 1); }
      ctx.font = `700 ${Math.round(fs)}px ${FONT_BODY}`; ctx.textAlign = 'right'; ctx.fillStyle = q.me ? COLORS.sun : COLORS.bone; ctx.fillText(fmt(q.total), cTot, yy + 1);
      ctx.font = `500 ${Math.round(fs * 0.86)}px ${FONT_BODY}`; ctx.textAlign = 'left'; ctx.fillStyle = q.reached >= 3 ? 'rgba(125,255,176,0.92)' : 'rgba(243,230,207,0.68)';
      if (wide || tw > 400 * u) ctx.fillText(far(q), cFar, yy + 1);
      // the three stages: the one the cycle ended in is red, as on the end screen; one never reached is a dash
      if (wide) { ctx.textAlign = 'right'; [0, 1, 2].forEach((j) => { const ended = j === q.reached && q.reached < 3; ctx.fillStyle = j > q.reached ? 'rgba(243,230,207,0.32)' : ended ? '#ff9a9a' : 'rgba(243,230,207,0.72)'; ctx.fillText(j > q.reached ? '-' : fmt((q.s && q.s[j]) || 0), cS[j], yy + 1); }); }
    });
    if (!show.length) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `500 ${Math.round(16 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.76)';
      const msg = !B.on ? 'No runs yet. Your best cycles will be listed here.' : B.status === 'loading' || B.status === 'idle' ? 'Fetching the leaderboard...' : B.status === 'error' ? 'The leaderboard could not be reached just now.' : 'No scores yet. Finish a cycle to post the first.';
      ctx.fillText(msg, w / 2, y0 + avail * 0.36);
      ctx.font = `500 ${Math.round(13 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.56)';
      ctx.fillText('A cycle is the Clay Quarter, the Granite Enclosure and the Undertaker. It ends when you are felled.', w / 2, y0 + avail * 0.36 + 24 * u);
    }
    // ---- foot: the way out on the left, the name in the middle, the pages on the right
    const first = this.items.length;
    this.button(ctx, x0, footY, 124 * u, bh, 'CLOSE', () => this.back(), { size: 15 });
    if (B.on) { const nw = Math.min(250 * u, tw * 0.36); this.button(ctx, w / 2 - nw / 2, footY, nw, bh, m.name ? `CHANGE NAME (${m.name})` : 'SET YOUR NAME', () => this.go('name'), { size: 14, primary: !m.name }); }
    else if (B.elsewhere) { ctx.font = `500 ${Math.round(12 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.56)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('The leaderboard shared by all players is in the web version of the game.', w / 2, footY + bh / 2); }
    if (pages > 1) {
      const pw2 = 92 * u, lab = `${d.page + 1} of ${pages}`, turn = (by) => { d.page = (d.page + by + pages) % pages; g.sfx('tick'); };
      ctx.font = `600 ${Math.round(13 * u)}px ${FONT_BODY}`; const lw = Math.max(46 * u, ctx.measureText(lab).width + 16 * u), xr = x0 + tw;
      this.button(ctx, xr - pw2 * 2 - lw, footY, pw2, bh, 'PREVIOUS', () => turn(-1), { size: 13 });
      this.button(ctx, xr - pw2, footY, pw2, bh, 'NEXT', () => turn(1), { size: 13 });
      ctx.font = `600 ${Math.round(13 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.8)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lab, xr - pw2 - lw / 2, footY + bh / 2 + 1);
    }
    if (!d.selInit) { this.sel = first; d.selInit = true; }
  }

  // The name shown on the shared board: typed on a keyboard, or tapped out on the keys drawn here (a phone's own
  // keyboard is not asked for: the game may be showing sideways on a phone that thinks it is upright).
  name(ctx) {
    const g = this.g, { w, h } = g.L, u = this.u, d = this.data, big = g.L.touch, B = g.board;
    this.veil(ctx, 0.96);
    if (d.text === undefined) { d.text = cleanName(g.meta.name || ''); g.input.textSink = (e) => this.typeName(e); if (B.on && !B.rows) B.refresh(g.meta.name); }
    const gap = (big ? 6 : 5) * u, kw = Math.min((big ? 76 : 50) * u, (w - 20 * u - gap * 9) / 10), kh = Math.min((big ? 58 : 38) * u, (h - 136 * u - gap * 3) / 4), kbW = kw * 10 + gap * 9, kbH = kh * 4 + gap * 3;
    const top = Math.max(0, (h - (124 * u + kbH + 6 * u)) / 2);
    // (a name that is on the board already is not refused, since a player may be coming back to their own on another
    // device: but it is said, because two players under one name share one row)
    const typed = d.text.trim(), taken = typed && typed !== g.meta.name && B.on ? (B.rows || []).find((q) => q.name === typed) : null;
    this.heading(ctx, 'YOUR NAME ON THE LEADERBOARD', null, top + 28 * u, COLORS.sun);
    ctx.font = `500 ${Math.round(15 * u)}px ${FONT_BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = taken ? '#ffb072' : COLORS.sun;
    const old = g.meta.name, change = old && typed && typed !== old;
    ctx.fillText(taken ? `${typed} is on the leaderboard already, with ${taken.total.toLocaleString('en-US')}. Players under one name share one row.` : change ? `Your best goes up again as ${typed}. The row under ${old} stays: the game cannot take one off.` : 'Up to ten letters, numbers and spaces. Everyone who plays can see it.', w / 2, top + 51 * u);
    // the field, with the two ways out on either side of it
    const fy = top + 62 * u, fh = 42 * u, fw = Math.min(300 * u, w * 0.36), fx = w / 2 - fw / 2, bw = Math.min(150 * u, (kbW - fw) / 2 - 12 * u);
    roundRect(ctx, fx, fy, fw, fh, 8 * u); ctx.fillStyle = 'rgba(13,10,20,0.78)'; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = COLORS.sun; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (d.text) {
      ctx.font = `700 ${Math.round(23 * u)}px ${FONT_BODY}`; ctx.fillStyle = COLORS.bone;
      const shown = d.text.replace(/ /g, '\u00a0'), tw = ctx.measureText(shown).width; ctx.fillText(shown, w / 2, fy + fh / 2 + 1);
      if (d.text.length < 10 && Math.sin(this.t * 6) > -0.2) { ctx.fillStyle = COLORS.sun; ctx.fillRect(w / 2 + tw / 2 + 3 * u, fy + 9 * u, 2 * u, fh - 18 * u); }
    } else { ctx.font = `500 ${Math.round(15 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.5)'; ctx.fillText(big ? 'tap the letters' : 'type, or pick the letters', w / 2, fy + fh / 2 + 1); }
    ctx.font = `500 ${Math.round(11 * u)}px ${FONT_BODY}`; ctx.fillStyle = 'rgba(243,230,207,0.55)'; ctx.textAlign = 'right'; ctx.fillText(`${d.text.length} / 10`, fx + fw - 8 * u, fy + fh - 9 * u);
    // the keys, laid out as on a phone, and set well below the two buttons so that a high tap on a key presses neither
    const kx = w / 2 - kbW / 2, ky = fy + fh + 20 * u, pitch = kw + gap, row = (i) => ky + i * (kh + gap), first = this.items.length, ks = big ? 20 : 16;
    [...'1234567890'].forEach((ch, i) => this.button(ctx, kx + i * pitch, row(0), kw, kh, ch, () => this.nameAdd(ch), { size: ks }));
    [...'QWERTYUIOP'].forEach((ch, i) => this.button(ctx, kx + i * pitch, row(1), kw, kh, ch, () => this.nameAdd(ch), { size: ks }));
    [...'ASDFGHJKL'].forEach((ch, i) => this.button(ctx, kx + (i + 0.5) * pitch, row(2), kw, kh, ch, () => this.nameAdd(ch), { size: ks }));
    [...'ZXCVBNM'].forEach((ch, i) => this.button(ctx, kx + i * pitch, row(3), kw, kh, ch, () => this.nameAdd(ch), { size: ks }));
    this.button(ctx, kx + 7 * pitch, row(3), kw * 1.5 + gap * 0.5, kh, 'SPACE', () => this.nameAdd(' '), { size: big ? 15 : 12.5 });
    this.button(ctx, kx + 8.5 * pitch, row(3), kw * 1.5 + gap * 0.5, kh, 'DELETE', () => this.nameDel(), { size: big ? 15 : 12.5 });
    const ok = nameOk(typed), done = this.items.length;
    this.button(ctx, fx + fw + 12 * u, fy, bw, fh, 'DONE', () => this.nameDone(), { primary: true, disabled: !ok, size: 17 });
    this.button(ctx, fx - 12 * u - bw, fy, bw, fh, 'CANCEL', () => this.back(), { size: 15 });
    if (!d.selInit) { this.sel = ok ? done : first + 10; d.selInit = true; }
  }
  nameAdd(ch) { const d = this.data; if (d.text.length >= 10 || (ch === ' ' && (!d.text || d.text.endsWith(' ')))) { this.g.sfx('deny'); return; } d.text = cleanName(d.text + ch); this.g.sfx('tick'); }
  nameDel() { const d = this.data; d.text = d.text.slice(0, -1); this.g.sfx('tick'); }
  nameDone() {
    const g = this.g, n = this.data.text.trim();
    if (!nameOk(n)) { g.sfx('deny'); return; }
    g.setName(n); g.sfx('learn');
    this.back();
    if (this.kind === 'dead') this.selInit = false; // (its buttons have changed: the main one is picked again)
    if (this.kind === 'board') this.data.asked = false; // (and the board is read again, to show the row just offered)
  }
  // keys typed while the name screen is up: letters and digits are the name, Enter is done, Esc leaves
  typeName(e) {
    if (this.kind !== 'name') { this.g.input.textSink = null; return false; }
    const k = e.key;
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (k === 'Escape') { if (!e.repeat && this.t > 0.2) this.back(); return true; }
    if (k === 'Enter') {
      // while typing, Enter is done; once the arrow keys have moved to a key or a button, Enter presses that
      const it = this.items[this.sel];
      if (!e.repeat && this.t > 0.2) { if (this.data.nav && it && !it.disabled) it.fn(); else this.nameDone(); }
      return true;
    }
    if (k === 'Backspace') { this.data.nav = false; this.nameDel(); return true; }
    if (k && k.length === 1 && /[a-zA-Z0-9 ]/.test(k)) { this.data.nav = false; this.nameAdd(k.toUpperCase()); return true; }
    // (a keyboard set to another alphabet: the key's place on the board stands for the Latin letter printed there,
    // so that it types here and does not move or strike in the game's sense)
    const c = /^Key([A-Z])$/.exec(e.code || '') || /^Digit([0-9])$/.exec(e.code || '');
    if (c) { this.data.nav = false; this.nameAdd(c[1]); return true; }
    return false;
  }
}

// 1st, 2nd, 3rd, 4th ...
function nth(n) { return n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd', 'th', 'th', 'th', 'th', 'th', 'th'][n % 10]); }
