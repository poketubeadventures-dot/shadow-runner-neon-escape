/**
 * Pattern fairness verifier.
 *
 * The design guide requires (a) every pattern to have at least one valid
 * solution at the current speed and (b) difficulty to never produce an
 * impossible spike.
 *
 * Instead of guessing with a bot, this computes the exact window of valid jump
 * or slide timings from the real physics constants and checks that a sequence
 * of actions fits inside those windows. If it passes here, a player with
 * perfect timing can always clear the pattern.
 *
 * Run with:  node tools/verify-patterns.ts
 */

import { PHYSICS, PLAYER_BODY, PX_PER_METER, STAGES, SPEED, SCORE } from '../src/game/config.ts';
import { PATTERNS, type Pattern } from '../src/game/patterns.ts';

const DT_SLIDE = PHYSICS.slideTime;
const G = PHYSICS.gravity;
const V0 = Math.abs(PHYSICS.jumpVelocity);
const AIR = (2 * V0) / G;
const PEAK = (V0 * V0) / (2 * G);

const BODY_STAND = PLAYER_BODY.standW;
const BODY_SLIDE = PLAYER_BODY.slideW;

/** Seconds after take-off during which the feet are at least `h` above ground. */
function clearance(h: number): [number, number] | null {
  if (h > PEAK) return null;
  // v0 t - g t^2 / 2 = h  ->  (g/2) t^2 - v0 t + h = 0
  const disc = V0 * V0 - 2 * G * h;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  return [(V0 - root) / G, (V0 + root) / G];
}

interface Item {
  type: 'spike' | 'crate' | 'laser' | 'pit' | 'bolt';
  at: number;
  width?: number;
}

/** Time the hazard overlaps the runner, measured from first contact. */
function overlap(o: Item, speed: number): number {
  const w =
    o.type === 'spike'
      ? 78
      : o.type === 'crate'
        ? 92
        : o.type === 'laser'
          ? 112
          : o.type === 'pit'
            ? (o.width ?? 180)
            : 26;
  const body = o.type === 'laser' ? BODY_SLIDE : BODY_STAND;
  return (w + body) / speed;
}

interface Window {
  /** earliest action start, as (time before contact) */
  min: number;
  /** latest action start */
  max: number;
  action: 'jump' | 'slide';
}

/** Allowed action lead times for one hazard. */
function windowFor(o: Item, speed: number): Window | 'INFEASIBLE' {
  const d = overlap(o, speed);

  if (o.type === 'laser') {
    // must be sliding for the whole overlap: [0, DT_SLIDE] must contain it
    if (d > DT_SLIDE) return 'INFEASIBLE';
    return { action: 'slide', min: 0, max: DT_SLIDE - d };
  }

  const h = o.type === 'spike' ? 44 : o.type === 'crate' ? 92 : o.type === 'bolt' ? 26 : 0;

  if (o.type === 'pit') {
    // airborne for the whole crossing
    if (d > AIR) return 'INFEASIBLE';
    return { action: 'jump', min: 0, max: AIR - d };
  }

  const c = clearance(h);
  if (!c) return 'INFEASIBLE';
  const [t1, t2] = c;
  // need [A, A + d] inside [t1, t2]
  if (t2 - t1 < d) return 'INFEASIBLE';
  return { action: 'jump', min: t1, max: t2 - d };
}

interface Verdict {
  pattern: string;
  speed: number;
  ok: boolean;
  slack: number;
  reason?: string;
}

function verify(p: Pattern, speed: number, leadGap = 0): Verdict {
  const items: Item[] = [];
  for (const it of p.items) {
    if (it.type === 'drone') {
      // the drone launches a bolt that lands at the pattern's nominal time
      items.push({ type: 'bolt', at: it.at + leadGap });
    } else {
      items.push({ type: it.type, at: it.at + leadGap, width: it.width });
    }
  }
  items.sort((a, b) => a.at - b.at);

  let available = -Infinity; // earliest absolute time the runner may act
  let minSlack = Infinity;

  for (const item of items) {
    const win = windowFor(item, speed);
    if (win === 'INFEASIBLE') {
      return { pattern: p.id, speed, ok: false, slack: -1, reason: `${item.type} unreactable` };
    }

    const earliest = item.at - win.max; // act this late at the latest
    const latest = item.at - win.min; // act at least this early

    if (earliest < available) {
      return {
        pattern: p.id,
        speed,
        ok: false,
        slack: earliest - available,
        reason: `${item.type} at ${item.at.toFixed(2)}s needs action by ${earliest.toFixed(
          3,
        )}s but runner is busy until ${available.toFixed(3)}s`,
      };
    }

    const actAt = Math.max(available, earliest);
    const slack = latest - actAt;
    minSlack = Math.min(minSlack, slack);

    available = actAt + (win.action === 'jump' ? AIR - PHYSICS.jumpBuffer : DT_SLIDE);
  }

  return { pattern: p.id, speed, ok: true, slack: minSlack };
}

const speeds = [...new Set([SPEED.start, ...STAGES.map((s) => s.speed), SPEED.max])];

console.log('=== Shadow Runner — pattern fairness ===');
console.log(`patterns ${PATTERNS.length} · speeds ${speeds.join(', ')} px/s`);
console.log(
  `physics: airtime ${AIR.toFixed(3)}s · peak ${PEAK.toFixed(0)}px · slide ${DT_SLIDE}s\n`,
);

let failures = 0;
let tightest = Infinity;

for (const p of PATTERNS) {
  const results = speeds.map((s) => verify(p, s));
  const bad = results.filter((r) => !r.ok);
  const slack = Math.min(...results.filter((r) => r.ok).map((r) => r.slack));
  tightest = Math.min(tightest, slack);

  if (bad.length) {
    failures += bad.length;
    console.log(`FAIL  ${p.id} (tier ${p.tier})`);
    for (const b of bad) console.log(`        @${b.speed}: ${b.reason}`);
  } else {
    const flag = slack < 0.02 ? '  <- tight' : '';
    console.log(`ok    ${p.id.padEnd(20)} tier ${p.tier}   min slack ${slack.toFixed(3)}s${flag}`);
  }
}

/* ---- cross-pattern spacing ---- */
console.log('\n=== Gap between consecutive patterns ===');
let crossFail = 0;
/** Ground the last action of A is free again, in seconds after its first item. */
function freeAtEndOf(p: Pattern, speed: number): number {
  const items: Item[] = p.items
    .filter((i) => i.type !== 'drone')
    .map((i) => ({ type: i.type as Item['type'], at: i.at, width: i.width }))
    .sort((a, b) => a.at - b.at);
  let available = -Infinity;
  let lastAt = 0;
  for (const item of items) {
    const win = windowFor(item, speed);
    if (win === 'INFEASIBLE') return Infinity;
    const earliest = item.at - win.max;
    const actAt = Math.max(available, earliest);
    available = actAt + (win.action === 'jump' ? AIR - PHYSICS.jumpBuffer : DT_SLIDE);
    lastAt = item.at;
  }
  return lastAt + (available - lastAt);
}

for (const a of PATTERNS) {
  const lastAt = a.items.reduce((m, i) => Math.max(m, i.at), 0);
  const stage = STAGES.find((s) => s.maxTier >= a.tier) ?? STAGES[STAGES.length - 1];
  const gap = a.tail + stage.recovery; // minimum guaranteed, ignoring random bonus

  // Worst case across every pattern that can follow: does the runner get its
  // body back before it has to commit to B's first hazard?
  let worst = Infinity;
  let worstSpeed = 0;
  let worstNext = '';

  for (const b of PATTERNS) {
    const firstItems = b.items.filter((i) => i.type !== 'drone');
    if (!firstItems.length) continue;
    const first = Math.min(...firstItems.map((i) => i.at));

    for (const speed of speeds) {
      const freeAt = freeAtEndOf(a, speed);
      const firstContact = lastAt + gap + first;
      const win = windowFor(
        { type: firstItems.find((i) => i.at === first)!.type as Item['type'], at: firstContact },
        speed,
      );
      if (win === 'INFEASIBLE') continue; // already reported by the per-pattern pass
      // latest allowed commit for B's first hazard
      const latestCommit = firstContact - win.min;
      const slack = latestCommit - freeAt;
      if (slack < worst) {
        worst = slack;
        worstSpeed = speed;
        worstNext = b.id;
      }
    }
  }

  if (!Number.isFinite(worst)) {
    console.log(`ok    ${a.id.padEnd(20)} gap ${gap.toFixed(2)}s   (drones only)`);
    continue;
  }

  if (worst < 0) {
    crossFail++;
    console.log(
      `FAIL  ${a.id.padEnd(20)} -> ${worstNext} @${worstSpeed}: ${worst.toFixed(3)}s`,
    );
  } else if (worst < 0.06) {
    crossFail++;
    console.log(
      `TIGHT ${a.id.padEnd(20)} -> ${worstNext} @${worstSpeed}: ${worst.toFixed(3)}s`,
    );
  } else {
    console.log(`ok    ${a.id.padEnd(20)} gap ${gap.toFixed(2)}s   worst ${worst.toFixed(3)}s`);
  }
}

/* ---- economy sanity ---- */
console.log('\n=== Run economy ===');
const perSecondAt = (px: number) => (px / PX_PER_METER) * SCORE.perMeter;
let metres = 0;
let t = 0;
let speed = SPEED.start;
for (const s of STAGES) {
  const dur = Math.max(0, Math.min(240, s.start) - t);
  if (dur > 0) metres += (speed * dur) / PX_PER_METER;
  speed = s.speed;
  t = s.start;
}
console.log(`~${Math.round(metres)}m in the first 4 minutes (${Math.round(perSecondAt(480) * 60)} score/min at mid speed)`);
console.log(`first upgrade (250 fragments) ≈ ${Math.round(250 / 12)} good runs at ~12 fragments each`);

console.log('');
if (failures || crossFail) {
  console.log(`RESULT: FAIL (${failures} pattern/speed combos, ${crossFail} tight gaps)`);
  process.exit(1);
} else {
  console.log(`RESULT: PASS — every pattern is solvable at every tested speed. Tightest slack ${tightest.toFixed(3)}s.`);
}
