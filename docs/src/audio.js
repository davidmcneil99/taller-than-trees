// All sound is synthesised with WebAudio: no samples. Effects are short envelopes over oscillators and
// filtered noise; music is a generative loop in 12/8 with interlocking mbira lines, a bell timeline,
// shaker and drums that thicken when a fight is on.
const NOTE = (n) => 220 * Math.pow(2, n / 12); // semitones above A3

export class AudioEngine {
  constructor(ctx = null) {
    this.ctx = ctx; this.offline = !!ctx; this.muted = false; this.started = false;
    this.intensity = 0; this.intTarget = 0; this.mood = 'clay'; this.pulse = 0; this.nextT = 0; this.timer = null; this.bar = 0; this.seed = 7;
    if (ctx) this.build();
  }
  build() {
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.85;
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.knee.value = 12; this.comp.ratio.value = 6; this.comp.attack.value = 0.004; this.comp.release.value = 0.18;
    this.musicBus = c.createGain(); this.musicBus.gain.value = 0.5;
    this.musicLP = c.createBiquadFilter(); this.musicLP.type = 'lowpass'; this.musicLP.frequency.value = 9000;
    this.sfxBus = c.createGain(); this.sfxBus.gain.value = 0.7;
    this.musicBus.connect(this.musicLP); this.musicLP.connect(this.comp); this.sfxBus.connect(this.comp); this.comp.connect(this.master); this.master.connect(c.destination);
    // one second of white noise, reused everywhere
    const len = c.sampleRate; this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0); let s = 12345;
    for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 2147483648) - 1; }
  }
  unlock() {
    if (this.offline) return;
    try {
      if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; this.ctx = new AC(); this.build(); }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { this.ctx = null; }
  }
  // out of sight (another app in front, the phone locked): no sound until the game is looked at again
  sleep() { try { if (this.ctx && this.ctx.state === 'running') { this.slept = true; this.ctx.suspend(); } } catch (e) { /* not fatal */ } }
  wake() { try { if (this.ctx && this.slept) { this.slept = false; this.ctx.resume(); } } catch (e) { /* not fatal */ } }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.03); }
  setMood(mood) { this.mood = mood; }
  setIntensity(v) { this.intTarget = v; }
  duck() { if (this.musicLP) { const t = this.ctx.currentTime; this.musicLP.frequency.cancelScheduledValues(t); this.musicLP.frequency.setTargetAtTime(500, t, 0.3); } }
  unduck() { if (this.musicLP) this.musicLP.frequency.setTargetAtTime(9000, this.ctx.currentTime, 0.4); }
  start() {
    this.unlock();
    if (!this.ctx || this.started) { this.unduck(); return; }
    this.started = true; this.nextT = this.ctx.currentTime + 0.1; this.pulse = 0; this.bar = 0;
    this.timer = setInterval(() => this.schedule(this.ctx.currentTime + 0.14), 30);
  }

  // ---------------------------------------------------------------- primitives
  env(g, t, a, peak, d, curve = 'exp') { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); else g.gain.linearRampToValueAtTime(0, t + a + d); }
  tone(t, type, f0, f1, dur, vol, bus = this.sfxBus, attack = 0.003) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, attack, vol, dur); o.connect(g); g.connect(bus); o.start(t); o.stop(t + attack + dur + 0.02);
    return g;
  }
  noise(t, dur, vol, type, f0, f1, q = 1, bus = this.sfxBus, attack = 0.003) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    this.env(g, t, attack, vol, dur); s.connect(f); f.connect(g); g.connect(bus); s.start(t, (t * 7.13) % 0.9); s.stop(t + attack + dur + 0.02);
  }
  ring(t, freqs, dur, vol, bus = this.sfxBus) { freqs.forEach((f, i) => this.tone(t, i % 2 ? 'triangle' : 'sine', f, f * 0.995, dur * (1 - i * 0.12), vol / (1 + i * 0.6), bus, 0.001)); }
  kalimba(t, f, vol, bus = this.musicBus, dur = 0.7) {
    this.tone(t, 'sine', f, f, dur, vol, bus, 0.002);
    this.tone(t, 'sine', f * 2, f * 2, dur * 0.45, vol * 0.32, bus, 0.002);
    this.tone(t, 'sine', f * 5.4, f * 5.4, 0.06, vol * 0.2, bus, 0.001); // the tine's click
  }

  // ---------------------------------------------------------------- effects
  play(name, o = {}) {
    if (!this.ctx || this.muted || this.ctx.state === 'suspended') return;
    this.sfx(name, this.ctx.currentTime + 0.001, o);
  }
  sfx(name, t, o = {}) {
    const r = () => 0.94 + Math.random() * 0.12;
    switch (name) {
      case 'swing': this.noise(t, 0.11, 0.75, 'bandpass', 900 * r(), 320, 1.2); break;
      case 'swingHeavy': this.noise(t, 0.2, 0.9, 'bandpass', 620 * r(), 150, 1.0); this.tone(t, 'sine', 120, 60, 0.14, 0.22); break;
      case 'thrust': this.noise(t, 0.07, 0.85, 'bandpass', 1900 * r(), 700, 1.6); break;
      case 'hitLight': this.tone(t, 'sine', 210 * r(), 95, 0.08, 0.55); this.noise(t, 0.04, 0.3, 'highpass', 2400, 2400, 0.7); this.tone(t, 'triangle', 760 * r(), 520, 0.05, 0.16); break;
      case 'hitHeavy': this.tone(t, 'sine', 150 * r(), 46, 0.2, 0.9); this.noise(t, 0.09, 0.42, 'lowpass', 3000, 500, 0.7); this.ring(t, [640 * r(), 990, 1480], 0.22, 0.14); if (o.perfect) this.ring(t + 0.01, [1320, 1980], 0.3, 0.12); break;
      case 'perfect': this.ring(t, [1320, 1976, 2640], 0.34, 0.16); break;
      case 'glint': this.ring(t, [1760, 2640], 0.12, 0.12); break;
      case 'chargeReady': this.ring(t, [988, 1480, 1976], 0.22, 0.14); break;
      case 'charge': this.tone(t, 'triangle', 160, 520, 0.4, 0.12, this.sfxBus, 0.05); break;
      case 'clang': this.ring(t, [910 * r(), 1370, 2130, 2900], 0.3, 0.22); this.noise(t, 0.03, 0.3, 'highpass', 3000, 3000); break;
      case 'parry': this.ring(t, [1180, 1770, 2360], 0.26, 0.2); break;
      case 'guard': this.tone(t, 'triangle', 300, 170, 0.08, 0.2); this.noise(t, 0.05, 0.22, 'bandpass', 1200, 700, 1.2); break;
      case 'whip': this.noise(t, 0.17, 0.6, 'bandpass', 480 * r(), 2500, 1.4); break;
      case 'rotor': this.noise(t, 0.07, 0.4, 'bandpass', 250 * r(), 140, 1.4); this.tone(t, 'sine', 86, 62, 0.06, 0.22); break;
      case 'learn': [0, 4, 7, 12, 16].forEach((n, i) => this.kalimba(t + i * 0.07, NOTE(12 + n), 0.22, this.sfxBus, 0.7)); break;
      case 'kill': this.noise(t, 0.34, 0.55, 'lowpass', 2600, 160, 0.8); this.tone(t, 'sine', 130, 38, 0.3, 0.8); this.ring(t + 0.02, [420 * r(), 610], 0.18, 0.1); break;
      case 'boom': this.noise(t, 0.4, 0.6, 'lowpass', 1800, 120, 0.8); this.tone(t, 'sine', 100, 32, 0.36, 0.85); break;
      case 'slam': this.tone(t, 'sine', 110, 30, 0.34, 1.0); this.noise(t, 0.28, 0.5, 'lowpass', 1400, 140, 0.8); break;
      case 'coin': this.tone(t, 'sine', 1244 * r(), 1244, 0.05, 0.13); this.tone(t + 0.045, 'sine', 1661, 1661, 0.09, 0.13); break;
      case 'seed': [0, 4, 7].forEach((n, i) => this.kalimba(t + i * 0.06, NOTE(24 + n), 0.16, this.sfxBus, 0.4)); break;
      case 'jump': this.tone(t, 'sine', 240, 430, 0.09, 0.18); this.noise(t, 0.06, 0.3, 'bandpass', 700, 1400, 1); break;
      case 'jump2': this.tone(t, 'sine', 360, 700, 0.1, 0.18); this.noise(t, 0.08, 0.34, 'bandpass', 1000, 2200, 1); break;
      case 'land': this.tone(t, 'sine', 120, 55, 0.09, Math.min(0.5, 0.22 + (o.v || 300) / 2600)); this.noise(t, 0.06, 0.16, 'lowpass', 900, 300); break;
      case 'mantle': this.noise(t, 0.08, 0.5, 'bandpass', 500, 900, 1); break;
      case 'dash': this.noise(t, 0.16, 0.85, 'bandpass', 420, 1700, 0.9); break;
      case 'dodge': this.ring(t, [1480, 2217], 0.2, 0.08); break;
      case 'hurt': this.tone(t, 'sawtooth', 230, 70, 0.2, 0.34); this.noise(t, 0.12, 0.36, 'lowpass', 1800, 400); break;
      case 'death': [0, -3, -7, -12].forEach((n, i) => this.tone(t + i * 0.16, 'triangle', NOTE(n), NOTE(n - 1), 0.4, 0.26)); this.noise(t, 0.6, 0.3, 'lowpass', 900, 120); break;
      case 'heal': [0, 4, 7, 12].forEach((n, i) => this.kalimba(t + i * 0.07, NOTE(12 + n), 0.2, this.sfxBus, 0.5)); break;
      case 'pot': this.noise(t, 0.05, 0.4, 'highpass', 2200, 2200); this.noise(t + 0.03, 0.14, 0.25, 'bandpass', 3200 * r(), 1500, 2); this.tone(t, 'triangle', 900 * r(), 400, 0.05, 0.14); break;
      case 'chest': [0, 7, 12, 16].forEach((n, i) => this.kalimba(t + i * 0.08, NOTE(12 + n), 0.22, this.sfxBus, 0.6)); break;
      case 'pick': case 'buy': [0, 5, 12].forEach((n, i) => this.kalimba(t + i * 0.06, NOTE(17 + n), 0.2, this.sfxBus, 0.5)); break;
      case 'deny': this.tone(t, 'square', 130, 110, 0.12, 0.18); break;
      case 'heart': this.tone(t, 'sine', 74, 46, 0.13, 0.34); this.tone(t + 0.19, 'sine', 64, 42, 0.13, 0.24); break;
      case 'break': this.noise(t, 0.07, 0.5, 'highpass', 2600, 2600); this.noise(t + 0.04, 0.22, 0.3, 'bandpass', 4200 * r(), 1800, 2); this.tone(t, 'triangle', 1500 * r(), 300, 0.16, 0.2); this.tone(t + 0.02, 'square', 420, 90, 0.18, 0.12); break;
      case 'stun': this.tone(t, 'sine', 880, 440, 0.34, 0.16); this.tone(t + 0.05, 'sine', 1320, 660, 0.34, 0.1); this.tone(t + 0.1, 'triangle', 660, 330, 0.3, 0.08); break;
      case 'tick': this.tone(t, 'sine', 880, 880, 0.03, 0.13); break;
      case 'start': [0, 7, 12, 19].forEach((n, i) => this.kalimba(t + i * 0.09, NOTE(n), 0.24, this.sfxBus, 0.8)); break;
      case 'door': this.noise(t, 0.5, 0.22, 'bandpass', 300, 1800, 0.8, this.sfxBus, 0.1); this.ring(t + 0.1, [660, 990], 0.4, 0.1); break;
      case 'alert': this.tone(t, 'square', 740, 740, 0.05, 0.11); this.tone(t + 0.07, 'square', 990, 990, 0.07, 0.11); break;
      case 'enemyAtk': this.tone(t, 'sawtooth', 150 * r(), 90, 0.12, 0.3); this.noise(t, 0.1, 0.4, 'bandpass', 600, 1500, 1); break;
      case 'bossAtk': this.tone(t, 'sawtooth', 110, 60, 0.2, 0.26); this.noise(t, 0.16, 0.26, 'bandpass', 500, 1900, 0.9); break;
      case 'bossWake': this.tone(t, 'sawtooth', 70, 140, 0.8, 0.26, this.sfxBus, 0.2); this.noise(t, 0.9, 0.28, 'lowpass', 300, 1600, 0.8, this.sfxBus, 0.3); break;
      case 'bossDown': this.noise(t, 1.2, 0.6, 'lowpass', 3000, 80, 0.8); this.tone(t, 'sine', 90, 28, 1.0, 0.9); [0, 7, 12, 16, 19].forEach((n, i) => this.kalimba(t + 0.5 + i * 0.12, NOTE(n), 0.24, this.sfxBus, 1.2)); break;
      case 'splash': this.noise(t, 0.3, 0.3, 'bandpass', 1600, 500, 0.7, this.sfxBus, 0.02); break;
      default: break;
    }
  }

  // ---------------------------------------------------------------- music
  rnd() { this.seed = (this.seed * 1103515245 + 12345) >>> 0; return this.seed / 4294967296; }
  schedule(until) {
    const moods = { clay: { pulse: 0.16, tr: 0, dense: 1 }, stone: { pulse: 0.185, tr: -3, dense: 0.7 }, boss: { pulse: 0.14, tr: 2, dense: 1.2 } };
    const m = moods[this.mood] || moods.clay;
    while (this.nextT < until) {
      this.intensity += (this.intTarget - this.intensity) * 0.08;
      this.step(this.nextT, this.pulse, this.bar, m);
      this.nextT += m.pulse;
      this.pulse = (this.pulse + 1) % 12; if (this.pulse === 0) this.bar++;
    }
  }
  step(t, p, bar, m) {
    const I = this.intensity, tr = m.tr;
    // four-bar harmony in A minor pentatonic: A, C, D, E
    const pools = [[0, 7, 12, 15, 19], [3, 10, 15, 19, 22], [5, 12, 17, 19, 22], [7, 10, 17, 19, 22]];
    const bass = [-12, -9, -7, -5];
    const pool = pools[bar % 4];
    const f = (n) => NOTE(n + tr);
    // low mbira line on the even pulses, walking the lower chord tones
    if (p % 2 === 0 && this.rnd() < 0.9 * m.dense) this.kalimba(t, f(pool[[0, 1, 2, 1, 0, 2][p / 2]]), 0.2);
    // high line every third pulse, offset: three against two
    if (p % 3 === 1 && this.rnd() < 0.85 * m.dense) this.kalimba(t, f(pool[2 + ((p + bar) % 3)] + (this.rnd() < 0.2 ? 12 : 0)), 0.15, this.musicBus, 0.5);
    if (p === 11 && this.rnd() < 0.5) this.kalimba(t + m.pulse * 0.5, f(pool[4]), 0.1, this.musicBus, 0.3);
    // bass and a soft pad at the top of each bar
    if (p === 0) { this.tone(t, 'sine', f(bass[bar % 4]), f(bass[bar % 4]), m.pulse * 5.5, 0.3, this.musicBus, 0.02); const pad = this.tone(t, 'triangle', f(bass[bar % 4] + 19), f(bass[bar % 4] + 19), m.pulse * 11, 0.035, this.musicBus, 0.5); void pad; }
    if (p === 6 && (I > 0.3 || this.mood === 'boss')) this.tone(t, 'sine', f(bass[bar % 4] + 7), f(bass[bar % 4] + 7), m.pulse * 3, 0.2, this.musicBus, 0.02);
    // shaker on every pulse, leaning on the beats
    this.noise(t, 0.03, (p % 3 === 0 ? 0.075 : 0.035) * (0.6 + I * 0.6), 'highpass', 6500, 6500, 0.7, this.musicBus, 0.001);
    // bell timeline (the seven-stroke pattern) and drums come in with the fight
    if (I > 0.25 && [0, 2, 4, 5, 7, 9, 11].includes(p)) this.ring(t, p === 0 || p === 5 ? [1318, 1975] : [1568, 2350], 0.09, 0.07 * Math.min(1, I * 1.4), this.musicBus);
    if (I > 0.15 && (p === 0 || p === 6 || (bar % 2 === 1 && p === 10))) this.tone(t, 'sine', 120, 44, 0.17, 0.5 * Math.min(1, I * 1.5), this.musicBus);
    if (I > 0.6 && [3, 8, 9].includes(p)) { this.tone(t, 'sine', p === 8 ? 220 : 180, 110, 0.1, 0.24 * I, this.musicBus); this.noise(t, 0.03, 0.12 * I, 'bandpass', 1800, 1800, 1, this.musicBus); }
  }
}
