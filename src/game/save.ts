/**
 * Save system (design guide Section 17).
 *
 * - Versioned JSON.
 * - Every localStorage call is wrapped in try/catch: private browsing and
 *   Portal iframes can throw, and the game must keep working. (Poki requires
 *   exactly this.)
 * - If storage is unavailable we fall back to an in-memory object so the
 *   session still behaves normally.
 */

import { bus } from './events';
import { UPGRADES } from './config';

export const SAVE_KEY = 'shadowrun.save.v1';
const SAVE_VERSION = 1;

export interface Settings {
  music: boolean;
  sfx: boolean;
  screenShake: boolean;
  effects: boolean;
}

export interface SaveData {
  version: number;
  bestScore: number;
  bestDistance: number;
  totalFragments: number;
  totalRuns: number;
  totalTime: number;
  upgrades: Record<'shield' | 'magnet' | 'boost' | 'fragment', number>;
  achievements: string[];
  settings: Settings;
}

const DEFAULTS: SaveData = {
  version: SAVE_VERSION,
  bestScore: 0,
  bestDistance: 0,
  totalFragments: 0,
  totalRuns: 0,
  totalTime: 0,
  upgrades: { shield: 0, magnet: 0, boost: 0, fragment: 0 },
  achievements: [],
  settings: { music: true, sfx: true, screenShake: true, effects: true },
};

let memory: SaveData | null = null;
let storageOk = true;

function clampInt(v: unknown, min: number, max: number): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.max(min, Math.min(max, Math.floor(v)));
}

/** Validate anything that came off disk. Saved data can be old or corrupted. */
function sanitize(raw: unknown): SaveData {
  const out: SaveData = structuredClone(DEFAULTS);
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, any>;

  out.bestScore = clampInt(r.bestScore, 0, 1e12) ?? 0;
  out.bestDistance = clampInt(r.bestDistance, 0, 1e12) ?? 0;
  out.totalFragments = clampInt(r.totalFragments, 0, 1e12) ?? 0;
  out.totalRuns = clampInt(r.totalRuns, 0, 1e9) ?? 0;
  out.totalTime = clampInt(r.totalTime, 0, 1e12) ?? 0;

  if (r.upgrades && typeof r.upgrades === 'object') {
    for (const def of UPGRADES) {
      const lvl = clampInt((r.upgrades as any)[def.key], 0, def.maxLevel);
      out.upgrades[def.key] = lvl ?? 0;
    }
  }

  if (Array.isArray(r.achievements)) {
    out.achievements = r.achievements.filter((a: unknown) => typeof a === 'string').slice(0, 64);
  }

  if (r.settings && typeof r.settings === 'object') {
    for (const key of Object.keys(DEFAULTS.settings) as (keyof Settings)[]) {
      if (typeof (r.settings as any)[key] === 'boolean') {
        out.settings[key] = (r.settings as any)[key];
      }
    }
  }

  out.version = SAVE_VERSION;
  return out;
}

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(SAVE_KEY);
  } catch {
    storageOk = false;
    return null;
  }
}

export const Save = {
  data: structuredClone(DEFAULTS) as SaveData,

  load(): SaveData {
    const raw = readRaw();
    if (!storageOk) {
      this.data = memory ? structuredClone(memory) : structuredClone(DEFAULTS);
      return this.data;
    }
    if (!raw) {
      this.data = structuredClone(DEFAULTS);
      return this.data;
    }
    try {
      this.data = sanitize(JSON.parse(raw));
    } catch {
      this.data = structuredClone(DEFAULTS);
    }
    return this.data;
  },

  write(): void {
    memory = structuredClone(this.data);
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      storageOk = false;
    }
    bus.emit('save:changed', undefined);
  },

  get isPersistent(): boolean {
    return storageOk;
  },

  /* ---------- typed accessors ---------- */

  get settings(): Settings {
    return this.data.settings;
  },

  get fragments(): number {
    return this.data.totalFragments;
  },

  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.data.settings[key] = value;
    this.write();
  },

  /** Returns true when the purchase went through. */
  buy(key: keyof SaveData['upgrades']): boolean {
    const def = UPGRADES.find((u) => u.key === key);
    if (!def) return false;
    const level = this.data.upgrades[key];
    if (level >= def.maxLevel) return false;
    const cost = def.costs[level];
    if (this.data.totalFragments < cost) return false;
    this.data.totalFragments -= cost;
    this.data.upgrades[key] = level + 1;
    this.write();
    return true;
  },

  /** Upgrade level 0..5 -> a 0..1 multiplier for gameplay use. */
  multiplier(key: keyof SaveData['upgrades']): number {
    return this.data.upgrades[key] / 5;
  },

  addFragments(amount: number): void {
    this.data.totalFragments = Math.max(0, this.data.totalFragments + Math.floor(amount));
  },

  recordRun(score: number, distance: number, fragments: number, seconds: number): boolean {
    let isBest = false;
    if (score > this.data.bestScore) {
      this.data.bestScore = Math.floor(score);
      isBest = true;
    }
    if (distance > this.data.bestDistance) this.data.bestDistance = Math.floor(distance);
    this.addFragments(fragments);
    this.data.totalRuns += 1;
    this.data.totalTime += Math.floor(seconds);
    this.write();
    return isBest;
  },

  unlock(id: string): boolean {
    if (this.data.achievements.includes(id)) return false;
    this.data.achievements.push(id);
    this.write();
    return true;
  },

  reset(): void {
    this.data = structuredClone(DEFAULTS);
    this.write();
  },
};
