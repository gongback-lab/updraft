/**
 * UPDRAFT — central tuning table.
 *
 * Every value here is owned by the design, not by the renderer: the simulation
 * reads only from this file so a tournament organiser can retune difficulty
 * without touching game logic.
 *
 * Units: times are milliseconds, geometry is in arena units (see ARENA).
 */

export const VERSION = '1.0.0';
export const GAME_NAME = 'UPDRAFT';

/** Virtual playfield. The renderer letterboxes this and nothing else. */
export const ARENA = {
  landscape: { w: 1000, h: 600 },
  portrait: { w: 600, h: 1000 },
};

export const TIMING = {
  /** 3 · 2 · 1 · GO before the first phase. */
  countdownMs: 2400,
  /** Banner between two phases. */
  transitionMs: 1100,
  /** Kiosk mode returns to the attract loop after a run. */
  resultAutoResetMs: 12000,
  /** Fixed simulation step (logic is deterministic at this rate). */
  stepMs: 1000 / 60,
  /** Maximum simulated time accepted in one call (spiral-of-death guard). */
  maxCatchUpMs: 250,
};

export const PHASES = [
  {
    id: 'pulse',
    label: 'PULSE',
    sub: 'Reaction · Trigger discipline',
    brief: 'Tap the moment the ring locks on the core.',
    hint: 'A HOLD marker is a trap. Never tap it.',
    durationMs: 20000,
  },
  {
    id: 'flick',
    label: 'FLICK',
    sub: 'Aim · Target priority',
    brief: 'Pop the drones before they fade.',
    hint: 'Gold pays triple. Shielded costs you.',
    durationMs: 25000,
  },
  {
    id: 'drift',
    label: 'DRIFT',
    sub: 'Tracking · Sustained aim',
    brief: 'Hold the crosshair on the runner.',
    hint: 'Surge bursts pay double.',
    durationMs: 25000,
  },
];

/** Difficulty ramps linearly from `start` to `end` across a phase. */
export const PULSE = {
  coreRate: 0.062, // core radius as a fraction of min(arena)
  ringOuter: 3.1, // ring starts at ringOuter × core radius
  ringInner: 0.42, // and collapses to ringInner × core radius
  lifeMs: { start: 1350, end: 980 },
  gapMs: { start: 430, end: 240 },
  hazardChance: { start: 0.18, end: 0.34 },
  /** Timing windows as a fraction of the signal's life. */
  perfectWindow: 0.058,
  goodWindow: 0.125,
  /* Scoring */
  perfectBase: 320,
  goodBase: 200,
  disciplineBase: 80,
  missPenalty: -55,
  expirePenalty: -40,
  hazardPenalty: -120,
  perfectHeat: 5,
  goodHeat: 4,
  disciplineHeat: 3,
  missHeat: -8,
  hazardHeat: -16,
};

export const FLICK = {
  targetRate: 0.056, // radius as a fraction of min(arena)
  priorityScale: 0.74, // gold targets are smaller
  decoyScale: 0.94,
  lifeMs: { start: 1300, end: 850 },
  priorityLifeScale: 0.78,
  spawnMs: { start: 1050, end: 560 },
  priorityChance: { start: 0.18, end: 0.28 },
  decoyChance: { start: 0.12, end: 0.22 },
  maxConcurrent: { start: 1, end: 3 },
  /** Headshot: click within this fraction of the radius. */
  headshotFraction: 0.46,
  headshotRate: 0.5,
  minGapFactor: 2.25, // centre distance ≥ minGapFactor × radius
  spawnTries: 10,
  /* Scoring */
  normalBase: 85,
  priorityBase: 190,
  hitHeat: 3,
  decoyPenalty: -140,
  decoyHeat: -16,
  expireHeat: -4,
  accuracyBonusAt: 0.8,
  accuracyBonusRate: 320,
};

export const DRIFT = {
  runnerRate: 0.065,
  tickMs: 120,
  surgeEveryMs: 3600,
  surgeMs: 1150,
  speed: { start: 0.85, end: 1.18 },
  /** Runner path: two sine components, in arena fractions. */
  path: { ax: 0.24, ay: 0.16, bx: 0.09, by: 0.07, periodA: 2600, periodB: 1100 },
  /* Scoring */
  tickBase: 10,
  surgeRate: 2,
  onHeat: 2,
  offHeat: -3,
  ratioBonusAt: 0.6,
  ratioBonusRate: 520,
};

export const LEADERBOARD = {
  storageKey: 'updraft.board.v1',
  maxEntries: 120,
  visibleEntries: 10,
  nameMaxLength: 12,
  /** Ignore an identical submission that lands within this window (double-tap). */
  duplicateWindowMs: 4000,
  defaultName: 'PLAYER',
};

export const RANKS = [
  { key: 'ground', label: 'GROUND CREW', min: 0, color: '#7b8ba3' },
  { key: 'climber', label: 'CLIMBER', min: 5000, color: '#4dd6a8' },
  { key: 'ridgeline', label: 'RIDGELINE', min: 11000, color: '#4db8ff' },
  { key: 'jetstream', label: 'JETSTREAM', min: 17000, color: '#9a7bff' },
  { key: 'stratos', label: 'STRATOSPHERE', min: 23000, color: '#ff7bd0' },
  { key: 'ninth', label: 'NINTH SKY', min: 29000, color: '#ffd166' },
];

/** Score → displayed altitude in metres (pure flavour, never used in scoring). */
export const ALTITUDE = { metresPerPoint: 0.5 };
