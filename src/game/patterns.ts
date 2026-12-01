/**
 * Hand-designed obstacle patterns (design guide Section 7).
 *
 * Key decision: offsets are authored in SECONDS of travel, not pixels.
 * A pattern therefore has the same rhythm at every speed, which makes it
 * physically solvable at any difficulty. Speed then only affects how fast the
 * world scrolls past and how quickly score accrues; difficulty comes from
 * pattern complexity and from shrinking recovery gaps between patterns.
 *
 * Timing budget (see PHYSICS):
 *   jump airtime 0.77s, slide 0.66s
 *   -> jump-then-slide needs >= 1.15s
 *   -> slide-then-jump needs >= 1.05s
 *   -> jump-then-jump needs >= 1.00s
 */

export type HazardType = 'spike' | 'crate' | 'laser' | 'pit' | 'drone';

export interface ItemSpec {
  type: HazardType;
  /** Seconds after the pattern starts. */
  at: number;
  /** Pit width in px (ignored for other types). */
  width?: number;
}

export type FragmentStyle = 'none' | 'line' | 'arc' | 'high' | 'double-arc';

export interface Pattern {
  id: string;
  tier: number;
  items: ItemSpec[];
  /** Seconds of clear road added after the pattern's last item. */
  tail: number;
  fragments: FragmentStyle;
  /** Optional tutorial hint shown the first time this pattern appears. */
  teach?: 'jump' | 'slide';
}

export const PATTERNS: Pattern[] = [
  /* ---------------- tier 0 : initiation ---------------- */
  {
    id: 'spike-intro',
    tier: 0,
    items: [{ type: 'spike', at: 0 }],
    tail: 1.3,
    fragments: 'arc',
    teach: 'jump',
  },
  {
    id: 'crate-intro',
    tier: 0,
    items: [{ type: 'crate', at: 0 }],
    tail: 1.3,
    fragments: 'arc',
  },
  {
    id: 'laser-intro',
    tier: 0,
    items: [{ type: 'laser', at: 0 }],
    tail: 1.4,
    fragments: 'line',
    teach: 'slide',
  },
  {
    id: 'spike-line',
    tier: 0,
    items: [{ type: 'spike', at: 0 }],
    tail: 1.2,
    fragments: 'line',
  },

  /* ---------------- tier 1 : city escape ---------------- */
  {
    id: 'crate-then-spike',
    tier: 1,
    items: [
      { type: 'crate', at: 0 },
      { type: 'spike', at: 1.15 },
    ],
    tail: 1.2,
    fragments: 'arc',
  },
  {
    id: 'spike-then-laser',
    tier: 1,
    items: [
      { type: 'spike', at: 0 },
      { type: 'laser', at: 1.25 },
    ],
    tail: 1.2,
    fragments: 'high',
  },
  {
    id: 'double-spike',
    tier: 1,
    items: [
      { type: 'spike', at: 0 },
      { type: 'spike', at: 1.05 },
    ],
    tail: 1.2,
    fragments: 'double-arc',
  },
  {
    id: 'small-pit',
    tier: 1,
    items: [{ type: 'pit', at: 0, width: 150 }],
    tail: 1.3,
    fragments: 'arc',
  },

  /* ---------------- tier 2 : drone pursuit ---------------- */
  {
    id: 'laser-then-crate',
    tier: 2,
    items: [
      { type: 'laser', at: 0 },
      { type: 'crate', at: 1.18 },
    ],
    tail: 1.2,
    fragments: 'line',
  },
  {
    id: 'pit-then-spike',
    tier: 2,
    items: [
      { type: 'pit', at: 0, width: 165 },
      { type: 'spike', at: 1.15 },
    ],
    tail: 1.2,
    fragments: 'high',
  },
  {
    id: 'drone-strike',
    tier: 2,
    items: [{ type: 'drone', at: 0 }],
    tail: 1.5,
    fragments: 'line',
  },
  {
    id: 'spike-crate-spike',
    tier: 2,
    items: [
      { type: 'spike', at: 0 },
      { type: 'crate', at: 1.1 },
      { type: 'spike', at: 2.2 },
    ],
    tail: 1.2,
    fragments: 'double-arc',
  },

  /* ---------------- tier 3 : neon overload ---------------- */
  {
    id: 'twin-lasers',
    tier: 3,
    items: [
      { type: 'laser', at: 0 },
      { type: 'laser', at: 1.05 },
    ],
    tail: 1.2,
    fragments: 'line',
  },
  {
    id: 'drone-over-pit',
    tier: 3,
    items: [
      { type: 'drone', at: 0 },
      { type: 'pit', at: 1.55, width: 170 },
    ],
    tail: 1.3,
    fragments: 'arc',
  },
  {
    id: 'crate-laser-spike',
    tier: 3,
    items: [
      { type: 'crate', at: 0 },
      { type: 'laser', at: 1.2 },
      { type: 'spike', at: 2.3 },
    ],
    tail: 1.25,
    fragments: 'high',
  },

  /* ---------------- tier 4 : blackout ---------------- */
  {
    id: 'gauntlet',
    tier: 4,
    items: [
      { type: 'spike', at: 0 },
      { type: 'laser', at: 1.2 },
      { type: 'spike', at: 2.4 },
    ],
    tail: 1.2,
    fragments: 'double-arc',
  },
  {
    id: 'drone-then-laser',
    tier: 4,
    items: [
      { type: 'drone', at: 0 },
      { type: 'laser', at: 1.45 },
    ],
    tail: 1.3,
    fragments: 'line',
  },
  {
    id: 'pit-laser-pit',
    tier: 4,
    items: [
      { type: 'pit', at: 0, width: 165 },
      { type: 'laser', at: 1.2 },
      { type: 'pit', at: 2.45, width: 165 },
    ],
    tail: 1.3,
    fragments: 'high',
  },

  /* ---------------- tier 5 : maximum threat ---------------- */
  {
    id: 'final-run',
    tier: 5,
    items: [
      { type: 'crate', at: 0 },
      { type: 'spike', at: 1.1 },
      { type: 'laser', at: 2.3 },
      { type: 'spike', at: 3.5 },
    ],
    tail: 1.2,
    fragments: 'double-arc',
  },
  {
    id: 'twin-drones',
    tier: 5,
    items: [
      { type: 'drone', at: 0 },
      { type: 'drone', at: 1.25 },
    ],
    tail: 1.4,
    fragments: 'line',
  },
  {
    id: 'pit-gauntlet',
    tier: 5,
    items: [
      { type: 'pit', at: 0, width: 170 },
      { type: 'spike', at: 1.2 },
      { type: 'laser', at: 2.45 },
    ],
    tail: 1.25,
    fragments: 'arc',
  },
];

export const PATTERNS_BY_TIER: Pattern[][] = (() => {
  const out: Pattern[][] = [];
  for (const p of PATTERNS) {
    (out[p.tier] ??= []).push(p);
  }
  return out;
})();
