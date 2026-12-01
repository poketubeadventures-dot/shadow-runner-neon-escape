/**
 * Central tuning values for Shadow Runner: Neon Escape.
 * Physics numbers follow the design guide (Section 5) and are tuned for a
 * 1280x720 design resolution. Everything is in pixels / seconds.
 */

export const DESIGN = { W: 1280, H: 720 } as const;

/** Y position of the ground surface (the player's feet rest here). */
export const GROUND_Y = 600;

/** The runner stays in the left third of the screen. */
export const PLAYER_X = 300;

/** 1 metre = this many world pixels. Keeps score/distance readable. */
export const PX_PER_METER = 42;

export const PHYSICS = {
  /** Gravity in px/s^2. With jumpVelocity -880 => ~0.77s airtime, ~168px peak. */
  gravity: 2300,
  /** Launch velocity; negative is up. */
  jumpVelocity: -880,
  /** Held-slide duration in seconds (design guide: 0.55 - 0.75). */
  slideTime: 0.66,
  /** Grace period after leaving the ground where a jump still counts. */
  coyoteTime: 0.08,
  /** A jump pressed this long before landing is remembered. */
  jumpBuffer: 0.1,
  /** Extra downward velocity when sliding mid-air. */
  fastFallVelocity: 1500,
  /** Minimum time between two jump inputs (stops double-fire from a key). */
  jumpCooldown: 0.06,
} as const;

/** Forgiving hitboxes: smaller than the visible art (design guide Section 6). */
export const PLAYER_BODY = {
  standW: 42,
  standH: 112,
  slideW: 66,
  slideH: 52,
} as const;

export const SPEED = {
  start: 320,
  /** Hard ceiling so no pattern ever becomes unreadable. */
  max: 780,
} as const;

export const SCORE = {
  perMeter: 1,
  fragment: 10,
  nearMiss: 25,
  /** Awarded each time the runner passes a district milestone. */
  milestone: 250,
  /** Distance (metres) between district milestones. */
  milestoneMeters: 500,
} as const;

/** A hazard counts as a near miss when the runner clears it by less than this. */
export const NEAR_MISS_GAP = 26;

export interface Stage {
  id: string;
  label: string;
  /** Seconds of survival at which this stage begins. */
  start: number;
  /** Target world speed at the end of the stage. */
  speed: number;
  /** Highest obstacle tier allowed to spawn. */
  maxTier: number;
  /** Seconds of empty road inserted after hard patterns. */
  recovery: number;
}

/**
 * Difficulty director (design guide Section 11). Speed and pattern tier rise
 * in small steps and each variable is capped.
 */
export const STAGES: Stage[] = [
  { id: 'initiation', label: 'INITIATION', start: 0, speed: 340, maxTier: 0, recovery: 0.9 },
  { id: 'city', label: 'CITY ESCAPE', start: 20, speed: 410, maxTier: 1, recovery: 0.8 },
  { id: 'pursuit', label: 'DRONE PURSUIT', start: 45, speed: 480, maxTier: 2, recovery: 0.7 },
  { id: 'overload', label: 'NEON OVERLOAD', start: 90, speed: 560, maxTier: 3, recovery: 0.6 },
  { id: 'blackout', label: 'BLACKOUT', start: 150, speed: 640, maxTier: 4, recovery: 0.55 },
  { id: 'maxthreat', label: 'MAXIMUM THREAT', start: 240, speed: 720, maxTier: 5, recovery: 0.5 },
];

/** Four presentation districts that blend as the run goes on. */
export interface District {
  name: string;
  sky: [string, string];
  far: number;
  mid: number;
  near: number;
  accent: number;
  at: number; // metres
}

export const DISTRICTS: District[] = [
  {
    name: 'NEON DISTRICT',
    sky: ['#0a1030', '#241046'],
    far: 0x2a3f7a,
    mid: 0x1b2a56,
    near: 0x101a38,
    accent: 0x22e6ff,
    at: 0,
  },
  {
    name: 'INDUSTRIAL ZONE',
    sky: ['#1a0f08', '#3a1a10'],
    far: 0x7a4520,
    mid: 0x522c17,
    near: 0x2e1810,
    accent: 0xff8a3c,
    at: 600,
  },
  {
    name: 'UNDERGROUND METRO',
    sky: ['#061018', '#0d2030'],
    far: 0x18506b,
    mid: 0x0f3548,
    near: 0x081e2b,
    accent: 0x8fd8ff,
    at: 1400,
  },
  {
    name: 'SKY DISTRICT',
    sky: ['#120a2c', '#331a4d'],
    far: 0x5b3a8c,
    mid: 0x3a2560,
    near: 0x1d1233,
    accent: 0xc77dff,
    at: 2200,
  },
];

/** Upgrade definitions. Costs are placeholders from the design guide. */
export interface UpgradeDef {
  key: 'shield' | 'magnet' | 'boost' | 'fragment';
  name: string;
  desc: string;
  maxLevel: number;
  costs: number[];
}

export const UPGRADES: UpgradeDef[] = [
  {
    key: 'shield',
    name: 'SHIELD CORE',
    desc: 'Shield pickups last longer and appear more often.',
    maxLevel: 5,
    costs: [250, 500, 1000, 1750, 3000],
  },
  {
    key: 'magnet',
    name: 'MAGNET COIL',
    desc: 'Pulls nearby fragments toward you.',
    maxLevel: 5,
    costs: [300, 600, 1200, 2000, 3200],
  },
  {
    key: 'boost',
    name: 'SURGE BOOST',
    desc: 'Longer low-risk boost with bonus score.',
    maxLevel: 5,
    costs: [400, 800, 1500, 2400, 3600],
  },
  {
    key: 'fragment',
    name: 'FRAGMENT TUNER',
    desc: 'Earn more fragments from every run.',
    maxLevel: 5,
    costs: [250, 500, 1000, 1750, 3000],
  },
];
