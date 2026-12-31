// Unified input: keyboard, mouse, gamepad and two-thumb touch.
// Touch scheme: left half of the screen is a floating stick (move, flick up to jump, down to drop);
// the right half is the strike pad (tap rhythms to attack, swipe sideways to dash, hold to charge).
import { clamp, sign } from './util.js';

const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', Space: 'up', ArrowDown: 'down', KeyS: 'down',
  KeyJ: 'attack', KeyZ: 'attack', KeyK: 'dash', KeyX: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
  KeyL: 'heal', KeyC: 'heal', KeyQ: 'heal', KeyE: 'interact', KeyF: 'interact', Enter: 'confirm',
  Escape: 'pause', KeyP: 'pause', KeyM: 'mute',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.moveX = 0; this.moveY = 0;
    this.jumpHeld = false; this.downHeld = false; this.attackHeld = false;
    this.edges = this.#freshEdges();
    this.touchMode = false;
    this.stickRadius = 52;
    this.stick = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0, nx: 0, ny: 0, upArmed: true };
    this.atk = { active: false, id: -1, sx: 0, sy: 0, x: 0, y: 0, t0: 0, swiped: false };
    this.pointerUI = null;      // (x, y, type) => true when a UI element consumed the press
    this.textSink = null;       // (keyboard event) => true when a screen that takes typing used the key
    this.onFirstGesture = null; // called once on the first key or pointer press (audio unlock)
    this.gestured = false;
    this.padPrev = [];
    this.lastTapAt = 0; this.tapPulse = 0;
    this.#bind();
  }

  #freshEdges() { return { jump: false, attack: false, attackUp: false, attackCancel: false, dash: false, dashDir: 0, heal: false, interact: false, pause: false, confirm: false, mute: false, any: false }; }

  #gesture() { if (!this.gestured) { this.gestured = true; if (this.onFirstGesture) this.onFirstGesture(); } }

  #bind() {
    const c = this.canvas;
    window.addEventListener('keydown', (e) => {
      // a screen that takes typing (the name for the leaderboard) sees the keys first, and keeps those it uses
      if (this.textSink && this.textSink(e)) { e.preventDefault(); this.#gesture(); return; }
      const a = KEYMAP[e.code];
      if (!a) return;
      e.preventDefault();
      this.#gesture();
      if (e.repeat) return;
      this.down.add(a);
      this.edges.any = true;
      if (a === 'up') this.edges.jump = true;
      else if (a === 'attack') { this.edges.attack = true; this.attackHeld = true; }
      else if (a === 'dash') { this.edges.dash = true; this.edges.dashDir = 0; }
      else if (a === 'heal') this.edges.heal = true;
      else if (a === 'interact') this.edges.interact = true;
      else if (a === 'pause') this.edges.pause = true;
      else if (a === 'confirm') this.edges.confirm = true;
      else if (a === 'mute') this.edges.mute = true;
    });
    window.addEventListener('keyup', (e) => {
      const a = KEYMAP[e.code];
      if (!a) return;
      this.down.delete(a);
      if (a === 'attack') { this.attackHeld = false; this.edges.attackUp = true; }
    });
    window.addEventListener('blur', () => { this.down.clear(); this.attackHeld = false; this.#releaseStick(); this.atk.active = false; });

    // where a touch falls on the picture; when the picture is turned a quarter turn (a phone held upright), the
    // screen's down is the picture's right and the screen's left is the picture's down
    const pos = (e) => { const r = c.getBoundingClientRect(); return this.sideways ? [e.clientY - r.top, r.right - e.clientX, r.height, r.width] : [e.clientX - r.left, e.clientY - r.top, r.width, r.height]; };

    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.#gesture();
      const [x, y, w] = pos(e);
      this.edges.any = true;
      try { c.setPointerCapture(e.pointerId); } catch (_) { /* not fatal */ }
      const type = e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'mouse';
      if (type === 'touch') this.touchMode = true;
      if (this.pointerUI && this.pointerUI(x, y, type)) return;
      if (type === 'mouse') {
        if (e.button === 2) { this.edges.dash = true; this.edges.dashDir = 0; } else if (e.button === 0) { this.edges.attack = true; this.attackHeld = true; this.atk.active = true; this.atk.id = e.pointerId; this.atk.swiped = true; }
        return;
      }
      if (x < w * 0.5) {
        if (!this.stick.active) {
          const s = this.stick;
          s.active = true; s.id = e.pointerId; s.ox = x; s.oy = y; s.x = x; s.y = y; s.nx = 0; s.ny = 0; s.upArmed = true;
        }
      } else if (!this.atk.active) {
        const a = this.atk;
        a.active = true; a.id = e.pointerId; a.sx = x; a.sy = y; a.x = x; a.y = y; a.t0 = performance.now(); a.swiped = false;
        this.edges.attack = true; this.attackHeld = true;
        this.lastTapAt = a.t0; this.tapPulse = 1;
      }
    });
    c.addEventListener('pointermove', (e) => {
      const [x, y] = pos(e);
      const s = this.stick, a = this.atk;
      if (s.active && e.pointerId === s.id) {
        s.x = x; s.y = y;
        const R = this.stickRadius;
        let dx = x - s.ox, dy = y - s.oy;
        const d = Math.hypot(dx, dy);
        if (d > R * 1.3) { // drag the base along so reversing direction stays quick
          const k = (d - R * 1.3) / d; s.ox += dx * k; s.oy += dy * k; dx = x - s.ox; dy = y - s.oy;
        }
        const m = Math.max(1, Math.hypot(dx, dy) / R);
        s.nx = dx / R / m; s.ny = dy / R / m;
        if (s.ny < -0.56 && Math.abs(s.ny) > Math.abs(s.nx) * 0.55) {
          if (s.upArmed) { s.upArmed = false; this.edges.jump = true; }
        } else if (s.ny > -0.3) s.upArmed = true;
      } else if (a.active && e.pointerId === a.id && !a.swiped) {
        a.x = x; a.y = y;
        const dx = x - a.sx, dy = y - a.sy;
        const el = performance.now() - a.t0;
        // a swipe is a quick sideways flick; a thumb that merely drifts while holding is not
        if (el < 480 && Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy) * 1.15 && Math.abs(dx) / Math.max(el, 1) > 0.14) {
          a.swiped = true;
          this.edges.dash = true; this.edges.dashDir = sign(dx); this.edges.attackCancel = true;
          this.attackHeld = false;
        }
      }
    });
    const up = (e) => {
      const s = this.stick, a = this.atk;
      if (s.active && e.pointerId === s.id) this.#releaseStick();
      if (a.active && e.pointerId === a.id) {
        a.active = false;
        if (this.attackHeld) { this.attackHeld = false; this.edges.attackUp = true; }
      }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  #releaseStick() { const s = this.stick; s.active = false; s.id = -1; s.nx = 0; s.ny = 0; s.upArmed = true; }

  // Call once per rendered frame before the simulation steps.
  poll() {
    let mx = 0, my = 0, jumpHeld = false, downHeld = false;
    if (this.down.has('left')) mx -= 1;
    if (this.down.has('right')) mx += 1;
    if (this.down.has('up')) { jumpHeld = true; my = -1; }
    if (this.down.has('down')) { downHeld = true; my = 1; }
    const s = this.stick;
    if (s.active) {
      if (Math.abs(s.nx) > 0.28) mx = sign(s.nx);
      if (s.ny < -0.3) { jumpHeld = true; my = -1; }
      if (s.ny > 0.6 && s.ny > Math.abs(s.nx) * 0.8) { downHeld = true; my = 1; mx = Math.abs(s.nx) > 0.5 ? mx : 0; }
    }
    // Gamepad (standard mapping)
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      const b = (i) => !!(p.buttons[i] && p.buttons[i].pressed);
      if (Math.abs(ax) > 0.35) mx = sign(ax);
      if (b(14)) mx = -1; if (b(15)) mx = 1;
      if (ay > 0.6 || b(13)) { downHeld = true; my = 1; }
      const now = [b(0), b(2), b(1) || b(5) || b(7), b(3), b(9), b(4) || b(6)];
      const prev = this.padPrev;
      if (now[0]) jumpHeld = true;
      if (now[0] && !prev[0]) { this.edges.jump = true; this.edges.any = true; this.edges.confirm = true; this.#gesture(); }
      if (now[1] && !prev[1]) { this.edges.attack = true; this.attackHeld = true; this.edges.any = true; }
      if (!now[1] && prev[1]) { this.attackHeld = false; this.edges.attackUp = true; }
      if (now[2] && !prev[2]) { this.edges.dash = true; this.edges.dashDir = 0; }
      if (now[3] && !prev[3]) this.edges.heal = true;
      if (now[4] && !prev[4]) this.edges.pause = true;
      if (now[5] && !prev[5]) this.edges.interact = true;
      this.padPrev = now;
      break;
    }
    this.moveX = clamp(mx, -1, 1); this.moveY = my;
    this.jumpHeld = jumpHeld; this.downHeld = downHeld;
    this.tapPulse = Math.max(0, this.tapPulse - 0.08);
  }

  // Call after a simulation step has read the edge flags.
  consume() { this.edges = this.#freshEdges(); }

  // Test hook: inject actions without real events.
  inject(action, value = true) {
    if (action === 'attack') { this.edges.attack = true; this.attackHeld = !!value; if (!value) this.edges.attackUp = true; }
    else if (action === 'attackUp') { this.attackHeld = false; this.edges.attackUp = true; }
    else if (action === 'jump') this.edges.jump = true;
    else if (action === 'dash') { this.edges.dash = true; this.edges.dashDir = value === true ? 0 : value; }
    else if (action in this.edges) this.edges[action] = value;
    this.edges.any = true;
  }
}
