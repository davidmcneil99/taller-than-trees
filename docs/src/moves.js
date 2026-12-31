// The Neck-Staff move set. The neck is the haft and the head is the hammer: the crown and ossicones
// are the striking face (the "mail" of a poleaxe), the muzzle is the beak used to hook.
//
// Each move is a short keyframed animation of the neck and body. Channels:
//   a     elevation of the neck in degrees (0 forward, 90 straight up, 180 straight back over the body)
//   az    azimuth swing in degrees for horizontal sweeps (0 in plane, 90 toward the viewer, 180 back)
//   r     reach as a fraction of neck length (below 1 the neck coils, above 1 it stretches)
//   hp    head pitch relative to the neck (about -75 keeps the head square on the haft)
//   bx,by body offset, pitch body pitch in degrees (positive is nose down), crouch 0..1
//
// Rhythm: a tap while a move is still playing chains its `quick` follow-up. Waiting until the move has
// finished (the neck visibly winds up and the ossicones glint) and then tapping chains its `pause` follow-up.
import { ease } from './util.js';

export const CH = ['a', 'az', 'r', 'hp', 'bx', 'by', 'pitch', 'crouch'];
// Guard: the point carried low and forward, the root of the neck slightly drawn, weight on the hind legs.
export const GUARD = { a: 49, az: 0, r: 0.9, hp: -64, bx: -2, by: 0, pitch: -1.5, crouch: 0.1 };

const G = { a: 49, az: 0, r: 0.9, hp: -64, bx: -1, by: 0, pitch: -1.5, crouch: 0.1, e: 'io' };

const RAW = {
  // ---- quick thrusts: spear "zha" and bo "tsuki" at three heights ----
  jab1: {
    name: 'Thrust', thrust: 0.088, dur: 0.30, chainAt: 0.15, expire: 0.80, glint: 0.46, quick: 'jab2', pause: 'sweep',
    hits: [{ t0: 0.05, t1: 0.135, dmg: 8, kx: 110, ky: -20, stop: 0.03, shake: 0.1, tag: 'light' }],
    impulse: [{ t: 0.03, v: 230 }], trail: 'light',
    keys: [
      { t: 0.05, a: 13, r: 0.56, hp: -58, bx: -7, pitch: -3, crouch: 0.5, w: 1, e: 'out' },
      { t: 0.09, a: 2, r: 1.14, hp: -64, bx: 14, pitch: -1.5, crouch: 0.6, w: 1, e: 'in' },
      { t: 0.14, a: 3, r: 1.07, hp: -62, bx: 13, pitch: -1, crouch: 0.55, w: 1, e: 'out' },
      // the follow-through carries on round the viewer's side into the tail guard (weapon trailing behind,
      // head in line with the haft)
      { t: 0.46, a: 33, az: 152, r: 1.0, hp: -18, bx: -8, pitch: -7, crouch: 0.34, e: 'io' },
      { t: 0.80, a: 35, az: 147, r: 0.99, hp: -20, bx: -7, pitch: -6, crouch: 0.32, e: 'io' },
    ],
  },
  jab2: {
    name: 'High Thrust', thrust: 0.086, dur: 0.30, chainAt: 0.15, expire: 0.88, glint: 0.52, quick: 'jab3', pause: 'wheel', aimBias: -0.36, sink: 0.3,
    hits: [{ t0: 0.05, t1: 0.135, dmg: 8, kx: 120, ky: -30, stop: 0.03, shake: 0.1, tag: 'light' }],
    impulse: [{ t: 0.03, v: 230 }], trail: 'light',
    keys: [
      { t: 0.045, a: 27, r: 0.58, hp: -56, bx: -5, pitch: -3, crouch: 0.28, w: 1, e: 'out' },
      { t: 0.088, a: 16, r: 1.14, hp: -68, bx: 13, pitch: -3, crouch: 0.26, w: 1, e: 'in' },
      { t: 0.14, a: 17, r: 1.06, hp: -66, bx: 11, pitch: -2.5, crouch: 0.24, w: 1, e: 'out' },
      // the big arc: the neck carries straight on up and back over the body
      { t: 0.52, a: 162, r: 1.0, hp: -16, bx: -9, pitch: -13, crouch: 0.16, e: 'io' },
      { t: 0.88, a: 157, r: 0.98, hp: -18, bx: -8, pitch: -12, crouch: 0.14, e: 'io' },
    ],
  },
  jab3: {
    name: 'Low Lunge', thrust: 0.098, dur: 0.34, chainAt: 0.17, expire: 0.88, glint: 0.54, quick: 'hammer', pause: 'whirl', aimBias: 0.2,
    hits: [{ t0: 0.06, t1: 0.155, dmg: 11, kx: 250, ky: -70, stop: 0.05, shake: 0.2, tag: 'light' }],
    impulse: [{ t: 0.04, v: 340 }], trail: 'light',
    keys: [
      { t: 0.055, a: 4, r: 0.5, hp: -58, bx: -8, pitch: -3, crouch: 0.72, w: 1, e: 'out' },
      { t: 0.10, a: -8, r: 1.17, hp: -64, bx: 18, pitch: -1, crouch: 0.8, w: 1, e: 'in' },
      { t: 0.16, a: -7, r: 1.08, hp: -62, bx: 16, pitch: -1, crouch: 0.74, w: 1, e: 'out' },
      // coils low and behind, ready to spin
      { t: 0.54, a: 24, az: 154, r: 0.94, hp: -20, bx: -6, pitch: -5, crouch: 0.46, e: 'io' },
      { t: 0.88, a: 26, az: 149, r: 0.94, hp: -22, bx: -5, pitch: -5, crouch: 0.44, e: 'io' },
    ],
  },
  // ---- overhead: naginata furiage-men-uchi, staff "pi" ----
  hammer: {
    name: 'Hammer Fall', dur: 0.52, chainAt: 0.36, expire: 0.52, big: true,
    hits: [{ t0: 0.165, t1: 0.26, dmg: 20, kx: 170, ky: 140, stop: 0.085, shake: 0.45, tag: 'heavy', slam: true }],
    impulse: [{ t: 0.14, v: 210 }], trail: 'heavy',
    keys: [
      { t: 0.15, a: 118, r: 1.0, hp: -30, bx: -10, pitch: -17, crouch: 0.2, e: 'out' },
      { t: 0.225, a: -40, r: 1.12, hp: -84, bx: 12, pitch: 9, crouch: 0.5, e: 'in3' },
      { t: 0.30, a: -36, r: 1.04, hp: -80, bx: 11, pitch: 7, crouch: 0.45, e: 'out' },
      { t: 0.52, ...G },
    ],
  },
  // ---- tour de bras from the tail guard: a full-arm horizontal sweep (staff "sao") ----
  sweep: {
    name: "Reaper's Sweep", dur: 0.44, chainAt: 0.27, expire: 0.94, glint: 0.60, quick: 'sweep2', pause: 'hammer2', big: true,
    hits: [{ t0: 0.09, t1: 0.21, dmg: 15, kx: 270, ky: -90, stop: 0.06, shake: 0.3, tag: 'heavy' }],
    impulse: [{ t: 0.06, v: 210 }], trail: 'heavy',
    keys: [
      { t: 0.06, a: 14, az: 190, r: 1.0, hp: -24, bx: -8, pitch: -4, crouch: 0.45, w: 0.6, e: 'out' },
      { t: 0.185, a: 2, az: -8, r: 1.13, hp: -78, bx: 13, pitch: -1, crouch: 0.6, w: 1, e: 'in' },
      { t: 0.26, a: 4, az: -32, r: 1.05, hp: -76, bx: 11, pitch: -1, crouch: 0.5, w: 1, e: 'out' },
      // carries on up overhead for the finishing hammer
      { t: 0.60, a: 116, az: 0, r: 1.0, hp: -30, bx: -9, pitch: -15, crouch: 0.18, e: 'io' },
      { t: 0.94, a: 112, az: 0, r: 0.99, hp: -32, bx: -8, pitch: -14, crouch: 0.18, e: 'io' },
    ],
  },
  sweep2: {
    name: 'Returning Tide', dur: 0.46, chainAt: 0.30, expire: 0.46, big: true,
    hits: [{ t0: 0.04, t1: 0.20, dmg: 15, kx: -200, ky: -110, stop: 0.06, shake: 0.3, tag: 'heavy' }],
    trail: 'heavy',
    keys: [
      { t: 0.04, a: 3, az: -40, r: 1.02, hp: -76, bx: 8, crouch: 0.5, w: 1, e: 'out' },
      { t: 0.17, a: 2, az: 186, r: 1.13, hp: -70, bx: -8, pitch: -3, crouch: 0.6, w: 1, e: 'in' },
      { t: 0.24, a: 4, az: 200, r: 1.04, hp: -68, bx: -7, pitch: -3, crouch: 0.5, w: 0.6, e: 'out' },
      { t: 0.46, ...G, conv: true },
    ],
  },
  hammer2: {
    name: 'Tower Breaker', dur: 0.50, chainAt: 0.34, expire: 0.50, big: true,
    hits: [{ t0: 0.035, t1: 0.13, dmg: 28, kx: 190, ky: 160, stop: 0.11, shake: 0.65, tag: 'heavy', slam: true, shock: true }],
    impulse: [{ t: 0.02, v: 220 }], trail: 'heavy',
    keys: [
      { t: 0.035, a: 122, r: 1.0, hp: -30, bx: -10, pitch: -17, crouch: 0.2, e: 'out' },
      { t: 0.10, a: -42, r: 1.13, hp: -84, bx: 13, pitch: 10, crouch: 0.55, e: 'in3' },
      { t: 0.19, a: -37, r: 1.05, hp: -80, bx: 12, pitch: 8, crouch: 0.5, e: 'out' },
      { t: 0.50, ...G },
    ],
  },
  // ---- naginata furikaeshi: the blade is carried round behind and over the top ----
  wheel: {
    name: 'Crescent Wheel', dur: 0.50, chainAt: 0.30, expire: 0.50, quick: 'scoop', big: true,
    hits: [{ t0: 0.045, t1: 0.16, dmg: 25, kx: 210, ky: 170, stop: 0.1, shake: 0.55, tag: 'heavy', slam: true }],
    impulse: [{ t: 0.05, v: 270 }], trail: 'heavy',
    keys: [
      { t: 0.04, a: 170, r: 1.0, hp: -18, bx: -10, pitch: -15, crouch: 0.2, e: 'out' },
      { t: 0.13, a: -40, r: 1.14, hp: -86, bx: 14, pitch: 10, crouch: 0.5, e: 'in' },
      { t: 0.21, a: -35, r: 1.05, hp: -82, bx: 12, pitch: 8, crouch: 0.45, e: 'out' },
      { t: 0.50, ...G },
    ],
  },
  // ---- rising cut: halberd Unterhau, bo sukui-age ----
  scoop: {
    name: 'Rising Sun', dur: 0.42, chainAt: 0.26, expire: 0.42, big: true,
    hits: [{ t0: 0.035, t1: 0.15, dmg: 14, kx: 40, ky: -780, stop: 0.06, shake: 0.3, tag: 'launch' }],
    trail: 'heavy',
    keys: [
      { t: 0.03, a: -42, r: 1.0, hp: -70, bx: 9, pitch: 8, crouch: 0.55, e: 'out' },
      { t: 0.12, a: 98, r: 1.13, hp: -52, bx: 4, pitch: -10, crouch: 0, e: 'in' },
      { t: 0.20, a: 106, r: 1.04, hp: -50, bx: 2, pitch: -8, crouch: 0, e: 'out' },
      { t: 0.42, ...G },
    ],
  },
  // ---- flowering staff (wu hua): the weapon wheels round the body ----
  whirl: {
    name: 'Flowering Staff', dur: 0.66, chainAt: 0.56, expire: 0.66, big: true,
    hits: [
      { t0: 0.04, t1: 0.17, dmg: 8, kx: 40, ky: -40, stop: 0.025, shake: 0.12, tag: 'light' },
      { t0: 0.17, t1: 0.30, dmg: 8, kx: 40, ky: -40, stop: 0.025, shake: 0.12, tag: 'light' },
      { t0: 0.30, t1: 0.42, dmg: 8, kx: 40, ky: -40, stop: 0.025, shake: 0.12, tag: 'light' },
      { t0: 0.42, t1: 0.54, dmg: 18, kx: 340, ky: -170, stop: 0.09, shake: 0.45, tag: 'heavy' },
    ],
    trail: 'heavy',
    keys: [
      { t: 0.04, a: 4, az: 190, r: 1.0, hp: -70, bx: -3, crouch: 0.6, w: 1, e: 'out' },
      { t: 0.52, a: -2, az: -720, r: 1.1, hp: -80, bx: 3, crouch: 0.65, w: 1, e: 'lin' },
      { t: 0.58, a: 0, az: -745, r: 1.04, hp: -82, bx: 4, crouch: 0.55, w: 1, e: 'out' },
      { t: 0.66, ...G, az: -720 },
    ],
  },
  // ---- naginata sune-uchi, then the beak of the poleaxe hooks the leg ----
  shin: {
    name: 'Shin Hook', dur: 0.42, chainAt: 0.25, expire: 0.42, quick: 'scoop',
    hits: [{ t0: 0.06, t1: 0.2, dmg: 10, kx: -150, ky: -130, stop: 0.05, shake: 0.2, tag: 'trip' }],
    trail: 'light',
    keys: [
      { t: 0.05, a: 40, r: 0.85, hp: -60, bx: -2, crouch: 0.5, e: 'out' },
      { t: 0.11, a: -37, r: 1.16, hp: -38, bx: 12, pitch: 10, crouch: 0.7, e: 'in' },
      { t: 0.21, a: -32, r: 0.78, hp: -104, bx: 4, pitch: 6, crouch: 0.6, e: 'out' },
      { t: 0.42, ...G },
    ],
  },
  // ---- air ----
  airchop: {
    name: 'Falling Leaf', dur: 0.34, chainAt: 0.18, expire: 0.34, quick: 'airsweep', air: true,
    hits: [{ t0: 0.06, t1: 0.16, dmg: 12, kx: 120, ky: 260, stop: 0.05, shake: 0.22, tag: 'heavy' }],
    trail: 'heavy',
    keys: [
      { t: 0.055, a: 112, r: 0.98, hp: -48, pitch: -8, e: 'out' },
      { t: 0.12, a: -46, r: 1.12, hp: -84, pitch: 12, e: 'in' },
      { t: 0.19, a: -40, r: 1.04, hp: -80, pitch: 9, e: 'out' },
      { t: 0.34, ...G },
    ],
  },
  airsweep: {
    name: 'Sky Sweep', dur: 0.36, chainAt: 0.22, expire: 0.36, air: true,
    hits: [{ t0: 0.04, t1: 0.17, dmg: 12, kx: 250, ky: -60, stop: 0.05, shake: 0.22, tag: 'heavy' }],
    trail: 'heavy',
    keys: [
      { t: 0.045, a: 24, az: 150, r: 1.0, hp: -64, pitch: -3, e: 'out' },
      { t: 0.14, a: -10, az: -10, r: 1.13, hp: -86, pitch: 4, w: 1, e: 'in' },
      { t: 0.20, a: -8, az: -28, r: 1.05, hp: -84, w: 1, e: 'out' },
      { t: 0.36, ...G },
    ],
  },
  rising: {
    name: 'Rising Sun', dur: 0.40, chainAt: 0.24, expire: 0.40, quick: 'airchop', air: true, selfLaunch: 560, big: true,
    hits: [{ t0: 0.03, t1: 0.16, dmg: 13, kx: 30, ky: -800, stop: 0.06, shake: 0.3, tag: 'launch' }],
    trail: 'heavy',
    keys: [
      { t: 0.03, a: -38, r: 1.0, hp: -70, bx: 8, pitch: 8, e: 'out' },
      { t: 0.11, a: 98, r: 1.13, hp: -52, bx: 3, pitch: -12, e: 'in' },
      { t: 0.20, a: 106, r: 1.04, hp: -50, pitch: -9, e: 'out' },
      { t: 0.40, ...G },
    ],
  },
  dive: { // held while plunging; the landing plays `diveHit`
    name: 'Falling Star', dur: 9, chainAt: 9, expire: 9, air: true, big: true,
    hits: [{ t0: 0.1, t1: 9, dmg: 10, kx: 60, ky: 300, stop: 0.03, shake: 0.15, tag: 'heavy' }],
    trail: 'heavy',
    keys: [
      { t: 0.09, a: 118, r: 0.96, hp: -40, pitch: -14, e: 'out' },
      { t: 0.16, a: 122, r: 1.0, hp: -42, pitch: 16, e: 'io' },
      { t: 9, a: 122, r: 1.0, hp: -42, pitch: 16 },
    ],
  },
  diveHit: {
    name: 'Falling Star', dur: 0.46, chainAt: 0.32, expire: 0.46, big: true,
    hits: [{ t0: 0.0, t1: 0.09, dmg: 24, kx: 200, ky: -330, stop: 0.11, shake: 0.7, tag: 'heavy', slam: true, shock: true }],
    trail: 'heavy',
    keys: [
      { t: 0.035, a: -44, r: 1.14, hp: -84, bx: 12, pitch: 10, crouch: 0.75, e: 'in' },
      { t: 0.14, a: -38, r: 1.05, hp: -80, bx: 10, pitch: 8, crouch: 0.6, e: 'out' },
      { t: 0.46, ...G },
    ],
  },
  // ---- charged thrust released from the short serpent guard ----
  lunge: {
    name: 'Coiled Lunge', thrust: 0.03, dur: 0.48, chainAt: 0.34, expire: 0.48, big: true, dashMove: { t: 0.2, v: 940 },
    hits: [{ t0: 0.0, t1: 0.22, dmg: 30, kx: 360, ky: -90, stop: 0.09, shake: 0.5, tag: 'heavy', pierce: true }],
    trail: 'heavy',
    keys: [
      { t: 0.035, a: 0, r: 1.2, hp: -64, bx: 17, pitch: -1, crouch: 0.78, w: 0.7, e: 'in' },
      { t: 0.22, a: 1, r: 1.12, hp: -62, bx: 15, pitch: -1, crouch: 0.66, w: 0.7, e: 'lin' },
      { t: 0.48, ...G },
    ],
  },
  dashStrike: {
    name: 'Passing Thrust', thrust: 0.035, dur: 0.36, chainAt: 0.2, expire: 0.36, quick: 'jab2',
    hits: [{ t0: 0.02, t1: 0.15, dmg: 14, kx: 280, ky: -80, stop: 0.06, shake: 0.28, tag: 'heavy' }],
    impulse: [{ t: 0.0, v: 520 }], trail: 'heavy',
    keys: [
      { t: 0.04, a: -1, r: 1.18, hp: -64, bx: 17, pitch: 0, crouch: 0.72, w: 1, e: 'in' },
      { t: 0.16, a: 0, r: 1.08, hp: -62, bx: 14, pitch: 0, crouch: 0.6, w: 1, e: 'out' },
      { t: 0.36, ...G },
    ],
  },
};

function compile(keys) {
  let prev = { ...GUARD };
  return keys.map((k) => {
    const o = { t: k.t, e: ease[k.e || 'io'], conv: !!k.conv, w: k.w || 0 };
    for (const c of CH) o[c] = k[c] !== undefined ? k[c] : prev[c];
    prev = o;
    return o;
  });
}

export const MOVES = {};
for (const id in RAW) {
  const m = RAW[id];
  const keys = compile(m.keys);
  const aimKey = keys.find((k) => k.w >= 0.99) || keys.find((k) => k.w > 0);
  MOVES[id] = { ...m, id, keys, aimBase: aimKey ? aimKey.a : null };
}

// Re-express a pose that points backwards in the plane (a > 90) as a low pose swung round behind (az 180),
// or the reverse, so interpolation between the two families takes the short visual path.
function asBack(p) { return { ...p, a: 180 - p.a, az: 180 }; }
function asPlane(p) { const o = { ...p }; const c = Math.cos((p.az * Math.PI) / 180); if (c < 0) { o.a = 180 - p.a; } o.az = 0; return o; }

export function prepStart(move, start) {
  const k0 = move.keys[0];
  const backKey = Math.cos((k0.az * Math.PI) / 180) < -0.3;
  const startFront = Math.cos((start.az * Math.PI) / 180) > 0.3;
  if (backKey && startFront && start.a > 95) return asBack(start);
  if (!backKey && !startFront && k0.a > 95) return asPlane(start);
  return start;
}

// Sample a move's pose at time t into `out`. `start` is the pose held when the move began.
export function samplePose(move, t, start, out) {
  const keys = move.keys;
  let k0 = start, k1 = keys[0], t0 = 0;
  if (t > keys[0].t) {
    let i = 1;
    while (i < keys.length - 1 && t > keys[i].t) i++;
    k0 = keys[i - 1]; k1 = keys[i]; t0 = k0.t;
    if (t >= k1.t) { for (const c of CH) out[c] = k1[c]; out.w = k1.w; return out; }
    if (k1.conv) k0 = asPlane(k0);
  }
  const span = k1.t - t0;
  const u = span > 0 ? k1.e(Math.min(1, Math.max(0, (t - t0) / span))) : 1;
  for (const c of CH) out[c] = k0[c] + (k1[c] - k0[c]) * u;
  out.w = (k0.w || 0) + (k1.w - (k0.w || 0)) * u; // how much vertical aim tracking applies right now
  return out;
}

// The rhythm strings shown in the move list. '.' is a tap, '-' is a pause, '_' is a hold.
export const STRINGS = [
  { name: 'Three Gates', pattern: '...', note: 'Spear thrusts at middle, high and low. After bo tsuki and the spear zha.', short: 'Spear thrusts: middle, high, low.' },
  { name: 'Hammer Fall', pattern: '....', note: 'A fourth tap brings the head down from overhead. After naginata furiage-men-uchi.', short: 'Then the head falls from overhead.' },
  { name: "Reaper's Sweep", pattern: '.-.', note: 'Wait for the neck to trail behind, then a full-arm horizontal blow. After the poleaxe tour de bras.', short: 'Let the neck trail behind, then sweep.' },
  { name: 'Returning Tide', pattern: '.-..', note: 'The sweep comes straight back the other way and catches what is behind you.', short: 'The sweep comes straight back.' },
  { name: 'Tower Breaker', pattern: '.-.-.', note: 'Three slow beats. The last is an overhead blow that shakes the ground.', short: 'Three slow beats, then the ground shakes.' },
  { name: 'Crescent Wheel', pattern: '..-.', note: 'The neck wheels round behind and over the top. After naginata furikaeshi.', short: 'The neck wheels behind and over the top.' },
  { name: 'Rising Sun', pattern: '..-..', note: 'Follow the wheel with a rising cut that launches. After the halberd Unterhau.', short: 'After the wheel, a rising cut.' },
  { name: 'Flowering Staff', pattern: '...-.', note: 'Coil, then spin the neck round the body. After the staff flourish wu hua.', short: 'Coil, then spin round the body.' },
  { name: 'Coiled Lunge', pattern: '_', note: 'Hold to coil like a serpent, release to pierce through the line.', short: 'Hold to coil, release to pierce.' },
  { name: 'Shin Hook', pattern: 'v.', note: 'Down and tap. A low cut that hooks the leg. After naginata sune-uchi.', short: 'Down and tap: hooks the leg.' },
  { name: 'Falling Star', pattern: '^v.', note: 'In the air, down and tap to plunge.' },
];
