/**
 * Tiny typed event bus. Phaser scenes and the DOM UI talk through this instead
 * of holding references to each other, which keeps menu/game separation clean.
 */

export interface GameEvents {
  'boot:progress': number;
  'boot:done': void;
  'run:start': void;
  'run:hud': { score: number; distance: number; fragments: number; threat: number; stage: string };
  'run:powerup': { kind: string; remaining: number; total: number } | null;
  'run:toast': string;
  'run:pause': void;
  'run:resume': void;
  'run:over': {
    score: number;
    distance: number;
    fragments: number;
    best: number;
    isBest: boolean;
    milestone: string;
  };
  'run:quit': void;
  'save:changed': void;
}

type Handler<K extends keyof GameEvents> = (payload: GameEvents[K]) => void;

class Bus {
  private map = new Map<string, Set<Handler<never>>>();

  on<K extends keyof GameEvents>(key: K, fn: Handler<K>): () => void {
    let set = this.map.get(key as string);
    if (!set) {
      set = new Set();
      this.map.set(key as string, set);
    }
    set.add(fn as Handler<never>);
    return () => this.off(key, fn);
  }

  off<K extends keyof GameEvents>(key: K, fn: Handler<K>): void {
    this.map.get(key as string)?.delete(fn as Handler<never>);
  }

  emit<K extends keyof GameEvents>(key: K, payload: GameEvents[K]): void {
    const set = this.map.get(key as string);
    if (!set) return;
    for (const fn of set) {
      try {
        (fn as Handler<K>)(payload);
      } catch (err) {
        console.error(`[bus] handler for "${String(key)}" failed`, err);
      }
    }
  }
}

export const bus = new Bus();
