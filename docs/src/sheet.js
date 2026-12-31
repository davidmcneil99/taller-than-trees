// Debug contact sheets: ?sheet=jab1,sweep,run,idle,jump,dash draws each animation as a row of frames.
import { GiraffeRig, RIG_S } from './rig.js';
import { MOVES, GUARD, prepStart } from './moves.js';

export function runSheet(canvas, params) {
  const names = (params.get('sheet') || 'idle').split(',');
  const cols = +(params.get('cols') || 8);
  const cw = +(params.get('cw') || 250), chh = +(params.get('ch') || 240);
  const sc = +(params.get('scale') || 1.25);
  const dpr = +(params.get('dpr') || 1);
  canvas.width = cols * cw * dpr; canvas.height = names.length * chh * dpr;
  canvas.style.width = cols * cw + 'px'; canvas.style.height = names.length * chh + 'px';
  document.documentElement.style.overflow = 'auto'; document.body.style.overflow = 'auto';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = params.get('bg') || '#3a2c4a'; ctx.fillRect(0, 0, cols * cw, names.length * chh);
  const dt = 1 / 120;
  names.forEach((name, row) => {
    const rig = new GiraffeRig();
    const p = { x: 0, y: 0, facing: 1, vx: 0, vy: 0, grounded: true, state: 'idle', move: null, moveT: 0, moveStart: { ...GUARD } };
    // settle
    for (let i = 0; i < 60; i++) rig.update(dt, p);
    let total = 0.6, setup = () => {}, step = () => {};
    const raw = name.split('>');
    const parts = raw.map((q) => q.replace('!', ''));
    if (MOVES[parts[0]]) {
      // a chain of moves: "jab1>sweep" plays jab1 until its glint then sweep
      let idx = 0, m = MOVES[parts[0]];
      total = 0;
      const plan = parts.map((id, i) => { const mv = MOVES[id]; const len = i < parts.length - 1 ? (raw[i].endsWith('!') ? mv.chainAt : (mv.glint || mv.dur)) : Math.min(mv.expire, mv.dur + 0.12); total += len; return { mv, len }; });
      let tIn = 0;
      p.state = 'attack'; p.move = plan[0].mv; p.moveT = 0; p.moveStart = prepStart(p.move, { ...rig.pose });
      step = () => {
        tIn += dt; p.moveT += dt;
        if (tIn >= plan[idx].len && idx < plan.length - 1) { idx++; tIn = 0; rig.normalizeAz(); p.move = plan[idx].mv; p.moveT = 0; p.moveStart = prepStart(p.move, { ...rig.pose }); }
      };
    } else if (name === 'run') { p.vx = 335; total = 0.46; step = () => { p.x += p.vx * dt; }; }
    else if (name === 'walk') { p.vx = 120; total = 0.8; step = () => { p.x += p.vx * dt; }; }
    else if (name === 'jump') { p.grounded = false; p.vy = -640; total = 0.74; step = () => { p.vy += 1750 * dt; p.y += p.vy * dt; }; }
    else if (name === 'dash') { p.state = 'dash'; p.vx = 780; total = 0.23; step = () => { p.x += p.vx * dt; }; }
    else if (name === 'hurt') { p.state = 'hurt'; total = 0.3; }
    else if (name === 'charge') { p.state = 'charge'; p.chargeT = 0; total = 0.6; step = () => { p.chargeT += dt; }; }
    else { total = 2.4; }
    const steps = Math.round(total / dt);
    let next = 0;
    const startX = p.x, startY = p.y;
    for (let s = 0; s <= steps; s++) {
      const col = Math.floor((s / steps) * (cols - 0.0001));
      if (s >= next && col < cols) {
        const cx = col * cw, cy = row * chh;
        ctx.save();
        ctx.beginPath(); ctx.rect(cx, cy, cw, chh); ctx.clip();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.strokeRect(cx + 0.5, cy + 0.5, cw - 1, chh - 1);
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(cx, cy + chh - 22, cw, 22);
        ctx.translate(cx + cw * 0.42, cy + chh - 22);
        ctx.scale(sc, sc);
        const q = { ...p, x: 0, y: (name === 'jump' ? (p.y - startY) : 0), shadowY: 0 };
        // draw with the rig's world-space chains re-based to the cell
        ctx.translate(-p.x, -(p.y) + q.y);
        rig.draw(ctx, { ...p, shadowY: startY });
        if (params.get('pts')) { ctx.fillStyle = '#0f0'; for (const k of [rig.kinCrown, rig.kinHead, rig.kinMid, rig.kinMuzzle]) ctx.fillRect(k.x - 1.5, k.y - 1.5, 3, 3); }
        ctx.restore();
        ctx.fillStyle = '#fff'; ctx.font = '11px monospace';
        ctx.fillText(`${name} t=${(s * dt).toFixed(3)}`, cx + 6, cy + 13);
        next = Math.ceil(((col + 1) / cols) * steps);
        if (col === cols - 1) next = Infinity;
      }
      step(); rig.update(dt, p);
    }
  });
}
