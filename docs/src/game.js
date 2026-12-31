// Game loop, run structure, camera, combat resolution and the frame renderer.
import { STEP, TILE, VIEW, PLAYER, COLORS, SCORE, STAGE_NAMES } from './config.js';
import { Board, boardConfig } from './board.js';
import { Input } from './input.js';
import { generateLevel } from './level.js';
import { BIOMES } from './levelart.js';
import { Stage3D } from './r3d/stage.js';
import { Mats } from './r3d/mats.js';
import { World3D } from './r3d/world.js';
import { Actors3D } from './r3d/actors.js';
import { Sky3D } from './r3d/sky.js';
import { Motes3D } from './r3d/motes.js';
import { Life3D } from './r3d/life.js';
import { Player } from './player.js';
import { makePalette } from './rig.js';
import { ENEMY_TYPES, Projectile, Ball } from './enemies.js';
import { Prop, Pickup, drawDoor } from './items.js';
import { FX } from './fx.js';
import { Hud, FONT_BODY, FONT_DISPLAY, roundRect } from './hud.js';
import { Menus, drawPattern } from './ui.js';
import { TEACHINGS, SCHOOL, loadMeta, saveMeta, applyTeaching } from './perks.js';
import { clamp, lerp, damp, sign, segBox, TAU, RNG, heartbeat } from './util.js';

const STAGES = [
  { biome: 'clay', name: 'THE CLAY QUARTER', sub: 'dusk, and the Harvest is in the streets' },
  { biome: 'stone', name: 'THE GRANITE ENCLOSURE', sub: 'night on the old terraces' },
  { biome: 'boss', name: 'THE SIGNAL STELE', sub: 'something tall is waiting' },
];

export class Game {
  constructor(canvas, params) {
    // two canvases: the world is drawn in 3D on the one behind; this one, on top, carries the HUD, the thumb
    // deck and the menus, and takes all the input
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.glCanvas = document.getElementById('gl');
    this.fxCanvas = document.getElementById('fx'); this.fxCtx = this.fxCanvas.getContext('2d');
    this.s3d = new Stage3D(this.glCanvas); this.s3d.mats = new Mats();
    this.actors3d = new Actors3D(this.s3d);
    this.params = params;
    this.input = new Input(canvas);
    this.fx = new FX();
    this.hud = new Hud(this);
    this.menus = new Menus(this);
    this.meta = loadMeta();
    this.unlockAll = params.get('unlock') === 'all'; // for trying things out: every technique as if learned
    this.applyShake();
    this.audio = null;
    this.player = new Player(this);
    this.enemies = []; this.projectiles = []; this.pickups = []; this.props = [];
    this.cam = { x: 0, y: 0, look: 0 };
    this.L = { play: { w: 1, h: 1 }, deckH: 0, scale: 1, viewW: 1, viewH: 1, dpr: 1, touch: false, safeL: 0, safeR: 0, w: 1, h: 1 };
    this.state = 'title'; this.stateT = 0; this.time = 0; this.hitstop = 0; this.slowT = 0;
    this.acc = 0; this.last = 0; this.manual = false; this.ftSum = 0; this.ftN = 0;
    // the display's own beat, timed at every refresh (see frame): the last sixteen gaps in milliseconds, whether the
    // screen is a fast one (120 Hz and up), the fastest rate seen, and which refresh is being let pass
    this.tk = { last: 0, ring: new Float64Array(16).fill(16.7), tmp: new Float64Array(16), i: 0, fast: false, hz: 0, flip: false };
    this.coarse = params.has('touch') || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.rateParam = params.get('rate'); // ?rate=full or ?rate=steady, for trying each
    // inside the phone app the shell knows how fast the panel can go, and is told which pace the game wants
    this.shellHz = 0; try { if (window.Shell && window.Shell.maxRate) this.shellHz = +window.Shell.maxRate() || 0; } catch (e) { /* no shell */ }
    this.tellShellRate();
    // picture quality: 0 is best. A phone starts one step down (its screen hides the difference, its battery does not);
    // either can be stepped down further while playing if frames run late. ?q=0..2 forces a tier.
    this.quality = params.has('q') ? clamp(+params.get('q') || 0, 0, 2) : (params.has('touch') || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) ? 1 : 0;
    this.s3d.setTier(this.quality);
    this.run = { seed: 1, depth: 0, cowries: 0, seeds: 0, kills: 0, time: 0, bestCombo: 0, score: 0, stagePts: 0, banked: [] };
    this.board = new Board(boardConfig(params));
    this.hurtFlash = 0; this.exitT = 0; this.fade = 1; this.fadeDir = -1; this.moteT = 0; this.pendingPick = 0; this.boss = null;
    this.regions = [];
    this.shareEl = document.getElementById('share');
    this.input.pointerUI = (x, y) => this.pointerDown(x, y);
    this.frameB = (t) => this.frame(t);
    window.addEventListener('resize', () => this.resize());
    this.resize();
    const seed = +(params.get('seed') || 0) || ((Math.random() * 1e9) | 0) + 1;
    this.newRun(seed, +(params.get('depth') || 0));
    if (params.has('play')) { this.state = 'play'; } else this.menus.show('title');
    this.ready = true;
  }

  // ------------------------------------------------------------ layout
  resize() {
    const c = this.canvas, L = this.L;
    { // A phone held upright still gets the game sideways: the picture's frame takes the screen's long side as its
      // width and is turned a quarter turn, so turning the phone is all there is to do, also with rotation locked.
      // (Turned clockwise, it reads upright for a phone turned anticlockwise, the way most people turn one.)
      const stage = c.parentElement, vw = window.innerWidth, vh = window.innerHeight, side = !!(stage && stage.id === 'stage' && this.coarse && !this.params.has('upright') && vh > vw * 1.1);
      if (stage && stage.id === 'stage') {
        if (side) { stage.style.width = vh + 'px'; stage.style.height = vw + 'px'; stage.style.transformOrigin = '0 0'; stage.style.transform = `translateX(${vw}px) rotate(90deg)`; }
        else if (this.sideways) { stage.style.width = ''; stage.style.height = ''; stage.style.transform = ''; }
      }
      this.sideways = side; this.input.sideways = side;
    }
    const w = Math.max(200, c.clientWidth), h = Math.max(120, c.clientHeight);
    const dpr = clamp(+(this.params.get('dpr') || 0) || window.devicePixelRatio || 1, 1, this.quality === 0 ? 2 : this.quality === 1 ? 1.5 : 1);
    // sizing a canvas wipes it, so it is only done when the size really changes
    let wiped3d = false;
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr), wiped = c.width !== cw || c.height !== ch;
    if (wiped) { c.width = cw; c.height = ch; }
    L.dpr = dpr; L.w = w; L.h = h;
    L.touch = this.input.touchMode || this.params.has('touch') || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    L.portrait = h > w * 1.1;
    L.deckH = L.touch ? Math.round(clamp(h * 0.28, 92, 150)) : 0;
    L.play = { w, h: h - L.deckH };
    L.viewH = +(this.params.get('vh') || 0) || VIEW.heightFor(L.play.w / L.play.h, L.touch); // ?vh= is a look-dev aid: a closer or wider lens
    L.scale = L.play.h / L.viewH; L.viewW = L.play.w / L.scale;
    // the floor sits four fifths of the way down the playfield; lower still on a phone, where height is scarce
    this.camLift = L.viewH * (L.touch && L.viewH < 500 ? 0.33 : 0.3);
    this.fx.shakeLens = clamp(L.viewH / 680, 0.6, 1); // (shake is sized against the picture: a closer lens does not make it larger)
    this.input.stickRadius = L.touch ? clamp(L.deckH * 0.3, 30, 54) : 52;
    // the sky strips are rebuilt only when they would have to be stretched (a bigger window), never when a
    // quality step makes the canvas smaller: what is there is then already sharper than needed
    // the 3D picture fills the playfield only; the thumb deck below it is drawn on the overlay
    this.glCanvas.style.height = L.play.h + 'px';
    { // the light-effects layer covers the playfield too; it is soft by nature, so it never needs more than 1.5x density
      const fd = Math.min(dpr, 1.5), fw = Math.round(w * fd), fh = Math.round(L.play.h * fd), fc = this.fxCanvas;
      fc.style.height = L.play.h + 'px'; this.fxDpr = fd;
      if (fc.width !== fw || fc.height !== fh) { fc.width = fw; fc.height = fh; }
    }
    if (this.s3d.resize(w, L.play.h, dpr)) wiped3d = true;
    // a wiped canvas must never reach the screen (a resize arrives between frames, a quality step after the
    // frame is drawn): paint it again at once
    if ((wiped || wiped3d) && this.ready) { try { this.render(); } catch (err) { /* the next frame draws it */ } }
  }

  // ------------------------------------------------------------ run and level setup
  newRun(seed, depth = 0) {
    // score: what this cycle has come to so far. stagePts: the part of it earned in the stage being played, not yet
    // banked. banked: the finished stages of this cycle, { k: biome, pts }.
    this.run = { seed, depth, cowries: 0, seeds: 0, kills: 0, time: 0, bestCombo: 0, score: 0, stagePts: 0, banked: [] };
    const p = this.player = new Player(this), up = this.meta.up;
    p.maxFlasks += up.flask || 0; p.maxHp += (up.hp || 0) * 15; p.hp = p.maxHp; p.power += (up.power || 0) * 0.08;
    if (up.lesson) { const rng = new RNG(seed); applyTeaching(p, rng.pick(TEACHINGS.filter((t) => t.id !== 'wind')).id); }
    if (this.hasTech('triple')) { p.maxAirJumps = 2; p.airJumps = 2; }
    this.loadLevel();
  }
  // what has been learned at the staff school (kept between runs)
  hasTech(id) { return this.unlockAll || !!this.meta.tech[id]; }
  learn(id) { const t = SCHOOL.find((q) => q.id === id); if (!t || this.hasTech(id) || this.run.cowries < t.cost || (t.needs && !this.hasTech(t.needs))) return false; this.run.cowries -= t.cost; this.meta.tech[id] = 1; saveMeta(this.meta); if (id === 'triple') { this.player.maxAirJumps = Math.max(this.player.maxAirJumps, 2); this.player.airJumps = this.player.maxAirJumps; } return true; }
  stage() { return STAGES[this.run.depth % STAGES.length]; }
  loadLevel() {
    const r = this.run, st = this.stage(), tier = Math.floor(r.depth / STAGES.length);
    this.level = generateLevel(r.seed + r.depth * 101, st.biome, r.depth, { heli: this.hasTech('heli'), triple: this.hasTech('triple') });
    this.teachBoards();
    if (this.world3d) this.world3d.dispose();
    this.actors3d.clear();
    if (this.sky3d) this.sky3d.dispose();
    this.s3d.setLook(this.level.biome);
    this.sky3d = new Sky3D(this.s3d, this.level.biome, r.seed + r.depth * 7);
    if (this.motes3d) this.motes3d.dispose();
    this.motes3d = new Motes3D(this.s3d, this.level.biome);
    this.world3d = new World3D(this.s3d, this.level);
    if (this.life3d) this.life3d.dispose();
    this.life3d = new Life3D(this.s3d, this.level, this.world3d);
    this.biome = BIOMES[this.level.biome] || BIOMES.clay;
    this.enemies = []; this.projectiles = []; this.pickups = []; this.props = []; this.boss = null;
    this.fx.clear();
    for (const s of this.level.spawns) {
      const C = ENEMY_TYPES[s.type]; if (!C) continue;
      const en = new C(this, s.x, s.y);
      en.hp = en.maxHp = Math.round(en.maxHp * (1 + r.depth * 0.22 + tier * 0.3)); en.dmg = Math.round(en.dmg * (1 + r.depth * 0.12 + tier * 0.2));
      if (en.isBoss) this.boss = en;
      this.enemies.push(en);
    }
    for (const it of this.level.items) this.props.push(new Prop(it.type, it.x, it.y));
    const p = this.player;
    p.spawn(this.level.start.x, this.level.start.y);
    p.flasks = p.maxFlasks; if (p.perks.wind) p.windReady = true;
    p.rig.pal = makePalette(this.biome.ambient, this.biome.ambientAmt);
    this.cam.x = p.x; this.cam.y = p.y - this.camLift; this.cam.look = 0;
    this.refY = this.level.start.y - this.camLift;
    this.clampCam();
    this.exitT = 0; this.fade = 1; this.fadeDir = -1; this.pendingPick = 0;
    this.hud.say(st.name, tier ? `${st.sub}, and harder` : st.sub, 3.2);
    if (this.audio) { this.audio.setMood(st.biome); this.audio.unduck(); }
    this.musicT = 0;
  }

  // ------------------------------------------------------------ flow
  begin() { if (this.state !== 'title') return; this.menus.close(); this.state = 'play'; this.stateT = 0; if (this.audio) { this.audio.start(); this.audio.setMood(this.stage().biome); } this.sfx('start'); this.fullIfSet(); }
  // Straight to the arena, to learn the boss: you arrive as you would after two districts (two teachings), and
  // the bout banks nothing and counts for nothing.
  practice() {
    if (this.state !== 'title') return;
    this.menus.close(); this.startPractice(this.run.seed);
    this.state = 'play'; this.stateT = 0;
    if (this.audio) { this.audio.start(); this.audio.setMood(this.stage().biome); }
    this.fullIfSet();
    this.sfx('start');
  }
  startPractice(seed) {
    this.newRun(seed, 2); this.run.practice = true;
    const p = this.player, rng = new RNG(seed + 77);
    for (const t of rng.shuffle(TEACHINGS.filter((q) => !p.perks[q.id])).slice(0, 2)) applyTeaching(p, t.id);
    p.hp = p.maxHp; p.flasks = p.maxFlasks; if (p.perks.wind) p.windReady = true;
    this.hud.say(this.stage().name, 'a practice bout: nothing is kept', 3.2);
  }
  pause() { if (this.state === 'play' && !this.menus.open) { this.menus.show('pause'); this.sfx('tick'); } }
  resume() { this.menus.close(); this.fullIfSet(); }
  // ---- full screen. In a phone's browser the address bar and the status bar take a fifth of a sideways screen, so
  // on a touch screen the game asks for the whole screen when play begins or resumes (FULL SCREEN in the pause menu
  // turns that off, or on for a PC). Nothing is asked where the game already has the screen (opened from a home
  // screen icon, or inside the phone app), where it is a guest in another page, or on an iPhone or iPad, where the
  // way to a full screen is Add to Home Screen.
  canFull() {
    try {
      // (worked out once, before the game has ever taken the screen: the display-mode test below is also true while
      // it has, and asked again then it would say that there is nothing to offer)
      if (this.fullOk === undefined) {
        const el = document.documentElement, apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const own = !!window.Shell || navigator.standalone === true || window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
        this.fullOk = !!document.fullscreenEnabled && !!el.requestFullscreen && window.top === window && !own && !apple;
      }
      return this.fullOk;
    } catch (e) { return false; }
  }
  isFull() { return !!document.fullscreenElement; }
  // an iPhone or iPad showing the game in a browser tab: Safari gives a page the whole screen only from the home screen
  appleTab() { try { if (this.apple === undefined) this.apple = (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) && navigator.standalone !== true && window.top === window; return this.apple; } catch (e) { return false; } }
  fullSet() { return this.meta.full === 1 || (this.meta.full !== 0 && this.coarse); }
  // (while the browser changes the screen the picture jumps, so the world holds still for a moment)
  fullIfSet() { if (this.canFull() && this.fullSet() && !this.isFull()) { this.fullWanted = true; this.hitstop = Math.max(this.hitstop, 0.6); this.tryFull(false); } }
  // A browser grants the whole screen only while it is handling a press, and for a finger that means the moment it
  // lifts: so the wish is kept, and carried out there (boot() calls this at each release).
  tryFull(release) {
    if (!this.fullWanted) return;
    if (!this.canFull() || this.isFull()) { this.fullWanted = false; return; }
    const ua = navigator.userActivation;
    if (ua ? !ua.isActive : !release) return;
    this.fullWanted = false;
    try {
      const p = document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      // with the whole screen, a phone can also be held to the sideways picture whatever its rotation setting says
      const lock = () => { try { const o = screen.orientation; if (this.coarse && o && o.lock) { const q = o.lock('landscape'); if (q && q.catch) q.catch(() => {}); } } catch (e) { /* not offered: nothing changes */ } };
      if (p && p.then) p.then(lock, () => {}); else lock();
    } catch (e) { /* refused: the game plays on as it was */ }
  }
  toggleFull() {
    if (!this.canFull()) return;
    // (it is the setting that is flipped, not the state of the screen: after a swipe has taken the screen back the
    // setting is still on, and one press turns it off for good)
    if (this.fullSet()) { this.meta.full = 0; this.fullWanted = false; if (this.isFull()) try { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } }
    else { this.meta.full = 1; this.fullWanted = true; this.tryFull(false); }
    saveMeta(this.meta);
  }
  toggleMute() { if (this.audio) { this.audio.setMuted(!this.audio.muted); this.meta.muted = this.audio.muted; saveMeta(this.meta); } }
  // screen shake: full, gentle or off (kept between visits)
  applyShake() { this.fx.shakeScale = [1, 0.55, 0][this.meta.shake || 0]; }
  // The frame rate. On a fast screen the game by default draws on every second refresh: an even 60 on a 120 Hz
  // phone, which it can hold without heating up, and which stays the same when the panel drops to 60 by itself
  // and climbs back at a touch. FULL draws on every refresh. A phone starts steady, a desktop at full.
  fullRate() { if (this.rateParam) return this.rateParam === 'full'; const m = this.meta.rate; return m === 1 || (m === undefined && !this.coarse); }
  fastHz() { return Math.max(this.shellHz, this.tk.hz); }
  tellShellRate() { try { if (window.Shell && window.Shell.rate) window.Shell.rate(this.fullRate() ? 1 : 0); } catch (e) { /* no shell */ } }
  toggleRate() { this.meta.rate = this.fullRate() ? 0 : 1; saveMeta(this.meta); this.tellShellRate(); this.sfx('tick'); }
  toggleShake() { this.meta.shake = ((this.meta.shake || 0) + 1) % 3; saveMeta(this.meta); this.applyShake(); if (this.meta.shake !== 2) this.fx.shake(0.6); }
  abandon() { this.menus.close(); this.endCycle('left'); this.bank(); this.newRun(((Math.random() * 1e9) | 0) + 1); this.state = 'title'; this.menus.show('title'); }
  bank() { const m = this.meta; if (this.run.practice) { this.run.seeds = 0; return; } m.seeds += this.run.seeds; this.run.seeds = 0; m.best = Math.max(m.best, this.run.depth); m.bestScore = Math.max(m.bestScore || 0, this.run.score || 0); m.runs++; saveMeta(m); }
  restart(win) {
    this.menus.close();
    if (this.run.practice) this.startPractice(this.run.seed);
    else if (win) { this.newCycle(); this.state = 'rest'; this.openRest(); return; } else this.newRun(((Math.random() * 1e9) | 0) + 1);
    this.state = 'play'; this.stateT = 0;
  }
  openRest() {
    const p = this.player, rng = new RNG(this.run.seed + this.run.depth * 13 + 3);
    const pool = rng.shuffle(TEACHINGS.filter((t) => !p.perks[t.id])).slice(0, 3);
    const next = STAGES[(this.run.depth + 1) % STAGES.length];
    // A teaching is the prize for bringing a boss down: there it is free. At an ordinary gate one can be bought, or left.
    const free = this.level.biome === 'boss';
    this.menus.show('rest', { choices: pool, picked: pool.length ? null : 'none', free, price: 70, bought: 0, tab: 'shade', next: 'WALK ON TO ' + next.name });
  }
  leaveRest() { this.menus.close(); this.run.depth++; this.loadLevel(); this.state = 'play'; this.stateT = 0; }

  // ------------------------------------------------------------ loop
  start() { requestAnimationFrame(this.frameB); }
  frame(t) {
    { // every refresh is timed, also the ones let pass: the middle value of the last sixteen gaps is the display's beat
      const tk = this.tk, tg = t - tk.last; tk.last = t;
      if (tg > 0 && tg < 100) {
        tk.ring[tk.i] = tg; tk.i = (tk.i + 1) & 15;
        const s = tk.tmp; s.set(tk.ring); s.sort(); const mid = (s[7] + s[8]) / 2;
        if (mid < 10) tk.fast = true; else if (mid > 11.5) tk.fast = false;
        // (the fast rate is named from a long average, so a few hurried refreshes do not turn 120 into 129)
        if (tk.fast) { tk.fastMs = tk.fastMs ? tk.fastMs + (mid - tk.fastMs) * 0.02 : mid; const hz = 1000 / tk.fastMs; tk.hz = [120, 144, 165, 240].find((r) => Math.abs(hz - r) < r * 0.1) || Math.round(hz / 5) * 5; }
      }
      // steady pace on a fast screen: every second refresh is let pass, untouched
      if (tk.fast && !this.manual && !this.fullRate()) { tk.flip = !tk.flip; if (tk.flip) { requestAnimationFrame(this.frameB); return; } } else tk.flip = false;
    }
    const gap = (t - this.last) / 1000 || 0, dt = this.pace(gap); this.last = t;
    if (this.input.touchMode && !this.L.deckH) this.resize();
    // one bad frame must never stop the game: report it once and carry on
    const w0 = performance.now();
    try {
      this.input.poll();
      if (!this.manual) this.advance(dt);
      this.render();
    } catch (err) {
      this.acc = 0; this.input.consume();
      try { this.ctx.restore(); this.ctx.restore(); this.ctx.restore(); } catch (e) { /* ignore */ }
      if (!this.reported) { this.reported = true; console.error(err); }
      this.errors = (this.errors || 0) + 1;
    }
    // If frames run long, step the quality down once (never back up): lower pixel ratio, then fewer glows.
    // Step down only when this game is what makes frames late: long gaps between frames AND real time spent
    // drawing. A display or a power-saving mode that simply runs at 30 frames a second is left at full quality.
    if (!this.manual && dt > 0) {
      this.ftSum += Math.min(0.25, gap); this.wkSum = (this.wkSum || 0) + (performance.now() - w0); this.ftN++;
      if (this.ftN >= 120) {
        const avg = this.ftSum / this.ftN, work = this.wkSum / this.ftN; this.ftSum = 0; this.wkSum = 0; this.ftN = 0;
        // Frames running late: step the picture down one tier (fewer pixels, a smaller shadow map, then no
        // shadows). If a step changes nothing, it is the display or a power-saving mode that sets the pace,
        // not the picture, and the next step is not taken.
        const slow = avg > 0.0215 || work > 12, capped = this.quality > 0 && this.lastAvg && Math.abs(avg - this.lastAvg) < 0.0025 && avg < 0.04 && work < 12;
        if (this.quality < 2 && this.time > 4 && slow && !capped) { this.lastAvg = avg; this.quality++; this.applyQuality(); }
      }
    }
    requestAnimationFrame(this.frameB);
  }
  applyQuality() { this.s3d.setTier(this.quality); this.resize(); }
  // A display shows its frames evenly, but the times a phone reports for them wander by a few milliseconds.
  // Taken at their word, those times made one frame cover half the usual stretch of game time and the next one
  // half as much again: the whole picture juddered, worst where things move fastest. So the display's own
  // period is learned from the frames themselves, and a frame that lands near one, two or three periods is
  // counted as exactly that.
  paceReset() { this.period = 0; this.paceOff = 0; }
  pace(gap) {
    if (!(gap > 0)) return 0;
    if (gap > 0.25) { this.paceOff = 0; return 0.05; } // back from a hidden tab, or a long stall: one capped step on
    if (!this.period) { this.period = gap; this.paceOff = 0; }
    const P = this.period, k = Math.round(gap / P);
    if (k >= 1 && k <= 3 && Math.abs(gap - k * P) < P * 0.3) {
      this.paceOff = 0;
      this.period += (gap / k - P) * 0.04; // (every fitting frame refines the period, also one that spans two or three)
      return Math.min(0.05, k * P);
    }
    // a run of frames that fit no whole number of periods: the display, or the load, has changed pace
    if (++this.paceOff > 20) { this.period = gap; this.paceOff = 0; }
    return Math.min(0.05, gap);
  }
  // The world moves on by exactly the time that passed, in equal steps as near to STEP as divide it: two at 60
  // frames a second, one at 90 or 120. (Counting out fixed steps from a running remainder, as before, gave a short
  // frame and then a long one whenever a frame time wandered, and never ran evenly on a display that is not at 60.)
  advance(dt) {
    if (!(dt > 0)) return;
    const n = clamp(Math.round(dt / STEP), 1, 6), h = dt / n;
    for (let i = 0; i < n; i++) { this.step(h); this.input.consume(); }
  }
  stepN(n) { for (let i = 0; i < n; i++) { this.input.poll(); this.step(STEP); this.input.consume(); } }

  step(dt) {
    const e = this.input.edges;
    this.stateT += dt; this.time += dt;
    this.fade = clamp(this.fade + this.fadeDir * dt * 2.2, 0, 1);
    this.fx.tickShake(dt);
    if (e.mute) this.toggleMute();
    if (this.menus.open) {
      this.menus.update(dt, this.input);
      if (this.state === 'title') { this.fx.update(dt); this.player.rig.update(dt, this.player); }
      this.hud.update(dt);
      return;
    }
    if (this.state === 'play') {
      if (e.pause) { this.pause(); return; }
      this.run.time += dt;
      this.stepWorld(dt);
      if (this.pendingPick > 0) { this.pendingPick -= dt; if (this.pendingPick <= 0) this.menus.show('pick'); }
    } else if (this.state === 'dead') {
      this.stepWorld(dt * (this.stateT < 1.3 ? 0.3 : 1));
      if (this.stateT > 1.7 && !this.menus.open) { this.bank(); this.menus.selInit = false; this.menus.show('dead', { win: false }); }
    } else if (this.state === 'won') {
      this.stepWorld(dt * (this.stateT < 1.6 ? 0.25 : 1));
      if (this.stateT > 3.2 && !this.menus.open) { if (!this.run.practice) this.meta.wins++; this.bank(); this.menus.selInit = false; this.menus.show('dead', { win: true }); }
    } else if (this.state === 'exit') {
      this.stepWorld(dt);
      // time to read what was banked (a press moves on), then the street fades and the rest stop opens
      if (this.stateT > 0.7 && this.stateT < 2.3 && (e.confirm || e.attack || e.jump)) this.stateT = 2.3;
      if (this.stateT > 2.3) this.fadeDir = 1;
      if (this.stateT > 2.8) { this.state = 'rest'; this.openRest(); }
    }
    this.hud.update(dt);
  }

  stepWorld(dt) {
    const p = this.player, inp = this.input;
    if (this.hitstop > 0) {
      // the world holds still, but the white hit flash on a machine still burns out, so the struck pose is readable
      this.hitstop -= dt; p.buffer(inp); this.fx.update(dt * 0.12); this.fx.burnFlashes(dt * 0.88);
      for (const en of this.enemies) if (en.flash > 0) en.flash = Math.max(0, en.flash - dt * 17);
      return;
    }
    if (this.slowT > 0) { this.slowT -= dt; dt *= 0.35; }
    p.update(dt, inp);
    const ax0 = this.cam.x - this.L.viewW * 0.5 - 520, ax1 = this.cam.x + this.L.viewW * 0.5 + 520;
    for (const en of this.enemies) if ((en.x > ax0 && en.x < ax1) || en.isBoss) en.update(dt);
    this.separate(dt);
    for (const pr of this.projectiles) pr.update(dt, this);
    for (const pk of this.pickups) pk.update(dt, this);
    for (const it of this.props) it.update(dt);
    // Thorn Hide: a dash that passes through a machine cuts it
    if (p.state === 'dash' && p.perks.thorn) {
      const b = p.hurtbox;
      for (const en of this.enemies) { if (en.dead || en.lastDash === p.dashId) continue; const h = en.hurtbox; if (b.x0 < h.x1 && b.x1 > h.x0 && b.y0 < h.y1 && b.y1 > h.y0) { en.lastDash = p.dashId; this.damageEnemy(en, { dmg: 14, kx: 30, ky: -60, stop: 0.03, shake: 0.15, tag: 'light' }, p.dashDir, en.x, en.cy, false); } }
    }
    this.fx.update(dt);
    this.moteT -= dt;
    if (this.moteT <= 0) {
      this.moteT = 0.09;
      const L = this.L, mx = this.cam.x + (Math.random() - 0.5) * L.viewW * 1.1, my = this.cam.y + (Math.random() - 0.5) * L.viewH;
      this.fx.mote(mx, my, -8 + Math.random() * 22, -9 + Math.random() * 8, Math.random() < 0.8 ? this.biome.lamp : this.biome.tech, 3 + Math.random() * 3, 0.7 + Math.random() * 1.1);
    }
    // a machine struck down stays on screen through the freeze of the blow that killed it, then breaks apart
    if (this.hitstop <= 0) for (let i = this.enemies.length - 1; i >= 0; i--) if (this.enemies[i].dead) { this.onEnemyKilled(this.enemies[i]); this.enemies.splice(i, 1); }
    this.projectiles = this.projectiles.filter((q) => !q.dead);
    this.pickups = this.pickups.filter((q) => !q.dead);
    this.props = this.props.filter((q) => !q.dead);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 4);
    // badly hurt, her heart is heard and sweat flies from her
    if (!p.dead && p.hp < p.maxHp * 0.3) {
      if (this.time >= (this.heartAt || 0)) { this.heartAt = this.time + 1 / 1.35; this.sfx('heart'); }
      if (this.time >= (this.sweatAt || 0)) { this.sweatAt = this.time + 0.42 + Math.random() * 0.3; const hx = p.x + p.facing * (26 + Math.random() * 16), hy = p.y - 118 - Math.random() * 26; this.fx.spark(hx, hy, p.facing * (30 + Math.random() * 50), -70 - Math.random() * 60, '#d6efff', 0.5, 2.4); }
    }
    this.run.bestCombo = Math.max(this.run.bestCombo, p.comboCount);
    // a string that has run out is added up for her: what it reached and what it earned
    if (p.comboCount === 0 && this.comboWas >= 5 && !p.dead) this.fx.text(p.x, p.y - 190, `${this.comboWas} HIT COMBO  +${this.comboPts}`, COLORS.sun, 15, 1.1);
    if (p.comboCount === 0) this.comboPts = 0;
    this.comboWas = p.comboCount;
    // the music thickens while machines are hunting you
    this.musicT -= dt;
    if (this.musicT <= 0 && this.audio) { this.musicT = 0.3; let hot = 0; for (const en of this.enemies) if (!en.dead && en.state !== 'idle' && en.state !== 'sleep' && Math.abs(en.x - p.x) < 700) hot++; this.audio.setIntensity(this.boss ? 1 : clamp(hot / 2, 0, 1)); }
    this.updateCam(dt);
    if (this.state === 'play' && !this.boss) {
      const ex = this.level.exit;
      if (Math.abs(p.x - ex.x) < 34 && Math.abs(p.y - ex.y) < 20 && p.grounded) { this.exitT += dt; if (this.exitT > 0.3) { this.state = 'exit'; this.stateT = 0; this.sfx('door'); this.projectiles.length = 0; this.bankStage(SCORE.gate); } } else this.exitT = 0;
    }
  }

  // The boss is a body, not a backdrop: the hero cannot walk into it and is eased out of it after a leap or a
  // dash (which still pass through), so the two never merge into one shape and every strike stays readable.
  // The gap is a neck's length: bodies apart, the head reaching across. Cornered against a wall, the boss gives way.
  separate(dt) {
    const b = this.boss, p = this.player;
    if (!b || b.dead || p.dead || p.state === 'dash' || (p.move && p.move.id === 'lunge') || !b.grounded || b.state === 'sleep' || Math.abs(p.y - b.y) > 96) return;
    const dx = p.x - b.x, ad = Math.abs(dx), min = 104;
    if (ad >= min) return;
    const s = ad < 2 ? -p.facing : Math.sign(dx), push = Math.min(min - ad, 560 * dt), nx = p.x + s * push;
    if (this.level.boxFree(nx, p.y - 1, p.hw, p.h - 2)) p.x = nx; else b.x -= s * push;
  }

  updateCam(dt) {
    const p = this.player, c = this.cam;
    const arena = this.level.biome === 'boss'; // one room: the camera keeps to the floor line and barely leads
    c.look = damp(c.look, arena ? 0 : p.facing * 80 + clamp(p.vx * 0.16, -50, 50), 2.6, dt);
    let tx = p.x + c.look;
    if (arena) {
      // In the arena the view is lazy. It frames a point between the two fighters, nearer the hero, and stays where
      // it is while that point keeps to the middle of the picture: a fight at close quarters is watched by a still
      // camera, and it only travels when the fight does.
      const f = this.boss && !this.boss.dead ? p.x * 0.7 + this.boss.x * 0.3 : p.x, slack = Math.min(180, this.L.viewW * 0.11);
      tx = f > c.x + slack ? f - slack : f < c.x - slack ? f + slack : c.x;
    }
    // holding down while standing still lets you look below a ledge before you drop
    this.peek = damp(this.peek || 0, p.grounded && p.downHeld && Math.abs(p.vx) < 5 && !p.move ? 1 : 0, 5, dt);
    // on a spire's balcony, or at its foot, the view lifts to show what is higher
    { let up = 0; if (p.grounded || p.state === 'heli') for (const dcr of this.level.decor) if (dcr.type === 'spire' && Math.abs(p.x - dcr.x) < 190) { const crown = dcr.rows[dcr.rows.length - 1] * TILE; up = p.y <= crown + 40 ? 0 : p.y < dcr.y - 3 * TILE ? 200 : 90; break; } this.lookUp = damp(this.lookUp || 0, up, 2.2, dt); } // nothing is higher than the crown: there the view settles back
    // where the ground falls away nearby (a roof edge, a terrace, a quay) the view tips down so the way below shows
    if (p.grounded) {
      const lv = this.level; let drop = 0;
      for (const dx of [-210, -130, -60, 60, 130, 210]) { const x = p.x + dx; if (lv.get(Math.floor(x / TILE), Math.floor((p.y - 6) / TILE)) === 1) continue; const d = lv.groundBelow(x, p.y - 6, 300); drop = Math.max(drop, d === Infinity ? 300 : d); }
      this.dropWant = clamp((drop - 44) * 0.5, 0, this.L.viewH * 0.16);
    }
    if (arena) this.dropWant = 0;
    this.dropBias = damp(this.dropBias || 0, this.dropWant || 0, 2.2, dt);
    c.x = damp(c.x, tx, arena ? 4 : 9, dt);
    // whatever the framing wants, the hero stays well inside the picture
    const half = this.L.viewW / 2 - Math.min(150, this.L.viewW * 0.14);
    c.x = clamp(c.x, p.x - half, p.x + half);
    if (arena) {
      // the floor line stays put; the view only rises, gently, when the hero is high above it
      const fy = this.level.start.y, ty = fy - this.camLift - clamp((fy - p.y - 150) * 0.5, 0, 140);
      c.y = damp(c.y, ty, 3.5, dt);
    } else {
      const ty = p.y - this.camLift + this.peek * 130 + this.dropBias - (this.lookUp || 0);
      const dy = ty - c.y;
      if (p.grounded || Math.abs(dy) > 96) c.y = damp(c.y, p.grounded ? ty : ty - Math.sign(dy) * 96, p.grounded ? 6 : 9, dt);
    }
    this.clampCam();
  }
  clampCam() {
    const c = this.cam, L = this.L, lvl = this.level;
    // a sliver of the end wall shows, so nobody standing against it is cut off; the earth is drawn on below the last
    // row, so the view may dip under it
    const x0 = L.viewW / 2 + TILE * 1.5, x1 = lvl.pxW - L.viewW / 2 - TILE * 1.5, y0 = L.viewH / 2, y1 = lvl.pxH + 5 * TILE - L.viewH / 2;
    // A view wider than the level (a very short, wide window in the boss's court) has nowhere to go and sits on the
    // middle. Left to the clamp, the two limits cross and the view is thrown from one to the other on alternate steps.
    c.x = x0 > x1 ? lvl.pxW / 2 : clamp(c.x, x0, x1);
    c.y = y0 > y1 ? (y0 + y1) / 2 : clamp(c.y, y0, y1);
  }

  // ------------------------------------------------------------ combat resolution
  strikeTest(p, hit, prev, pts, radii) {
    const dirTo = (x) => sign(x - p.x) || p.facing;
    const test = (b) => { for (let i = 0; i < 4; i++) if (segBox(prev[i * 2], prev[i * 2 + 1], pts[i * 2], pts[i * 2 + 1], b.x0, b.y0, b.x1, b.y1, radii[i])) return true; return false; };
    let landed = false;
    for (const en of this.enemies) {
      if (en.dead || en.lastSwing === p.swingId) continue;
      const b = en.hurtbox;
      if (!test(b)) continue;
      en.lastSwing = p.swingId; landed = true;
      this.damageEnemy(en, hit, dirTo(en.x), clamp(pts[0], b.x0, b.x1), clamp(pts[1], b.y0, b.y1), p.perfect);
    }
    for (const it of this.props) {
      if (it.dead || it.lastSwing === p.swingId) continue;
      const b = it.hurtbox;
      if (!test(b)) continue;
      it.lastSwing = p.swingId;
      const cx = clamp(pts[0], b.x0, b.x1), cy = clamp(pts[1], b.y0, b.y1);
      const r = it.hit(this, hit, dirTo(it.x), cx, cy, p.power * (p.perfect ? 1.5 : 1));
      if (r) { landed = true; this.fx.flash(cx, cy, hit.tag === 'light' ? 16 : 26, '#ffe2a8'); this.fx.sparks(cx, cy, dirTo(it.x), -0.4, 5, '#ffd9a0'); this.hitstop = Math.max(this.hitstop, hit.stop * 0.6); this.fx.shake(hit.shake * 0.5); this.sfx(hit.tag === 'light' ? 'hitLight' : 'hitHeavy'); p.hitLanded = true; }
    }
    for (const pr of this.projectiles) {
      if (pr.reflected || pr.dead || pr.solid) continue;
      if (Math.hypot(pr.x - pts[0], pr.y - pts[1]) < 32 || Math.hypot(pr.x - pts[2], pr.y - pts[3]) < 30) {
        if (pr.ball) { pr.reflected = true; pr.life = 2; pr.vx = p.facing * 460; pr.vy = -220; pr.t = 0; } else this.turnBack(pr, 1.5);
        this.fx.flash(pr.x, pr.y, 22, '#9ff'); this.fx.ring(pr.x, pr.y, 4, 30, '#9ff', 0.2, 3); this.hitstop = Math.max(this.hitstop, 0.05); this.sfx('parry');
        this.fx.text(pr.x, pr.y - 20, 'RETURNED', COLORS.cyan, 13);
      }
    }
    if (hit.slam && (hit.shock || p.perks.shock) && !p.slamDone && (landed || p.rig.kinCrown.y > p.y - 34)) { p.slamDone = true; this.onSlam(p, false); }
  }

  damageEnemy(en, hit, dir, x, y, perfect) {
    const p = this.player;
    let mult = p.power * (perfect ? (p.perks.glint ? 1.75 : 1.5) : 1);
    if (p.movePause && p.perks.patient) mult *= 1.35;
    if (p.perks.bane && (en.state === 'stagger' || en.state === 'launched' || en.state === 'down')) mult *= 1.3;
    const res = en.takeHit(hit, dir, mult);
    if (!res) return;
    if (res.blocked) {
      this.fx.sparks(x, y, -dir, -0.5, 9, '#bfe8ff', 380); this.fx.flash(x, y, 18, '#bfe8ff');
      this.fx.text(x, y - 26, 'GUARD', '#bfe8ff', 13);
      this.hitstop = Math.max(this.hitstop, 0.05); this.fx.shake(0.12);
      if (p.grounded) p.vx = -p.facing * 150;
      this.sfx('clang');
      return;
    }
    p.hitLanded = true;
    const heavy = hit.tag !== 'light';
    const col = perfect ? '#9ffff0' : heavy ? '#ffd27a' : '#fff3d6';
    this.fx.flash(x, y, heavy ? 23 : 14, perfect ? '#9ffff0' : '#ffe2a8', heavy ? 0.1 : 0.075);
    this.fx.sparks(x, y, dir, hit.ky < -200 ? -1.4 : -0.25, heavy ? 12 : 6, col, heavy ? 520 : 380);
    if (heavy) this.fx.ring(x, y, 6, 46, col, 0.22, 4);
    this.fx.text(x, y - 22, String(res.dmg) + (perfect ? '!' : ''), col, heavy ? 22 : 15);
    // a lone heavy blow freezes the frame for its full length; in a fast string each freeze is shorter, so a long
    // exchange (the boss above all) keeps moving
    const since = this.time - (this.lastStopT === undefined ? -9 : this.lastStopT), ease = clamp(0.4 + 0.6 * since / 0.55, 0.4, 1);
    this.lastStopT = this.time;
    this.hitstop = Math.max(this.hitstop, hit.stop * (perfect ? 1.3 : 1) * ease, res.killed ? 0.09 : 0);
    this.fx.shake(hit.shake * (perfect ? 1.25 : 1));
    p.comboCount++; p.comboTimer = 2.4; this.hud.comboPop = 1;
    { // points: more for a heavy blow, more for one struck on the beat, and all of it times the string's worth
      const pts = Math.round((heavy ? 20 : 10) * (perfect ? 1.5 : 1) * this.comboMult(p.comboCount)); this.addScore(pts);
      if (p.comboCount % 10 === 0) { this.fx.text(p.x, p.y - 196, `${p.comboCount} HITS  x${this.comboMult(p.comboCount).toFixed(1)}`, COLORS.sun, 19, 1.0); this.sfx('learn'); }
    }
    if (p.rally > 0) { const h = Math.min(p.rally, res.dmg * 0.3); p.hp = Math.min(p.maxHp, p.hp + h); p.rally -= h; }
    this.sfx(heavy ? 'hitHeavy' : 'hitLight', { perfect });
    if (perfect && !p.perfectShown) { p.perfectShown = true; this.fx.text(p.x - p.facing * 26, p.y - 168, 'PERFECT', COLORS.cyan, 18, 0.9); }
  }

  onEnemyKilled(en) {
    const at = en.breakAt ? en.breakAt() : null, x = at ? at.x : en.x, y = at ? at.y : en.cy, p = this.player;
    this.run.kills++;
    { const pts = Math.round((en.isBoss ? 2500 : 50 + en.cowries * 20) * this.comboMult(p.comboCount)); this.addScore(pts); this.fx.text(x, y - 44, `+${pts}`, '#ffe9a8', 14, 0.8); }
    const big = en.isBoss ? 3 : en.elite ? 1.6 : 1;
    this.fx.shards(x, y, 12 * big, '#3b394e', 380); this.fx.shards(x, y, 6 * big, '#8a4b2c', 300);
    if (en.breakApart) en.breakApart(this.fx);
    this.fx.burst(x, y, '#ff9a6a', 16 * big, 340); this.fx.flash(x, y, 46 * big, '#ffb070', 0.16); this.fx.ring(x, y, 8, 70 * big, '#ffb070', 0.3, 5);
    this.fx.dust(x, en.y, 6, 0, '#40364a', 14);
    // what it leaves: its own worth in cowries, now and then one more; a seed far less often than before
    this.dropLoot(x, y, Math.round((en.cowries + (Math.random() < 0.35 ? 1 : 0)) * (en.isBoss ? 5 : 1)), en.isBoss ? 6 : Math.random() < 0.14 ? 1 : 0);
    this.fx.shake(en.isBoss ? 0.9 : 0.35); // the boss's freeze came with the last blow (onBossFalling); here it simply breaks
    if (p.perks.diet && !p.dead) { p.hp = Math.min(p.maxHp, p.hp + 4); this.fx.text(p.x, p.y - 150, '+4', '#9dff9a', 13); }
    this.sfx(en.isBoss ? 'bossDown' : 'kill');
    if (en.isBoss) { this.boss = null; this.state = 'won'; this.stateT = 0; for (const o of this.enemies) if (o !== en) { o.hp = 0; o.dead = true; } this.projectiles.length = 0; this.bankStage(SCORE.boss); this.endCycle('won'); }
  }
  dropLoot(x, y, cowries, seeds) {
    for (let i = 0; i < cowries; i++) this.pickups.push(new Pickup('cowrie', x, y, (Math.random() - 0.5) * 320, -180 - Math.random() * 260));
    for (let i = 0; i < seeds; i++) this.pickups.push(new Pickup('seed', x, y, (Math.random() - 0.5) * 200, -260 - Math.random() * 160));
  }
  collect(pk) {
    if (pk.type === 'cowrie') { this.run.cowries++; this.hud.cowriePop = 1; this.sfx('coin'); }
    else if (pk.type === 'seed') { this.run.seeds++; this.fx.text(pk.x, pk.y - 20, '+1 SEED', COLORS.seed, 13); this.sfx('seed'); }
  }
  // A shot turned back flies home along the line it came in on: at the machine that fired it if that one still
  // stands, and otherwise straight back the way it came.
  turnBack(pr, mul = 1.5) {
    const sp = Math.max(420, Math.hypot(pr.vx, pr.vy) * mul), src = pr.src;
    let dx = -pr.vx, dy = -pr.vy;
    if (src && !src.dead) { dx = src.x - pr.x; dy = src.cy - pr.y; }
    const d = Math.hypot(dx, dy) || 1;
    pr.vx = (dx / d) * sp; pr.vy = (dy / d) * sp; pr.reflected = true; pr.life = 2.2; pr.t = 0;
    // the line it will take is drawn for an instant, so the eye goes to where it is bound
    if (src && !src.dead) { this.fx.beam(pr.x, pr.y, src.x, src.cy, '#9ffff0', 0.32, 3.4); this.fx.ring(src.x, src.cy, 30, 10, '#9ffff0', 0.3, 3); }
    else this.fx.beam(pr.x, pr.y, pr.x + (dx / d) * 260, pr.y + (dy / d) * 260, '#9ffff0', 0.26, 3);
  }
  spawnProjectile(x, y, vx, vy, dmg, opts) { const pr = new Projectile(x, y, vx, vy, dmg); if (opts) Object.assign(pr, opts); this.projectiles.push(pr); return pr; }

  spawnBall(x, y, vx, vy, dmg) { this.projectiles.push(new Ball(x, y, vx, vy, dmg)); }
  // The last blow on the boss: the world freezes on it, the escort drops, and the machine is left to come apart.
  onBossFalling(b) {
    this.hitstop = Math.max(this.hitstop, 0.28); this.slowT = 0.5; this.fx.shake(0.6);
    this.fx.ring(b.x, b.cy, 16, 240, '#ffd9a0', 0.5, 7);
    for (const o of this.enemies) if (o !== b && !o.dead) { o.hp = 0; o.dead = true; }
    this.projectiles.length = 0; this.sfx('bossWake');
  }
  onBossSpark(b, k) {
    const x = b.x + b.facing * (Math.random() * 110 - 50), y = b.y - 34 - Math.random() * 130 * (1 - k * 0.6);
    this.fx.burst(x, y, '#ffb070', 5, 240); this.fx.flash(x, y, 20, '#ffd9a0', 0.1); this.fx.shards(x, y, 2, '#3b394e', 260);
    this.fx.shake(0.14); this.sfx('hitLight');
  }
  onBossWake(b) { this.hud.say('THE UNDERTAKER', 'it has been picking this city clean', 2.6); this.fx.shake(0.5); this.sfx('bossWake'); }
  onBossPhase(b) { this.fx.ring(b.x, b.cy, 20, 320, '#ff5a6a', 0.6, 8); this.fx.ring(b.x, b.cy, 10, 520, '#ff8a5a', 0.9, 5); this.fx.flash(b.x, b.cy, 120, '#ff6a5a', 0.16); this.fx.text(b.x, b.y - 292, 'ENRAGED', '#fff0c8', 30, 1.5); this.fx.shake(0.8); this.slowT = 0.5; this.sfx('bossWake'); for (const s of [-1, 1]) { const C = ENEMY_TYPES.drone; const d = new C(this, clamp(b.x + s * 260, 200, this.level.pxW - 200), b.y); d.set('track'); this.enemies.push(d); } }

  // ------------------------------------------------------------ event hooks (feel and sound)
  sfx(name, opt) { if (this.audio) this.audio.play(name, opt); }
  onMoveStart(m, opts) {
    const p = this.player; p.perfectShown = false; p.movePause = !!opts.pause; p.slamDone = false;
    this.hud.onMove(m, opts);
    this.sfx(m.thrust ? 'thrust' : m.big ? 'swingHeavy' : 'swing');
    if (opts.perfect) { this.fx.flash(p.rig.kinCrown.x, p.rig.kinCrown.y, 26, '#7ff5e6', 0.16); this.sfx('perfect'); }
  }
  onComboEnd() { this.hud.onComboEnd(); }
  onThrust(p, x, y, dx, dy, m) {
    const big = m.id === 'lunge' || m.id === 'jab3' || m.id === 'dashStrike';
    let len = big ? 1.35 : 1;
    if (p.grounded && dy > 0.04) len = Math.min(len, Math.max(0.15, (p.y - 5 - y) / (dy * 46)));
    this.fx.thrust(x, y, dx, dy, p.perfect ? '#9ffff0' : '#ffe9bd', len);
    this.fx.ring(x + dx * 14, y + dy * 14, 3, big ? 26 : 17, p.perfect ? '#9ffff0' : '#fff3d6', 0.16, 2.5, 0.38, Math.atan2(dy, dx) + Math.PI / 2);
  }
  onGlint(p, charge) { this.sfx(charge ? 'chargeReady' : 'glint'); }
  onCharge(p) { this.sfx('charge'); }
  onDash(p) { this.fx.dust(p.x - p.dashDir * 10, p.y, 5, -p.dashDir); this.sfx('dash'); }
  onDodge(p) { this.fx.text(p.x, p.y - 150, 'SLIPPED', COLORS.cyan, 13); this.slowT = 0.14; this.sfx('dodge'); }
  onJump(p, double) { if (double) this.fx.ring(p.x, p.y - 4, 6, 34, '#f3e6cf', 0.22, 3, 0.35); else this.fx.dust(p.x, p.y, 4); this.sfx(double ? 'jump2' : 'jump'); }
  onLand(p, v) { if (v > 260) { this.fx.dust(p.x, p.y, v > 600 ? 9 : 5); this.sfx('land', { v }); } }
  onMantle(p) { this.fx.dust(p.x + p.facing * 14, p.mantle.y1, 4); this.sfx('mantle'); }
  onSlam(p, dive) {
    const x = p.rig.kinCrown.x, y = p.grounded ? p.y : p.shadowY;
    this.fx.ring(x, y - 4, 10, 150, '#ffd27a', 0.34, 6, 0.3); this.fx.dust(x, y, 14, 0, '#d8b89a', 16); this.fx.shake(0.55);
    this.fx.sparks(x, y - 6, 0, -1, 14, '#ffd27a', 460);
    for (const en of this.enemies) {
      if (en.dead || en.flying || en.lastSwing === p.swingId) continue;
      if (Math.abs(en.x - x) < 150 && Math.abs(en.y - y) < 70) { en.lastSwing = p.swingId; this.damageEnemy(en, { dmg: 12, kx: 150, ky: -420, stop: 0.04, shake: 0.2, tag: 'launch' }, sign(en.x - p.x) || 1, en.x, en.y - 20, false); }
    }
    for (const it of this.props) if (!it.dead && it.type === 'pot' && Math.abs(it.x - x) < 150 && Math.abs(it.y - y) < 60) it.hit(this, { dmg: 5, tag: 'heavy' }, 1, it.x, it.y - 10, 1);
    this.sfx('slam');
  }
  onHeal(p) { this.fx.burst(p.x, p.y - 60, '#9dff9a', 14, 160); this.fx.ring(p.x, p.y - 50, 10, 60, '#9dff9a', 0.4, 3); this.sfx('heal'); }
  onPlayerHurt(dmg) { this.hurtFlash = 1; this.hitstop = Math.max(this.hitstop, 0.07); this.fx.shake(0.45); const p = this.player; this.fx.burst(p.x, p.y - 50, '#ff6a7a', 12, 300); this.fx.flash(p.x, p.y - 52, 40, '#ffe0e4', 0.1); this.fx.ring(p.x, p.y - 52, 10, 62, '#ff8a96', 0.24, 4); this.sfx('hurt'); }
  onSecondWind(p) { this.fx.ring(p.x, p.y - 60, 10, 200, '#9ffff0', 0.6, 7); this.fx.flash(p.x, p.y - 60, 70, '#9ffff0', 0.3); this.fx.text(p.x, p.y - 170, 'SECOND WIND', COLORS.cyan, 18, 1.2); this.slowT = 0.5; this.sfx('perfect'); }
  onPlayerDeath() { this.state = 'dead'; this.stateT = 0; this.fx.shake(0.9); this.sfx('death'); if (this.audio) this.audio.duck(); this.endCycle('fell'); }
  // What a string of blows is worth: every five in a row adds half again, up to five times over.
  comboMult(n) { return 1 + Math.min(8, Math.floor(n / 5)) * 0.5; }
  addScore(pts) { if (this.run.practice || this.run.cycleDone) return; this.run.stagePts += pts; this.run.score += pts; this.comboPts = (this.comboPts || 0) + pts; this.hud.scorePop = 1; }
  // ---- the score of a cycle
  // A run that may stand on the shared board: a real one, with nothing switched on for trying things out.
  fair() { return !this.run.practice && !this.unlockAll && !this.params.has('depth'); }
  // A stage is finished (its gate is taken, or the boss is down): what it earned, and a bonus for finishing it, is banked.
  bankStage(bonus) {
    const r = this.run; if (r.practice || r.cycleDone) return;
    const k = this.level.biome, pts = r.stagePts + bonus;
    if (k !== 'boss') { this.hud.banked = { name: STAGE_NAMES[k].toUpperCase(), earned: r.stagePts, bonus, t: 0 }; this.sfx('seed'); }
    else this.hud.note(`+${bonus.toLocaleString('en-US')} for felling the Undertaker`, COLORS.sun);
    r.banked.push({ k, pts }); r.score += bonus; r.stagePts = 0; this.hud.scorePop = 1;
  }
  // The cycle is over: won (the boss fell), fell (she did), or left (the run was abandoned). A stage that was not
  // finished keeps only part of its points. The result goes on the end screen, into the player's own list of best
  // cycles, and, when the run is a fair one and the player has given a name, to the shared board.
  endCycle(how) {
    const r = this.run; if (r.practice || r.cycleDone) return null;
    // (one place for each stage of the cycle, in order; a stage never played stays empty)
    const order = STAGES.map((q) => q.biome), stages = order.map(() => null);
    for (const b of r.banked) stages[order.indexOf(b.k)] = { k: b.k, pts: b.pts };
    // (a stage whose gate has been taken is banked for good: should the cycle end before the next stage begins,
    // there is no unfinished stage to count)
    const at = order.indexOf(this.level.biome);
    if (how !== 'won' && !stages[at]) {
      const keep = Math.floor(r.stagePts * SCORE.fallKeep), lost = r.stagePts - keep;
      stages[at] = { k: this.level.biome, pts: keep, lost };
      if (lost > 0 && how === 'fell') this.hud.note(`-${lost.toLocaleString('en-US')}: half of this stage is lost with the fall`, '#ff8a8a');
    }
    const total = stages.reduce((a, s) => a + (s ? s.pts : 0), 0), m = this.meta;
    const res = { stages, total, reached: r.banked.length, won: how === 'won', how, cycle: Math.floor(r.depth / STAGES.length) + 1, fair: this.fair(), best: total > 0 && total > (m.bestScore || 0), posted: false };
    r.cycleDone = true; r.result = res; r.score = total; r.stagePts = 0;
    m.bestScore = Math.max(m.bestScore || 0, total);
    if (res.fair && total > 0) m.mine = (m.mine || []).concat([{ t: total, s: [0, 1, 2].map((i) => (stages[i] ? stages[i].pts : 0)), r: res.reached, c: res.cycle, at: Date.now() }]).sort((a, b) => b.t - a.t).slice(0, 10);
    saveMeta(m);
    if (m.name) this.postResult(res);
    return res;
  }
  // Sends a finished cycle to the shared board, once, if this copy of the game has one and the run was a fair one.
  postResult(res) {
    if (!res || res.posted || !res.fair || res.total <= 0 || !this.board.on || !this.meta.name) return false;
    res.posted = true; this.board.post({ name: this.meta.name, total: res.total, s: [0, 1, 2].map((i) => (res.stages[i] ? res.stages[i].pts : 0)), reached: res.reached, cycle: res.cycle });
    return true;
  }
  // A name has just been given or changed. The cycles this device holds are this player's, so the best of them
  // (the one on the end screen among them) is offered to the board under the name. After a change of name the
  // row under the old one stays where it is: nothing can be taken off the board from the game.
  setName(n) {
    const m = this.meta; m.name = n;
    saveMeta(m);
    const best = (m.mine || []).slice().sort((a, b) => b.t - a.t)[0], res = this.run.result;
    if (res && res.fair && res.total > 0) res.posted = true;
    if (best && this.board.on) this.board.post({ name: n, total: best.t, s: best.s, reached: best.r, cycle: best.c });
  }
  // Walking on after the boss: a new cycle, counted from nothing.
  newCycle() { const r = this.run; r.banked = []; r.stagePts = 0; r.score = 0; r.cycleDone = false; r.result = null; r.kills = 0; r.time = 0; r.bestCombo = 0; }
  onComboBroken(n) { this.fx.text(this.player.x, this.player.y - 190, `COMBO BROKEN AT ${n}`, COLORS.danger, 14, 0.9); }
  // ---- machines that cannot act say so
  onGuardBreak(en) {
    const x = en.x + en.facing * 22, y = en.cy;
    this.fx.shards(x, y, 10, '#bfe8ff', 380); this.fx.ring(x, y, 8, 66, '#bfe8ff', 0.3, 5); this.fx.flash(x, y, 30, '#d6f2ff', 0.12);
    this.fx.tag(en.x, en.y - en.h - 44, 'GUARD BROKEN', '#bfe8ff', 14, 1.0); this.hitstop = Math.max(this.hitstop, 0.07); this.sfx('break');
  }
  onStunned(en) { this.fx.tag(en.x, en.y - en.h - 44, 'STUNNED', '#ffe86a', 13, 0.9); this.sfx('stun'); }
  onJuggle(en, n) { this.fx.tag(en.x + (en.x >= this.player.x ? 52 : -52), en.y - en.h - 6, n === 1 ? 'JUGGLE' : `JUGGLE x${n}`, COLORS.cyan, 13, 0.6); }
  // Over a machine that is stunned, or whose guard has been knocked away: stars going round its head, a ring that
  // runs down with the time it has left, sparks off its casing; for a broken guard, a shield split in two.
  drawDaze(ctx, en) {
    const dz = en.daze ? en.daze() : null; if (!dz) return;
    const t = this.time, cx = en.x, cy = en.y - en.h - (en.hp < en.maxHp ? 30 : 24), rx = Math.max(17, en.hw * 0.85), k = clamp(dz.left / Math.max(0.01, dz.max), 0, 1);
    const hi = dz.broken ? '#d6f2ff' : '#fff1a0', lo = dz.broken ? '#6fc4ff' : '#ffb93a';
    ctx.save(); ctx.lineCap = 'round';
    ctx.lineWidth = 3.4; ctx.strokeStyle = 'rgba(12,8,20,0.62)'; ctx.beginPath(); ctx.ellipse(cx, cy, rx + 5, 7.5, 0, 0, TAU); ctx.stroke();
    ctx.lineWidth = 2.2; ctx.strokeStyle = lo; ctx.beginPath(); ctx.ellipse(cx, cy, rx + 5, 7.5, 0, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
    for (let i = 0; i < 4; i++) { // the far ones smaller and dimmer, so the ring of them reads as going round
      const a = t * 5.2 + i * (TAU / 4), near = Math.sin(a) > 0, r = near ? 6.4 : 4.2, sx = cx + Math.cos(a) * rx, sy = cy + Math.sin(a) * 5.5, rot = t * 3 + i;
      ctx.globalAlpha = near ? 1 : 0.6; ctx.beginPath();
      for (let j = 0; j < 8; j++) { const rr = j % 2 ? r * 0.42 : r, an = rot + j * Math.PI / 4; if (j) ctx.lineTo(sx + Math.cos(an) * rr, sy + Math.sin(an) * rr); else ctx.moveTo(sx + Math.cos(an) * rr, sy + Math.sin(an) * rr); }
      ctx.closePath(); ctx.fillStyle = hi; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = lo; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (dz.broken) { // a shield, split down the middle, its halves fallen apart
      const y0 = cy - 30, s = 8.5;
      for (const sd of [-1, 1]) {
        ctx.save(); ctx.translate(cx + sd * 3.2, y0); ctx.rotate(sd * 0.2);
        ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(sd * s * 0.95, -s * 0.8); ctx.lineTo(sd * s * 0.9, s * 0.2); ctx.lineTo(0, s * 1.15); ctx.lineTo(sd * -1.6, s * 0.3); ctx.lineTo(sd * 1.4, -s * 0.2); ctx.closePath();
        ctx.fillStyle = 'rgba(111,196,255,0.4)'; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = '#d6f2ff'; ctx.stroke(); ctx.restore();
      }
    }
    ctx.restore();
    if (this.state === 'play' && t >= (en.dazeFxAt || 0)) { en.dazeFxAt = t + 0.15 + Math.random() * 0.13; this.fx.sparks(en.x + (Math.random() - 0.5) * en.hw * 1.5, en.cy - Math.random() * en.h * 0.3, Math.random() < 0.5 ? -1 : 1, -1.3, 3, lo, 240); }
  }
  onAlert(en) { this.fx.tag(en.x, en.y - en.h - 20, '!', '#ffe86a', 34, 0.6); this.sfx('alert'); }
  onEnemyAttack(en) { this.sfx(en.isBoss ? 'bossAtk' : 'enemyAtk'); }
  onThud(en) { this.fx.dust(en.x, en.y, 5); this.sfx('land', { v: 400 }); }
  onChest(it) { this.sfx('chest'); this.pendingPick = 0.7; }
  onGuard(p, up) { if (up) this.sfx('guard'); }
  onBlock(p, parry, heavy, src, dirX) {
    const x = p.x + p.facing * 44, y = p.y - 78;
    p.rig.guardFlash = 1;
    this.fx.sparks(x, y, p.facing, -0.5, parry ? 12 : 7, parry ? '#9ffff0' : '#bfe8ff', 400);
    if (parry) {
      this.fx.flash(x, y, 26, '#9ffff0', 0.12); this.fx.ring(x, y, 8, 58, '#9ffff0', 0.26, 4); this.fx.text(p.x, p.y - 176, 'TURNED BACK', COLORS.cyan, 17, 0.8);
      this.hitstop = Math.max(this.hitstop, 0.09); this.slowT = 0.12; this.sfx('parry');
      // the one whose blow was turned back is left stunned: a real opening, and it shows
      if (src && !src.dead && !src.isBoss && src.react) { src.tele = 0; src.react({ tag: 'heavy', kx: 240, ky: 0, dmg: 0 }, -dirX); if (src.state === 'stagger') { src.stunT = Math.max(src.stunT, 1.1); this.onStunned(src); } src.cool = Math.max(src.cool || 0, 0.9); }
    } else {
      this.fx.flash(x, y + 20, heavy ? 20 : 13, '#bfe8ff', 0.08); this.fx.text(p.x, p.y - 172, 'BLOCKED', '#bfe8ff', 13);
      this.hitstop = Math.max(this.hitstop, 0.04); this.fx.shake(heavy ? 0.3 : 0.12); this.sfx('clang');
    }
  }
  onHeli(p, on) { if (on) { this.sfx('whip'); this.rotorAt = 0; } }
  // The spinning neck is a blade: whatever stands in its disc is cut, again and again, and shots are batted away.
  heliStrike(p) {
    if (this.time >= (this.rotorAt || 0)) { this.rotorAt = this.time + 0.105; this.sfx('rotor'); }
    const cx = p.x + p.facing * 6, cy = p.y - 90, x0 = cx - 98, x1 = cx + 98, y0 = cy - 20, y1 = cy + 20;
    const hit = { dmg: 6, kx: 110, ky: -70, stop: 0, shake: 0.06, tag: 'light' };
    for (const en of this.enemies) {
      if (en.dead || (en.rotorAt || 0) > this.time) continue;
      const b = en.hurtbox; if (b.x0 > x1 || b.x1 < x0 || b.y0 > y1 || b.y1 < y0) continue;
      en.rotorAt = this.time + 0.17;
      this.damageEnemy(en, hit, sign(en.x - p.x) || p.facing, clamp(en.x, x0, x1), clamp(en.cy, y0, y1), false);
    }
    for (const it of this.props) {
      if (it.dead || it.type !== 'pot' || (it.rotorAt || 0) > this.time) continue; // pots break under the blades; a chest is opened by hand, on your feet
      const b = it.hurtbox; if (b.x0 > x1 || b.x1 < x0 || b.y0 > y1 || b.y1 < y0) continue;
      it.rotorAt = this.time + 0.3; it.hit(this, hit, sign(it.x - p.x) || 1, it.x, it.y - it.h * 0.5, p.power);
    }
    for (const pr of this.projectiles) {
      if (pr.reflected || pr.dead || pr.solid || pr.x < x0 || pr.x > x1 || pr.y < y0 - 8 || pr.y > y1 + 8) continue;
      this.turnBack(pr, 1.4);
      this.fx.flash(pr.x, pr.y, 20, '#9ff'); this.sfx('parry');
    }
  }
  // The boards in the first street teach what she knows now: the three thrusts, the guard, and the last thing learned.
  teachBoards() {
    const lv = this.level; if (!lv.signs || !lv.signs.length) return;
    const sy = lv.signs[0].y, owned = SCHOOL.filter((t) => t.pattern && this.hasTech(t.id)), last = owned[owned.length - 1];
    lv.signs = [
      { x: 8.6 * TILE, y: sy, label: 'THE NECK-STAFF', text: this.L && this.L.touch ? 'dots: tap.  dashes: wait for the glint' : 'dots: tap J.  dashes: wait for the glint', w: 208 },
      { x: 16.5 * TILE, y: sy, label: 'THREE GATES', pattern: '...' },
      { x: 24.5 * TILE, y: sy, label: 'THE GUARD', text: this.L && this.L.touch ? 'hold strike, stick back' : 'hold J, then press back', w: 156, post: true },
      last ? { x: 32.5 * TILE, y: sy, label: last.name.toUpperCase(), pattern: last.pattern } : { x: 32.5 * TILE, y: sy, label: 'THE STAFF SCHOOL', text: 'learn more at each gate', w: 156, post: true },
    ];
  }

  // ------------------------------------------------------------ UI pointer
  pointerDown(x, y) {
    if (this.menus.open && !this.menus.settled()) return true; // (a tap that follows a change of screen this closely was meant for the last one)
    for (let i = this.regions.length - 1; i >= 0; i--) { const r = this.regions[i]; if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { r.fn(); return true; } }
    return this.menus.open; // swallow stray taps while a menu is up
  }

  // ------------------------------------------------------------ render
  render() {
    const ctx = this.ctx, L = this.L, dpr = L.dpr, play = L.play;
    this.regions.length = 0;
    // ---- the world, in 3D
    const vx = this.cam.x - L.viewW / 2 + this.fx.shakeX, vy = this.cam.y - L.viewH / 2 + this.fx.shakeY;
    const view = { x: vx, y: vy, w: L.viewW, h: L.viewH };
    this.s3d.time = this.time; this.s3d.mats.tick(this.time);
    this.s3d.aim(this.cam.x + this.fx.shakeX, this.cam.y + this.fx.shakeY, L.viewH);
    this.sky3d.update(this.cam.x, this.cam.y, this.s3d.d, L.viewH, this.s3d.aspect, this.time, this.refY);
    this.fx.solidChunks = true;
    this.motes3d.update(this.time, this.cam.x, this.cam.y, L.viewH, L.scale * this.s3d.dpr);
    this.life3d.update(this.time, this.cam.x, this.cam.y, this.s3d.d, 1 / 60);
    this.actors3d.sync(this);
    this.s3d.post.setLow((this.lowK || 0) * (0.86 + 0.14 * heartbeat(this.time)));
    this.s3d.render();
    // ---- light effects: drawn flat on the plane of play and added to the picture by the page's compositor
    {
      const f = this.fxCtx, fk = L.scale * this.fxDpr;
      f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, this.fxCanvas.width, this.fxCanvas.height);
      f.setTransform(fk, 0, 0, fk, -vx * fk, -vy * fk);
      this.fx.drawTrails(f); this.fx.drawGlow(f);
      for (const en of this.enemies) if (en.drawOver) en.drawOver(f);
    }
    // ---- the overlay: whatever is still drawn flat on the plane of play, then the HUD and menus
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, L.w, L.h);
    if (L.deckH) { ctx.fillStyle = COLORS.ink; ctx.fillRect(0, play.h, L.w, L.h - play.h); }
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, play.w, play.h); ctx.clip();
    const s = L.scale;
    ctx.save();
    const k = s * dpr;
    ctx.setTransform(k, 0, 0, k, -vx * k, -vy * k); // the plane of play maps to the same pixels as in the 3D picture
    const bare = this.menus.open && this.menus.kind !== 'title'; // a menu owns the whole screen: no HUD, hints or thumb marks under it
    if (this.state !== 'title' && !bare) this.drawSigns(ctx, view);
    for (const en of this.enemies) if (en.kind !== 'undertaker') en.drawHpBar(ctx);
    for (const en of this.enemies) this.drawDaze(ctx, en);
    this.fx.drawSolid(ctx);
    this.fx.drawText(ctx, FONT_BODY, Math.max(1, Math.min(1.5, 0.82 / s)));
    ctx.restore();
    if (this.hurtFlash > 0) {
      const R = play.h / 2, arena = this.level.biome === 'boss', vc = arena ? '10,0,8' : '255,40,60';
      ctx.save(); ctx.translate(play.w / 2, R); ctx.scale(play.w / play.h, 1);
      const g = ctx.createRadialGradient(0, 0, R * 0.6, 0, 0, R * 1.42);
      g.addColorStop(0, `rgba(${vc},0)`); g.addColorStop(arena ? 0.4 : 0, `rgba(${vc},0)`); g.addColorStop(1, `rgba(${vc},${(arena ? 0.42 : 0.26) * this.hurtFlash})`);
      ctx.fillStyle = g; ctx.fillRect(-R, -R, R * 2, R * 2); ctx.restore();
    }
    { // badly hurt: the edges of the picture close in, red, and beat with her heart
      const pl = this.player, fr = pl.maxHp ? pl.hp / pl.maxHp : 1, low = (this.state === 'play' || this.state === 'won') && !pl.dead ? clamp((0.34 - fr) / 0.2, 0, 1) : 0;
      this.lowK = (this.lowK || 0) + (low - (this.lowK || 0)) * 0.08;
      if (this.lowK > 0.01) {
        // An oval that follows the shape of the picture, so the dark gathers in the corners and only tints the
        // sides: on a phone's wide screen a round one blacked out the left and right thirds, where the fight is.
        // (a dark red, so that it closes the picture in even against a red sunset)
        const beat = heartbeat(this.time), R = play.h / 2;
        ctx.save(); ctx.translate(play.w / 2, R); ctx.scale(play.w / play.h, 1);
        const vg = ctx.createRadialGradient(0, 0, R * 0.62, 0, 0, R * 1.42);
        vg.addColorStop(0, 'rgba(120,4,20,0)'); vg.addColorStop(0.55, `rgba(120,4,20,${this.lowK * (0.15 + 0.08 * beat)})`); vg.addColorStop(1, `rgba(96,0,14,${this.lowK * (0.52 + 0.16 * beat)})`);
        ctx.fillStyle = vg; ctx.fillRect(-R, -R, R * 2, R * 2); ctx.restore();
      }
    }
    if (this.fade > 0) { ctx.fillStyle = `rgba(13,10,20,${this.fade})`; ctx.fillRect(0, 0, play.w, play.h); }
    ctx.restore();
    if (this.state !== 'title' && !bare) this.hud.draw(ctx, L);
    this.hud.drawDeck(ctx, L, this.input, bare || this.state === 'title');
    this.menus.draw(ctx);
    if (L.portrait) this.drawRotate(ctx);
    const wantShare = this.menus.kind === 'title' || this.menus.kind === 'pause';
    if (this.shareEl && this.shareEl.hidden === wantShare) this.shareEl.hidden = !wantShare;
  }

  // Holographic teaching boards in the first street show the rhythm for each string.
  drawSigns(ctx, view) {
    const signs = this.level.signs;
    if (!signs) return;
    // the boards grow on a phone so their lettering stays readable, but never so far that one covers the next
    let ks = Math.max(1, Math.min(1.45, 0.86 / this.L.scale));
    for (let i = 1; i < signs.length; i++) ks = Math.min(ks, (signs[i].x - signs[i - 1].x - 8) / (((signs[i].w || 150) + (signs[i - 1].w || 150)) / 2));
    ks = Math.max(1, ks);
    // while a district's name is across the screen the boards stand back, so the two are never read through each other
    const tt = this.hud.toast, hush = 1 - 0.88 * (tt ? Math.max(0, Math.min(1, tt.life / 0.5, (tt.max - tt.life) / 0.4)) : 0);
    for (const sg of signs) {
      if (sg.x < view.x - 200 || sg.x > view.x + view.w + 200) continue;
      const bob = Math.sin(this.time * 1.6 + sg.x * 0.01) * 3, w = sg.w || 150, h = 52;
      // a board never hides her: while she stands or leaps in front of one it thins to a ghost of itself
      { const pl = this.player, over = pl && Math.abs(pl.x - sg.x) < (w * ks) / 2 + 52 && pl.y - 188 < sg.y + bob && pl.y > sg.y + bob - h * ks; sg.shown = (sg.shown === undefined ? 1 : sg.shown) + ((over ? 0.2 : 1) - (sg.shown === undefined ? 1 : sg.shown)) * 0.16; }
      ctx.save(); ctx.globalAlpha = sg.shown * hush;
      if (sg.pattern || sg.post) { // the training post below throws the board up as a cone of light
        const py = this.level.start.y - 80, by = sg.y + bob;
        const cg = ctx.createLinearGradient(0, py, 0, by); cg.addColorStop(0, 'rgba(88,230,212,0.2)'); cg.addColorStop(1, 'rgba(88,230,212,0.03)');
        ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(sg.x - 2, py); ctx.lineTo(sg.x - w * ks * 0.36, by); ctx.lineTo(sg.x + w * ks * 0.36, by); ctx.lineTo(sg.x + 2, py); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(160,255,244,0.9)'; ctx.beginPath(); ctx.arc(sg.x, py, 2.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.translate(sg.x, sg.y + bob); ctx.scale(ks, ks);
      const x = 0, y = 0;
      ctx.fillStyle = 'rgba(12,30,40,0.9)'; roundRect(ctx, x - w / 2, y - h, w, h, 7); ctx.fill();
      ctx.globalAlpha = sg.shown * hush * (0.9 + 0.08 * Math.sin(this.time * 9 + sg.x));
      ctx.strokeStyle = 'rgba(88,230,212,0.85)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.font = `700 12px ${FONT_BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#bff8ee';
      ctx.fillText(sg.label, x, y - h + 17);
      if (sg.pattern) { let pw = 0; for (const ch of sg.pattern) pw += ch === '.' ? 14 : ch === '-' ? 20 : ch === '_' ? 44 : 15; drawPattern(ctx, x - pw / 2, y - 16, sg.pattern, 1, '#eafffb'); }
      else { ctx.font = `500 12px ${FONT_BODY}`; ctx.fillStyle = '#eafffb'; ctx.fillText(sg.text || '', x, y - 14); }
      ctx.restore();
    }
  }

  drawRotate(ctx) {
    const { w, h } = this.L;
    ctx.fillStyle = 'rgba(13,10,20,0.92)'; ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = COLORS.bone;
    ctx.font = `800 20px ${FONT_DISPLAY}`; ctx.fillText('TURN YOUR PHONE', w / 2, h / 2 - 14);
    ctx.font = `500 16px ${FONT_BODY}`; ctx.fillStyle = COLORS.sun; ctx.fillText('this game plays sideways', w / 2, h / 2 + 16);
  }
}

export function boot(canvas, params) {
  const g = new Game(canvas, params);
  window.__G = g; window.__ENEMY = ENEMY_TYPES;
  import('./audio.js').then((m) => { g.audio = new m.AudioEngine(); g.audio.setMuted(!!g.meta.muted || params.has('mute')); g.input.onFirstGesture = () => g.audio.unlock(); if (g.input.gestured) g.audio.unlock(); }).catch(() => { /* the game is fully playable without sound */ });
  // browsers differ on which event counts as the gesture that may start audio, so listen for several
  for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, () => { if (g.audio) g.audio.unlock(); g.tryFull(true); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { g.pause(); g.last = 0; if (g.audio) g.audio.sleep(); } else if (g.audio) g.audio.wake(); });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  // the whole screen was taken back in the middle of play (a swipe, the Esc key): the picture has just jumped, so
  // the game waits, and RESUME asks for the screen again
  document.addEventListener('fullscreenchange', () => { if (g.isFull()) g.hitstop = Math.max(g.hitstop, 0.35); else if (g.state === 'play' && g.canFull() && g.fullSet()) g.pause(); });
  if (document.fonts && document.fonts.load) { document.fonts.load('800 20px "Unbounded"').catch(() => {}); document.fonts.load('700 16px "Saira Condensed"').catch(() => {}); document.fonts.load('500 16px "Saira Condensed"').catch(() => {}); }
  g.start();
  return g;
}
