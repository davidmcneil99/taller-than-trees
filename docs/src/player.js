// The player controller: movement, the rhythm combo state machine and strike detection.
import { PLAYER as P, TILE } from './config.js';
import { moveBody, SOLID, PLAT } from './level.js';
import { MOVES, GUARD, prepStart } from './moves.js';
import { MOVE_TECH } from './perks.js';
import { GiraffeRig } from './rig.js';
import { clamp, approach, segBox, lerp, ease } from './util.js';

export class Player {
  constructor(game) {
    this.g = game;
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0;
    this.hw = P.hw; this.h = P.h;
    this.facing = 1; this.grounded = false; this.stepUp = true; this.stepLift = 0; this.drop = 0;
    this.state = 'idle'; this.stateT = 0;
    this.maxHp = P.maxHp; this.hp = this.maxHp; this.rally = 0;
    this.flasks = 2; this.maxFlasks = 2;
    this.power = 1; this.tempo = 1;
    this.rig = new GiraffeRig();
    this.move = null; this.moveT = 0; this.moveStart = { ...GUARD }; this.queued = false;
    this.swingId = 0; this.activeHit = null; this.prevPts = null; this.perfect = false; this.hitLanded = false;
    this.coyote = 0; this.jumpBuf = 0; this.atkBuf = 0; this.dashCd = 0; this.invuln = 0;
    this.airJumps = 1; this.maxAirJumps = 1; this.airDash = true; this.airAtk = 0; this.sinceJump = 9; this.jumpCut = false;
    this.dashId = 0; this.windReady = false; this.movePause = false; this.slamDone = false; this.inWater = false;
    this.holdT = 0; this.chargeT = 0; this.downT = 0;
    this.dashDir = 1; this.dashQueued = false; this.dashBuf = 0; this.dashBufDir = 0;
    this.mantle = null;
    this.headroom = 999; this.downHeld = false; this.shadowY = 0; this.aim = 0;
    this.comboCount = 0; this.comboTimer = 0;
    this.blockT = 0; this.whipT = 9; this.whipN = 0; this.heliT = 0;
    this.stamina = P.stamina; this.maxStamina = P.stamina; this.stamT = 9; this.stamFlash = 0; // breath, time since it was last spent, and a flash when there is not enough
    this.dead = false; this.kills = 0;
    this.perks = {};
  }

  spawn(x, y) {
    this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.state = 'idle'; this.move = null; this.grounded = true;
    for (const f of this.rig.feet) f.planted = false;
    this.rig.tail.ready = false; this.rig.scarfA.ready = false; this.rig.scarfB.ready = false; this.rig.wrapA.ready = false; this.rig.wrapB.ready = false;
  }

  get hurtbox() { return { x0: this.x - this.hw, y0: this.y - this.h, x1: this.x + this.hw, y1: this.y }; }
  get busy() { return this.state === 'attack' || this.state === 'dash' || this.state === 'hurt' || this.state === 'mantle' || this.state === 'heal' || this.state === 'charge' || this.state === 'block' || this.state === 'heli'; }
  // what she has learned at the staff school
  has(tech) { return this.g.hasTech(tech); }
  can(moveId) { const t = MOVE_TECH[moveId]; return !t || this.g.hasTech(t); }

  startMove(id, opts = {}) {
    const m = MOVES[id];
    const inp = this.g.input;
    if (inp.moveX && !m.air) this.facing = inp.moveX;
    else if (inp.moveX) this.facing = inp.moveX;
    this.rig.normalizeAz();
    this.move = m; this.moveT = 0; this.state = 'attack'; this.queued = false;
    this.moveStart = prepStart(m, { ...this.rig.pose });
    this.activeHit = null; this.prevPts = null; this.perfect = !!opts.perfect; this.hitLanded = false; this.thrustT = 0;
    this.aim = m.aimBase === null ? 0 : this.aimAt(m, true);
    if (m.selfLaunch) { this.vy = -m.selfLaunch; this.grounded = false; this.coyote = 0; }
    if (m.air) this.airAtk++;
    this.g.onMoveStart(m, opts);
  }

  endMove() { this.move = null; this.state = 'idle'; this.queued = false; this.activeHit = null; this.rig.normalizeAz(); this.g.onComboEnd(); }

  // Vertical aim tracking: the strike bends toward the nearest target in front so thrusts meet
  // short machines and hovering ones alike. Returns an offset in degrees for the move's strike keys.
  aimAt(m, snap) {
    const g = this.g, bx = this.x + this.facing * 22, by = this.y - 60;
    let best = null, bd = 1e9;
    const consider = (e, tx, ty) => { const dx = (tx - bx) * this.facing; if (dx < -30 || dx > 215) return; const dy = ty - by; if (dy < -170 || dy > 90) return; const d = Math.abs(dx - 70) + Math.abs(dy) * 0.5; if (d < bd) { bd = d; best = [dx, dy]; } };
    const bias = m.aimBias || 0; // the three gates: middle, upper third, lower third of the target
    for (const e of g.enemies) if (!e.dead) consider(e, e.x, e.cy + bias * e.h);
    if (!best) for (const it of g.props) if (!it.dead && !it.open) consider(it, it.x, it.y - it.h * 0.55);
    if (!best) return snap ? 0 : this.aim * 0.9;
    const ang = (Math.atan2(-best[1], Math.max(30, best[0])) * 180) / Math.PI;
    const want = clamp((ang - m.aimBase) * 0.92, -34, 52);
    return snap ? want : this.aim + (want - this.aim) * 0.12;
  }

  rootMove(inp) {
    if (!this.grounded) {
      if (this.sinceJump < 0.14 && this.vy < 0 && this.can('rising')) return 'rising';
      if (inp.downHeld && this.can('dive')) return 'dive';
      return 'airchop';
    }
    if (inp.downHeld && this.can('shin')) return 'shin';
    return 'jab1';
  }

  startDash(dir) {
    this.stamina = Math.max(0, this.stamina - P.dashCost); this.stamT = 0;
    this.state = 'dash'; this.stateT = 0; this.dashDir = dir || this.g.input.moveX || this.facing; this.facing = this.dashDir;
    this.dashCd = P.dashCd + P.dashTime; this.move = null; this.queued = false; this.dashQueued = false; this.dashId++;
    if (!this.grounded) this.airDash = false;
    this.vy = 0;
    this.g.onDash(this);
  }

  doJump(double) {
    this.vy = -(double ? P.djumpV : P.jumpV); this.grounded = false; this.coyote = 0; this.jumpBuf = 0; this.jumpCut = false;
    this.sinceJump = 0;
    this.rig.squashV = -3.2;
    // every jump taken in the air is thrown by a whip of the neck: one turn for the second jump, two for the third
    if (double) { this.whipN = Math.max(1, this.maxAirJumps - this.airJumps); this.whipT = 0; }
    // the last jump of three, kept held, runs on into the whirl
    this.holdWhirl = double && this.airJumps === 0 && this.maxAirJumps >= 2;
    this.g.onJump(this, double);
  }

  // seconds of whirl left in her breath (kept for the tools that watch a flight)
  get heliFuel() { return this.stamina / P.heliDrain; }
  // is there breath for a dash? If not, say so once: the meter flashes and the press is spent
  canDash() { if (this.stamina >= P.dashCost) return true; if (this.dashBuf > 0) { this.dashBuf = 0; this.stamFlash = 0.5; this.g.sfx('deny'); } return false; }
  startHeli() { this.state = 'heli'; this.stateT = 0; this.heliT = 0; this.move = null; this.queued = false; this.jumpBuf = 0; this.g.onHeli(this, true); }

  takeHit(dmg, dirX, opts = {}) {
    // (at a gate she is through: nothing that was still on its way can touch her while what she earned is banked)
    if (this.dead || this.invuln > 0 || this.g.state === 'exit') return false;
    if (this.state === 'dash' && this.stateT >= P.dashIFrames[0] && this.stateT <= P.dashIFrames[1]) { this.g.onDodge(this); return false; }
    // the guard stops what comes from the front. Raised just in time it turns the blow back on its sender;
    // a heavy blow that is merely blocked still drives her back and costs a little.
    if (this.state === 'block' && dirX === -this.facing && !opts.unblockable) {
      const parry = this.blockT < 0.2, heavy = dmg >= 18 && !parry;
      this.vx = dirX * (heavy ? 270 : 120);
      if (heavy) this.hp = Math.max(1, this.hp - Math.ceil(dmg * 0.25));
      // a shot met in time flies home at the one that fired it; one merely blocked is knocked straight back down its own line, slower
      if (opts.proj) { const pr = opts.proj; if (parry) this.g.turnBack(pr, 1.4); else { pr.src = null; this.g.turnBack(pr, 0.9); } }
      this.invuln = Math.max(this.invuln, 0.1);
      this.g.onBlock(this, parry, heavy, opts.src || null, dirX);
      return false;
    }
    if (this.comboCount >= 3) this.g.onComboBroken(this.comboCount);
    this.comboCount = 0; this.comboTimer = 0; // a blow taken breaks the string
    this.hp -= dmg; this.rally = Math.min(this.rally + dmg * 0.6, this.maxHp - this.hp);
    this.rig.flash = 1;
    this.move = null; this.queued = false;
    this.g.onPlayerHurt(dmg);
    if (this.hp <= 0 && this.windReady) { this.windReady = false; this.hp = Math.ceil(this.maxHp * 0.3); this.invuln = 1.6; this.g.onSecondWind(this); }
    if (this.hp <= 0) { this.hp = 0; this.die(dirX); return true; }
    this.state = 'hurt'; this.stateT = 0;
    this.vx = dirX * (opts.kx || 280); this.vy = -(opts.ky || 240); this.grounded = false;
    this.invuln = P.hurtIFrames;
    return true;
  }

  die(dirX = 0) {
    this.dead = true; this.state = 'dead'; this.stateT = 0; this.move = null;
    this.vx = dirX * 200; this.vy = -300;
    this.g.onPlayerDeath();
  }

  // Remember presses that arrive while the world is frozen for hit-stop.
  buffer(inp) {
    const e = inp.edges;
    if (e.attack) { this.atkBuf = 0.2; this.holdT = 0; }
    if (e.jump) this.jumpBuf = P.jumpBuffer;
    if (e.dash) { this.dashBuf = 0.16; this.dashBufDir = e.dashDir; }
  }

  heal(amount) { this.hp = Math.min(this.maxHp, this.hp + amount); this.rally = 0; }

  update(dt, inp) {
    const g = this.g, lvl = g.level, e = inp.edges;
    const wasGrounded = this.grounded;
    this.landV = this.vy;
    this.stateT += dt;
    this.coyote = this.grounded ? P.coyote : Math.max(0, this.coyote - dt);
    this.jumpBuf = e.jump ? P.jumpBuffer : Math.max(0, this.jumpBuf - dt);
    this.atkBuf = e.attack ? 0.2 : Math.max(0, this.atkBuf - dt);
    if (e.dash) { this.dashBuf = 0.16; this.dashBufDir = e.dashDir; } else this.dashBuf = Math.max(0, this.dashBuf - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.drop = Math.max(0, this.drop - dt);
    this.sinceJump += dt; this.whipT += dt;
    this.stamT += dt; this.stamFlash = Math.max(0, this.stamFlash - dt);
    if (this.grounded && this.stamT > P.staminaDelay && this.state !== 'dash') this.stamina = Math.min(this.maxStamina, this.stamina + P.staminaRegen * dt);
    this.stepLift = Math.max(0, this.stepLift - dt * 420);
    if (e.attack) this.holdT = 0;
    if (inp.attackHeld) this.holdT += dt; else this.holdT = 0;
    this.downHeld = inp.downHeld;
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.comboTimer <= 0) this.comboCount = 0;
    if (this.rally > 0) this.rally = Math.max(0, this.rally - dt * 5);
    const mx = this.dead ? 0 : inp.moveX;

    if (this.state === 'dead') {
      this.vx = approach(this.vx, 0, 900 * dt);
      this.vy = Math.min(P.maxFall, this.vy + P.fallGrav * dt);
      moveBody(lvl, this, dt);
    } else if (this.state === 'mantle') {
      const m = this.mantle; m.t += dt / 0.17;
      const u = Math.min(1, m.t);
      this.x = lerp(m.x0, m.x1, ease.io(clamp(u * 1.6 - 0.6, 0, 1)));
      this.y = lerp(m.y0, m.y1, ease.out(clamp(u * 1.5, 0, 1)));
      this.vx = 0; this.vy = 0;
      if (u >= 1) { this.state = 'idle'; this.grounded = true; this.airJumps = this.maxAirJumps; this.airDash = true; this.airAtk = 0; this.rig.squashV = 1.5; }
    } else if (this.state === 'dash') {
      const u = this.stateT / P.dashTime;
      this.vx = this.dashDir * P.dashSpeed * (1 - 0.55 * u * u);
      this.vy = this.grounded ? 0 : this.vy * 0.5;
      if (e.attack) this.dashQueued = true;
      moveBody(lvl, this, dt);
      if (!this.grounded && lvl.groundBelow(this.x, this.y, 3) < 3) { /* stay glued over small seams */ }
      if (u >= 1) {
        this.state = 'idle'; this.vx = this.dashDir * P.runSpeed * 0.75;
        if (this.dashQueued) { if (this.grounded) this.startMove('dashStrike'); else this.startMove('airsweep'); }
      } else if (this.jumpBuf > 0 && (this.grounded || this.airJumps > 0)) { // jump cancels a dash, keeping its speed
        if (!this.grounded) this.airJumps--;
        this.state = 'idle'; this.doJump(!this.grounded && this.coyote <= 0);
      }
    } else if (this.state === 'heli') {
      // the whirling neck: lift for as long as jump is held and breath lasts; steer freely; strike or dash out of it
      this.heliT += dt; this.stamina = Math.max(0, this.stamina - P.heliDrain * dt); this.stamT = 0;
      const k = clamp(this.heliT / 0.22, 0, 1);
      if (mx) this.facing = mx;
      this.vx = approach(this.vx, mx * P.runSpeed * 0.85, P.airAccel * dt);
      const room = clamp((this.y - this.h - 3 * TILE) / 110, 0, 1); // the lift thins out at the very top of the world
      this.vy = approach(this.vy, -P.heliClimb * k * room, P.heliAccel * dt);
      moveBody(lvl, this, dt);
      g.heliStrike(this);
      if (this.dashBuf > 0 && this.dashCd <= 0 && this.airDash && this.canDash()) { this.dashBuf = 0; g.onHeli(this, false); this.startDash(this.dashBufDir); }
      else if (this.atkBuf > 0) { this.atkBuf = 0; this.state = 'idle'; g.onHeli(this, false); this.startMove(this.rootMove(inp), { root: true }); }
      else if (this.grounded || !inp.jumpHeld || this.stamina <= 0) { if (this.stamina <= 0) this.stamFlash = 0.5; this.state = 'idle'; this.jumpBuf = 0; g.onHeli(this, false); }
    } else {
      // ---------- the guard: strike held, then the stick pushed away from the way she faces
      {
        const back = mx !== 0 && mx === -this.facing && inp.attackHeld && this.grounded;
        if (this.state === 'block') { if (!back) { this.state = 'idle'; g.onGuard(this, false); } }
        else if (back && this.holdT > 0.13 && (this.state === 'idle' || this.state === 'charge' || (this.state === 'attack' && this.move && this.moveT >= this.move.chainAt))) {
          if (this.move) this.endMove();
          this.state = 'block'; this.stateT = 0; this.blockT = 0; g.onGuard(this, true);
        }
      }
      // ---------- horizontal control
      const attacking = this.state === 'attack';
      const m = this.move;
      if (this.state === 'hurt') {
        this.vx = approach(this.vx, 0, 500 * dt);
        if (this.stateT > 0.26) this.state = 'idle';
      } else if (this.state === 'heal') {
        this.vx = approach(this.vx, 0, 3000 * dt);
        if (this.stateT > 0.32 && !this.healed) { this.healed = true; this.heal(this.maxHp * 0.55); g.onHeal(this); }
        if (this.stateT > 0.62) this.state = 'idle';
      } else if (this.state === 'block') {
        this.vx = approach(this.vx, 0, 2600 * dt);
        this.blockT += dt;
      } else if (this.state === 'charge') {
        this.vx = approach(this.vx, 0, 3000 * dt);
        this.chargeT += dt;
        if (mx) this.facing = mx;
        if (this.chargeT > 0.4 && !this.chargeCue) { this.chargeCue = true; this.rig.glint = 1; g.onGlint(this, true); }
        if (!inp.attackHeld) { if (this.chargeT >= 0.36) this.startMove('lunge', { perfect: this.chargeT < 0.62 }); else this.state = 'idle'; }
      } else if (attacking) {
        const prevT = this.moveT;
        this.moveT += dt * this.tempo;
        if (m.impulse && this.grounded) for (const imp of m.impulse) if (prevT <= imp.t && this.moveT > imp.t) { const k = mx * this.facing > 0 ? 1.3 : mx * this.facing < 0 ? 0.35 : 1; this.vx = this.facing * imp.v * k; }
        if (m.dashMove && this.moveT < m.dashMove.t) { this.vx = this.facing * m.dashMove.v * (1 - 0.5 * (this.moveT / m.dashMove.t)); this.vy = Math.min(this.vy, 0); }
        else if (this.grounded) this.vx = approach(this.vx, 0, 1900 * dt);
        else this.vx = approach(this.vx, mx * P.runSpeed * 0.8, P.airAccel * 0.6 * dt);
      } else {
        if (mx) this.facing = mx;
        const target = mx * P.runSpeed;
        const acc = this.grounded ? (mx ? P.groundAccel : P.groundDecel) : P.airAccel * (mx ? 1 : 0.35);
        this.vx = approach(this.vx, target, acc * dt);
      }

      // ---------- actions available from most states
      const canAct = this.state !== 'hurt';
      if (canAct && this.dashBuf > 0 && this.dashCd <= 0 && (this.grounded || this.airDash) && this.canDash()) { this.dashBuf = 0; this.startDash(this.dashBufDir); this.postStep(dt, wasGrounded, lvl); return; }

      if (this.state === 'idle' || this.state === 'attack' || this.state === 'charge' || this.state === 'block') {
        // jump (cancels recovery once the strike is out)
        const mv0 = this.move;
        const canJump = this.state !== 'attack' || !mv0 || this.moveT >= mv0.chainAt;
        if (this.jumpBuf > 0 && canJump) {
          const onPlat = this.grounded && this.onPlatform(lvl);
          if (this.grounded && inp.downHeld && onPlat) { this.drop = 0.2; this.grounded = false; this.jumpBuf = 0; this.y += 2; }
          else if (this.grounded || this.coyote > 0) { if (this.move) this.endMove(); this.state = 'idle'; this.doJump(false); }
          else if (this.airJumps > 0 && (!this.move || this.move.id !== 'dive')) { this.airJumps--; if (this.move) this.endMove(); this.state = 'idle'; this.doJump(true); }
          // with every jump spent, one more press spins the neck up
          else if (this.has('heli') && this.stamina > 9 && this.coyote <= 0 && (!this.move || this.move.id !== 'dive')) { if (this.move) this.endMove(); this.startHeli(); this.postStep(dt, wasGrounded, lvl); return; }
        }
        // ... or the third jump simply stays held: as its whip comes round, the neck goes on turning
        if (!inp.jumpHeld) this.holdWhirl = false;
        else if (this.holdWhirl && this.state === 'idle' && !this.move && !this.grounded && this.whipT > 0.36 && this.has('heli') && this.stamina > 9) { this.holdWhirl = false; this.startHeli(); this.postStep(dt, wasGrounded, lvl); return; }
      }
      if (this.state === 'idle') {
        if (this.atkBuf > 0) { this.atkBuf = 0; this.startMove(this.rootMove(inp), { root: true }); }
        else if (inp.attackHeld && this.holdT > 0.24 && this.grounded && this.can('lunge')) { this.state = 'charge'; this.chargeT = 0; this.chargeCue = false; g.onCharge(this); }
        else if (e.heal && this.grounded && this.flasks > 0 && this.hp < this.maxHp) { this.flasks--; this.state = 'heal'; this.stateT = 0; this.healed = false; }
        // hold down on a one-way platform to drop through
        if (this.grounded && inp.downHeld && this.onPlatform(lvl)) { this.downT += dt; if (this.downT > 0.22) { this.drop = 0.2; this.grounded = false; this.y += 2; this.downT = 0; } } else this.downT = 0;
      } else if (this.state === 'attack') {
        const mv = this.move;
        if (this.atkBuf > 0) {
          if (this.moveT < mv.dur) { this.queued = true; this.atkBuf = 0; }
          else { // the pause branch: tapped after the move finished
            this.atkBuf = 0;
            const paused = !!mv.pause && this.can(mv.pause), next = paused ? mv.pause : (mv.quick && this.can(mv.quick) ? mv.quick : null);
            const perfect = paused && mv.glint !== undefined && Math.abs(this.moveT - mv.glint) < (this.perks.glint ? 0.17 : 0.085);
            if (next && (MOVES[next].air ? !this.grounded : this.grounded)) this.startMove(next, { pause: paused, perfect });
            else this.startMove(this.rootMove(inp), { root: true });
          }
        }
        if (this.move === mv) {
          if (this.queued && this.moveT >= mv.chainAt) {
            const next = mv.quick && this.can(mv.quick) ? mv.quick : null;
            if (next && (MOVES[next].air ? !this.grounded : this.grounded)) this.startMove(next, { quick: true });
            else if (this.moveT >= mv.dur) this.startMove(this.rootMove(inp), { root: true });
          } else if (inp.attackHeld && this.holdT > 0.24 && this.moveT >= mv.chainAt && this.grounded && !mv.air && mv.id !== 'lunge' && this.can('lunge')) {
            this.move = null; this.state = 'charge'; this.chargeT = 0; this.chargeCue = false; g.onCharge(this);
          } else if (this.moveT >= mv.dur && mv.glint !== undefined && mv.pause && this.can(mv.pause) && this.moveT - dt * this.tempo < mv.glint && this.moveT >= mv.glint) {
            this.rig.glint = 1; g.onGlint(this, false);
          }
        }
        if (this.move === mv) {
          // moving cancels the wind-up once the strike has finished
          if (this.moveT >= mv.dur && mx && mv.id !== 'dive') this.endMove();
          else if (this.moveT >= mv.expire) this.endMove();
        }
      }

      // ---------- gravity
      const mv = this.move;
      let grav = this.vy > 0 ? P.fallGrav : P.grav;
      if (mv && mv.air && mv.id !== 'dive' && this.moveT < 0.24 && this.airAtk <= 2) grav *= 0.3;
      if (mv && mv.id === 'dive') { if (this.moveT < 0.12) { this.vy = Math.min(this.vy, -90); grav = 0; } else { this.vy = 1180; grav = 0; this.vx = approach(this.vx, 0, 2000 * dt); } }
      if (mv && mv.dashMove && this.moveT < mv.dashMove.t) grav = 0;
      this.vy = Math.min(mv && mv.id === 'dive' ? 1300 : P.maxFall, this.vy + grav * dt);
      if (this.vy < 0 && !inp.jumpHeld && !this.jumpCut && this.sinceJump < 0.5 && !(mv && mv.selfLaunch)) { this.vy *= P.jumpCut; this.jumpCut = true; }

      moveBody(lvl, this, dt);

      // ---------- ledge mantle
      if (!this.grounded && this.vy > -160 && this.state !== 'hurt' && !(mv && mv.id === 'dive')) {
        const dir = this.hitWall || (mx !== 0 && !lvl.boxFree(this.x + mx * 3, this.y, this.hw, this.h) ? mx : 0);
        if (dir && (mx === dir || this.hitWall === dir && Math.abs(this.vx) < 1 && mx !== -dir)) this.tryMantle(lvl, dir);
      }
    }
    this.postStep(dt, wasGrounded, lvl);
  }

  postStep(dt, wasGrounded, lvl) {
    const g = this.g;
    if (this.grounded && !wasGrounded) {
      this.airJumps = this.maxAirJumps; this.airDash = true; this.airAtk = 0; this.whipT = 9;
      const hard = this.landV > 500;
      this.rig.squashV = hard ? 3.4 : 2.0;
      if (this.move && this.move.id === 'dive') { this.startMove('diveHit'); g.onSlam(this, true); }
      else if (this.move && this.move.air) this.endMove();
      g.onLand(this, this.landV);
    }
    if (this.y > lvl.pxH + 200 && !this.dead) this.die(0);

    // wading
    let wet = false;
    for (const w of lvl.water) if (this.x > w.x0 && this.x < w.x1 && this.y > w.y + 6 && this.y < (w.bed || w.y + 200) + 4) { wet = true; this.waterY = w.y; }
    if (wet && this.state !== 'dash') { this.vx *= Math.exp(-3.2 * dt); if (Math.abs(this.vx) > 60 && Math.random() < dt * 22) g.fx.spark(this.x + (Math.random() - 0.5) * 30, this.waterY, (Math.random() - 0.5) * 120, -90 - Math.random() * 120, '#ffe0c0', 0.35, 2); }
    if (wet !== this.inWater) { this.inWater = wet; g.fx.ring(this.x, this.waterY || this.y, 8, 46, '#ffe0c0', 0.4, 3, 0.25); for (let i = 0; i < 10; i++) g.fx.spark(this.x + (Math.random() - 0.5) * 36, this.waterY || this.y, (Math.random() - 0.5) * 200, -160 - Math.random() * 200, '#ffe6cc', 0.45, 2.2); g.sfx('splash'); }
    // world probes for the rig and shadow
    const gb = lvl.groundBelow(this.x, this.y - 2, 500);
    this.shadowY = this.y - 2 + (gb === Infinity ? 500 : gb);
    this.shadowSpan = lvl.supportSpan(this.x, this.shadowY + 2, 48);
    const cx = this.x + this.facing * 40;
    // headroom is about ceilings only: a sample that starts inside a wall says nothing about what is overhead
    const roof = (x) => (lvl.get(Math.floor(x / TILE), Math.floor((this.y - 6) / TILE)) === SOLID ? Infinity : lvl.ceilingAbove(x, this.y - 6, 220));
    this.headroom = Math.min(roof(cx), roof(this.x + this.facing * 14), roof(this.x));
    // how far ahead the nearest wall is at neck height, so the rig can lift its head instead of burying it
    let wa = 999, wb = 999;
    for (let d = 16; d <= 90; d += 6) if (!lvl.boxFree(this.x + this.facing * d, this.y - 44, 3, 70)) { wa = d; break; }
    for (let d = 16; d <= 64; d += 6) if (!lvl.boxFree(this.x - this.facing * d, this.y - 40, 3, 44)) { wb = d; break; }
    this.wallAhead = wa; this.wallBehind = wb;

    if (this.move && this.move.aimBase !== null && this.moveT < this.move.dur) this.aim = this.aimAt(this.move, false);
    this.rig.update(dt, this);
    if (this.state === 'attack' && this.move) this.strike(dt);
  }

  onPlatform(lvl) {
    const ty = Math.floor((this.y + 1) / TILE);
    const c0 = Math.floor((this.x - this.hw) / TILE), c1 = Math.floor((this.x + this.hw - 0.001) / TILE);
    let plat = false;
    for (let c = c0; c <= c1; c++) { const t = lvl.get(c, ty); if (t === SOLID) return false; if (t === PLAT) plat = true; }
    return plat;
  }

  tryMantle(lvl, dir) {
    const tx = Math.floor((this.x + dir * (this.hw + 3)) / TILE);
    const top = this.y - this.h;
    const r0 = Math.floor((top - 12) / TILE), r1 = Math.floor((this.y - 18) / TILE);
    for (let ty = r0; ty <= r1; ty++) {
      if (lvl.get(tx, ty) === SOLID) {
        if (lvl.get(tx, ty - 1) === SOLID) return false;
        const ledgeY = ty * TILE;
        const nx = dir > 0 ? tx * TILE + this.hw + 1 : (tx + 1) * TILE - this.hw - 1;
        if (!lvl.boxFree(nx, ledgeY - 0.01, this.hw, this.h)) return false;
        if (!lvl.boxFree(this.x, ledgeY - 0.01, this.hw, this.h)) return false;
        if (this.move) this.endMove();
        this.state = 'mantle'; this.stateT = 0; this.facing = dir;
        this.mantle = { t: 0, x0: this.x, y0: this.y, x1: nx, y1: ledgeY };
        this.g.onMantle(this);
        return true;
      }
    }
    return false;
  }

  // Sweep the kinematic strike points through the world and report contacts.
  strike(dt) {
    const m = this.move, t = this.moveT, rig = this.rig, g = this.g;
    let hit = null;
    for (const h of m.hits) if (t >= h.t0 && t <= h.t1) { hit = h; break; }
    const pts = [rig.kinCrown.x, rig.kinCrown.y, rig.kinHead.x, rig.kinHead.y, rig.kinMid.x, rig.kinMid.y, rig.kinMuzzle.x, rig.kinMuzzle.y];
    if (hit) {
      if (this.activeHit !== hit) { this.activeHit = hit; this.swingId++; this.prevPts = null; }
      const prev = this.prevPts || pts;
      const ex = this.perks.reach ? 7 : 0;
      const radii = [18 + ex, 15 + ex, 12 + ex, 11 + ex];
      g.strikeTest(this, hit, prev, pts, radii);
    } else this.activeHit = null;
    this.prevPts = pts;
    // feed the weapon trail a little before and after the active window
    const h0 = m.hits[0], hN = m.hits[m.hits.length - 1];
    const lead = m.thrust ? 0.012 : 0.05;
    if (t >= h0.t0 - lead && t <= hN.t1 + 0.04) g.fx.trail(rig.kinCrown.x, rig.kinCrown.y, m.thrust ? rig.kinMid.x : rig.kinTrail.x, m.thrust ? rig.kinMid.y : rig.kinTrail.y, this.perfect ? 'perfect' : m.trail || 'light', this.swingId * 8 + (m.thrust ? 1 : 0), rig.depth, rig.neckBaseW[0], rig.neckBaseW[1]);
    if (m.thrust && this.thrustT < m.thrust && t >= m.thrust) {
      const dx = rig.kinCrown.x - rig.kinMid.x, dy = rig.kinCrown.y - rig.kinMid.y, d = Math.hypot(dx, dy) || 1;
      g.onThrust(this, rig.kinCrown.x, rig.kinCrown.y, dx / d, dy / d, m);
    }
    this.thrustT = t;
  }

  draw(ctx) {
    // after a hit the hero blinks lightly: still the most readable thing on screen
    if (this.invuln > 0 && this.state !== 'dash' && !this.dead && Math.floor(this.invuln * 16) % 2 === 0) this.rig.alpha = 0.72; else this.rig.alpha = 1;
    ctx.save();
    if (this.stepLift > 0) ctx.translate(0, this.stepLift);
    // afterimages trail a dash and a charged lunge
    const streak = this.state === 'dash' || (this.move && this.move.dashMove && this.moveT < this.move.dashMove.t + 0.04);
    if (streak) {
      const dir = this.state === 'dash' ? this.dashDir : this.facing, a0 = this.rig.alpha, sh = this.shadowY;
      this.shadowY = undefined;
      for (let i = 3; i >= 1; i--) { ctx.save(); ctx.translate(-dir * i * 30, 0); this.rig.alpha = 0.07 + 0.07 * (3 - i); this.rig.draw(ctx, this); ctx.restore(); }
      this.rig.alpha = a0; this.shadowY = sh;
    }
    this.rig.draw(ctx, this);
    ctx.restore();
  }
}
