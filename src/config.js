// Tuning constants. World units: 1 tile = 32 units; the giraffe stands about 5 tiles tall at guard.
export const TILE = 32;
export const STEP = 1 / 120; // fixed simulation step in seconds

export const PLAYER = {
  hw: 14, h: 68,
  runSpeed: 335,
  groundAccel: 3800, groundDecel: 4400, airAccel: 2500,
  jumpV: 640, djumpV: 575, jumpCut: 0.45,
  grav: 1750, fallGrav: 2350, maxFall: 980,
  coyote: 0.1, jumpBuffer: 0.13,
  dashSpeed: 780, dashTime: 0.23, dashCd: 0.4, dashIFrames: [0.02, 0.2],
  hurtIFrames: 0.75,
  heliClimb: 330, heliAccel: 2600, // the whirling neck: climb speed, how fast it bites
  // breath: one store for the dash and the whirling neck. A dash takes a third of it at once, the whirl drinks it
  // while it turns, and it comes back only with her feet on the ground, after a moment's pause.
  stamina: 90, dashCost: 30, heliDrain: 33, staminaRegen: 44, staminaDelay: 0.5, // three dashes, or about two and three quarter seconds of whirl
  maxHp: 100,
  stepHeight: 34,
};

export const VIEW = {
  // Visible world height in units for a given playfield aspect ratio.
  heightFor(aspect, touch) { return aspect > 2.4 ? (touch ? 470 : 530) : aspect > 1.9 ? 600 : 680; }, // phones in landscape get a closer view
};

// Scoring. A cycle is three stages (Clay Quarter, Granite Enclosure, the Undertaker). The points earned in a stage are
// banked when it is finished: walking through a district's gate adds `gate`, felling the boss adds `boss`. A fall ends
// the cycle and keeps only `fallKeep` of the stage that was not finished.
export const SCORE = { gate: 1000, boss: 2000, fallKeep: 0.5 };
export const STAGE_NAMES = { clay: 'Clay Quarter', stone: 'Granite Enclosure', boss: 'The Undertaker' };

export const COLORS = {
  ink: '#0d0a14', plum: '#2a1a33', clay: '#c96a3a', sun: '#ffc45a', cyan: '#3fe0d0', bone: '#f3e6cf',
  danger: '#ff3b4e', gold: '#ffd166', seed: '#7dffb0',
};
