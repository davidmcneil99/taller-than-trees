// Teachings (perks chosen between districts), talismans (stat picks from chests), the granary (permanent
// upgrades bought with seeds) and the staff school (techniques and abilities bought with cowries at the end of a
// district, and kept for good). Everything permanent is kept in the browser between runs.
export const TEACHINGS = [
  { id: 'patient', name: 'The Patient Neck', text: 'Strikes thrown after a pause hit 35% harder.' },
  { id: 'thorn', name: 'Thorn Hide', text: 'Dashing through a machine cuts it for 14.' },
  { id: 'diet', name: 'Acacia Diet', text: 'Every machine you break restores 4 health.' },
  { id: 'reach', name: 'Long Shadow', text: 'Your strikes reach a little further.' },
  { id: 'drummer', name: "Drummer's Wrist", text: 'All strikes come out 12% faster.' },
  { id: 'glint', name: 'Sun Glint', text: 'The perfect window is twice as wide and perfect strikes hit harder.' },
  { id: 'shock', name: 'Hammer Hand', text: 'Every overhead slam sends a shock through the ground.' },
  { id: 'keeper', name: 'Calabash Keeper', text: 'Carry one more calabash, filled now.' },
  { id: 'pride', name: 'Tall Pride', text: '+25 maximum health, and heal 25.' },
  { id: 'wind', name: 'Second Wind', text: 'Once per district, a killing blow leaves you standing.' },
  { id: 'bane', name: 'Scavenger\u2019s Bane', text: 'Staggered, tripped and airborne machines take 30% more.' },
];

export const TALISMANS = [
  { id: 'ember', name: 'Ember Bead', sub: 'strength', text: '+15% damage', color: '#ff8a5c' },
  { id: 'gale', name: 'Gale Bead', sub: 'speed', text: '+8% strike speed', color: '#58e6d4' },
  { id: 'root', name: 'Root Bead', sub: 'health', text: '+20 maximum health', color: '#9dff9a' },
];

export const GRANARY = [
  { id: 'flask', name: 'Deeper Calabash', text: 'Start with one more calabash charge.', max: 2, cost: [20, 45] },
  { id: 'hp', name: 'Thick Hide', text: '+15 starting health.', max: 3, cost: [12, 26, 44] },
  { id: 'power', name: 'Iron Ossicones', text: '+8% starting damage.', max: 3, cost: [15, 32, 55] },
  { id: 'lesson', name: 'Remembered Lesson', text: 'Start each run with a random teaching.', max: 1, cost: [50] },
];

// The staff school. You begin with the three thrusts, the air strikes, the dash and the guard; everything else is
// learned here, once, and is yours in every run after. `needs` names the technique that must be learned first.
export const SCHOOL = [
  { id: 'hammer', name: 'Hammer Fall', pattern: '....', cost: 80, text: 'A fourth tap brings the head down from overhead.' },
  { id: 'shin', name: 'Shin Hook', pattern: 'v.', cost: 80, text: 'Down and tap: a low cut that trips what it hooks.' },
  { id: 'sweep', name: "Reaper's Sweep", pattern: '.-.', cost: 120, text: 'Tap, wait for the glint, tap: a full horizontal blow.' },
  { id: 'tide', name: 'Returning Tide', pattern: '.-..', cost: 130, needs: 'sweep', text: 'The sweep comes straight back and catches what is behind you.' },
  { id: 'tower', name: 'Tower Breaker', pattern: '.-.-.', cost: 190, needs: 'sweep', text: 'Three slow beats. The last shakes the ground.' },
  { id: 'wheel', name: 'Crescent Wheel', pattern: '..-.', cost: 140, text: 'The neck wheels round behind and over the top.' },
  { id: 'sun', name: 'Rising Sun', pattern: '..-..', cost: 170, needs: 'wheel', text: 'After the wheel, a rising cut that launches. Also from a jump.' },
  { id: 'flower', name: 'Flowering Staff', pattern: '...-.', cost: 230, text: 'Coil, then spin the neck round the body.' },
  { id: 'coil', name: 'Coiled Lunge', pattern: '_', cost: 140, text: 'Hold to coil like a serpent, release to pierce the line.' },
  { id: 'star', name: 'Falling Star', pattern: '^v.', cost: 120, text: 'In the air, down and tap: plunge head first.' },
  { id: 'triple', name: 'Dust Walker', glyph: 'jump3', cost: 200, text: 'A third jump in the air.' },
  { id: 'heli', name: 'Whirling Neck', glyph: 'rotor', cost: 320, needs: 'triple', text: 'Keep the third jump held. The neck spins like a rotor, lifts you far above any leap, and cuts what it touches.' },
];
// which technique each move belongs to; a move not listed here is known from the start
export const MOVE_TECH = { hammer: 'hammer', shin: 'shin', sweep: 'sweep', sweep2: 'tide', hammer2: 'tower', wheel: 'wheel', scoop: 'sun', rising: 'sun', whirl: 'flower', lunge: 'coil', dive: 'star', diveHit: 'star' };
export const techName = (id) => { const t = SCHOOL.find((q) => q.id === id); return t ? t.name : id; };

const KEY = 'taller-than-trees.meta.v1';
export function loadMeta() {
  // (name: the one shown on the shared leaderboard; mine: this player's own best cycles, kept on the device)
  const base = { seeds: 0, up: {}, tech: {}, best: 0, runs: 0, wins: 0, seenIntro: false, muted: false, name: '', mine: [] };
  try { const raw = shellLoad() || localStorage.getItem(KEY); if (raw) { const m = { ...base, ...JSON.parse(raw) }; if (!m.tech || typeof m.tech !== 'object') m.tech = {}; if (!m.up || typeof m.up !== 'object') m.up = {}; if (!Array.isArray(m.mine)) m.mine = []; if (typeof m.name !== 'string') m.name = ''; return m; } } catch (e) { /* storage may be unavailable; play without it */ }
  return base;
}
export function saveMeta(meta) { let s; try { s = JSON.stringify(meta); } catch (e) { return; } shellSave(s); try { localStorage.setItem(KEY, s); } catch (e) { /* ignore */ } }
// Inside the phone app the shell keeps a copy of the progress as well (window.Shell is not there in a browser).
// A browser's own storage is written to disk some seconds after a save, so an app closed straight after a run
// could lose it; the shell's copy is written as the app leaves the screen.
function shellLoad() { try { return window.Shell && window.Shell.load ? window.Shell.load() : null; } catch (e) { return null; } }
function shellSave(s) { try { if (window.Shell && window.Shell.save) window.Shell.save(s); } catch (e) { /* ignore */ } }

export function applyTeaching(p, id) {
  p.perks[id] = true;
  if (id === 'triple') p.maxAirJumps = 2;
  else if (id === 'drummer') p.tempo += 0.12;
  else if (id === 'keeper') { p.maxFlasks++; p.flasks++; }
  else if (id === 'pride') { p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + 25); }
  else if (id === 'wind') p.windReady = true;
}
export function applyTalisman(p, id) {
  if (id === 'ember') p.power += 0.15;
  else if (id === 'gale') p.tempo += 0.08;
  else { p.maxHp += 20; p.hp += 20; }
}
