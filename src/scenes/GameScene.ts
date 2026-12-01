/**
 * GameScene — the run itself.
 *
 * Responsibilities: world scrolling, spawning patterns, collision, scoring,
 * power-ups, difficulty and district presentation. Menus/HUD live in the DOM
 * and communicate through the event bus.
 */

import Phaser from 'phaser';
import { bus } from '../game/events';
import { audio } from '../game/audio';
import { Portal } from '../game/portal';
import { Save } from '../game/save';
import { Player } from '../game/Player';
import type { ArtKeys } from '../game/art';
import {
  GROUND_Y,
  DESIGN,
  PX_PER_METER,
  STAGES,
  DISTRICTS,
  SCORE,
  NEAR_MISS_GAP,
} from '../game/config';
import { PATTERNS, PATTERNS_BY_TIER, type Pattern } from '../game/patterns';

export type RunPhase = 'idle' | 'countdown' | 'running' | 'paused' | 'dying' | 'over';

interface HazardSpec {
  w: number;
  /** height of the collision box */
  h: number;
  /** distance from the ground to the bottom of the collision box */
  lift: number;
  /**
   * Where the bottom of the sprite sits. Defaults to `lift`; the laser needs a
   * sprite that reaches the ground while its hitbox floats above it.
   */
  spriteLift?: number;
  kind: HazardKind;
}

type HazardKind = 'spike' | 'crate' | 'laser' | 'bolt';

const HAZARD: Record<HazardKind, HazardSpec> = {
  spike: { w: 78, h: 44, lift: 0, kind: 'spike' },
  crate: { w: 92, h: 92, lift: 0, kind: 'crate' },
  // Beam sits between 56 and 100 px above the ground: lethal standing,
  // safe while sliding (slide body is 52 px tall). The hitbox is a little
  // narrower than the visual beam so a slide never feels like a coin flip.
  laser: { w: 112, h: 44, lift: 56, spriteLift: 0, kind: 'laser' },
  bolt: { w: 26, h: 26, lift: 0, kind: 'bolt' },
};

interface Hazard {
  kind: HazardKind;
  img: Phaser.GameObjects.Image;
  x: number;
  /** bottom of the collision box, in world space */
  bottomY: number;
  w: number;
  h: number;
  lift: number;
  rect: Phaser.Geom.Rectangle;
  passed: boolean;
  minGap: number;
  group: SpawnGroup | null;
  /** for bolts: vertical velocity, state */
  vy: number;
  landed: boolean;
  life: number;
}

interface SpawnGroup {
  id: number;
  remaining: number;
  damaged: boolean;
  rewarded: boolean;
}

interface Pickup {
  kind: 'fragment' | 'shield' | 'magnet' | 'boost';
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  r: number;
  vy: number;
  baseY: number;
  taken: boolean;
  phase: number;
}

interface Drone {
  img: Phaser.GameObjects.Image;
  beam: Phaser.GameObjects.Rectangle;
  x: number;
  y: number;
  fireTimer: number;
  fired: boolean;
  alive: boolean;
}

export class GameScene extends Phaser.Scene {
  private art!: ArtKeys;
  private usingCustomArt = false;

  private player!: Player;
  private sky!: Phaser.GameObjects.Image;
  private far!: Phaser.GameObjects.TileSprite;
  private mid!: Phaser.GameObjects.TileSprite;
  private near!: Phaser.GameObjects.TileSprite;
  private ground!: Phaser.GameObjects.TileSprite;
  private street!: Phaser.GameObjects.Rectangle;
  private vignette!: Phaser.GameObjects.Rectangle;

  private hazards: Hazard[] = [];
  private pickups: Pickup[] = [];
  private drones: Drone[] = [];
  private pits: { x: number; w: number; gfx: Phaser.GameObjects.Rectangle[] }[] = [];

  phase: RunPhase = 'idle';

  /* run stats */
  private elapsed = 0;
  private distancePx = 0;
  private score = 0;
  private runFragments = 0;
  private nearMisses = 0;
  private lastMilestone = 0;

  /* difficulty */
  private speed = 320;

  /* power-ups */
  private shieldUntil = 0;
  private shieldDuration = 0;
  private magnetUntil = 0;
  private boostUntil = 0;
  private pickupTimer = 18;

  /* spawning */
  private spawnTimer = 1.4;
  private spawnCount = 0;
  private groupId = 1;
  private lastPatternId = '';
  private recentPatterns: string[] = [];
  private taught = new Set<string>();
  private patternIndex = 0;

  /* presentation */
  private zone = 0;
  private colors = { far: 0x2a3f7a, mid: 0x1b2a56, near: 0x101a38, sky: 0x8fa8ff };
  private hudTimer = 0;
  private shakeEnabled = true;
  private effectsEnabled = true;

  private overPit = false;

  constructor() {
    super('GameScene');
  }

  init(): void {
    this.phase = 'idle';
    this.hazards = [];
    this.pickups = [];
    this.drones = [];
    this.pits = [];
    this.elapsed = 0;
    this.distancePx = 0;
    this.score = 0;
    this.runFragments = 0;
    this.nearMisses = 0;
    this.lastMilestone = 0;
    this.speed = 320;
    this.shieldUntil = 0;
    this.magnetUntil = 0;
    this.boostUntil = 0;
    this.pickupTimer = 18;
    this.spawnTimer = 1.6;
    this.spawnCount = 0;
    this.taught.clear();
    this.recentPatterns = [];
    this.zone = 0;
    this.overPit = false;
    this.groupId = 1;
    this.lastPatternId = '';
    this.busy = false;
    this.hudTimer = 0;
  }

  private unsubs: Array<() => void> = [];

  create(): void {
    const data = (this.scene.settings.data ?? {}) as { art?: ArtKeys; custom?: boolean };
    this.art =
      data.art ??
      (this.registry.get('art') as ArtKeys | undefined) ?? {
        run: ['shadow-run-0'],
        jump: 'shadow-jump',
        slide: 'shadow-slide',
        hit: 'shadow-hit',
      };
    this.usingCustomArt = data.custom ?? !!this.registry.get('customArt');

    const s = Save.settings;
    this.shakeEnabled = s.screenShake;
    this.effectsEnabled = s.effects;

    this.buildBackground();
    this.player = new Player(this, this.art, this.usingCustomArt);

    this.vignette = this.add
      .rectangle(0, 0, DESIGN.W, DESIGN.H, 0x000000, 0)
      .setOrigin(0)
      .setDepth(50);

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.setupKeyboard();

    this.zone = 0;
    this.applyZone(0, true);

    // Subscriptions must be torn down with the scene, otherwise every retry
    // would stack another handler on the bus.
    this.unsubs = [
      bus.on('run:pause', () => this.pause()),
      bus.on('run:resume', () => this.resume()),
    ];

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerdown', this.onPointerDown, this);
      this.input.off('pointermove', this.onPointerMove, this);
      this.input.off('pointerup', this.onPointerUp, this);
      this.unsubs.forEach((fn) => fn());
      this.unsubs = [];
    });

    // begin the countdown
    this.phase = 'countdown';
    audio.unduck();
    Portal.gameplayStart();
    this.cameras.main.fadeIn(200, 0, 0, 0);
    this.time.delayedCall(160, () => {
      if (this.phase !== 'countdown') return;
      this.phase = 'running';
      bus.emit('run:start', undefined);
    });
  }

  /** Called by the DOM touch buttons. */
  dispatchInput(action: 'jump' | 'slide'): void {
    if (this.phase !== 'running') return;
    if (action === 'jump') this.player.requestJump();
    else this.player.requestSlide(true);
  }


  /* ------------------------------------------------------------------ */
  /* setup                                                              */
  /* ------------------------------------------------------------------ */

  private buildBackground(): void {
    this.sky = this.add
      .image(0, 0, 'sky')
      .setOrigin(0)
      .setDisplaySize(DESIGN.W, DESIGN.H)
      .setDepth(0);

    this.far = this.add
      .tileSprite(0, GROUND_Y - 400, DESIGN.W, 420, 'skyline-far')
      .setOrigin(0, 0)
      .setDepth(1);
    this.mid = this.add
      .tileSprite(0, GROUND_Y - 356, DESIGN.W, 400, 'skyline-mid')
      .setOrigin(0, 0)
      .setDepth(2);
    this.near = this.add
      .tileSprite(0, GROUND_Y - 250, DESIGN.W, 300, 'skyline-near')
      .setOrigin(0, 0)
      .setDepth(3);

    this.street = this.add
      .rectangle(0, GROUND_Y + 60, DESIGN.W, 80, 0x05070f, 0.85)
      .setOrigin(0, 0)
      .setDepth(3);

    this.ground = this.add
      .tileSprite(0, GROUND_Y, DESIGN.W, 140, 'ground')
      .setOrigin(0, 0)
      .setDepth(4);
  }

  private setupKeyboard(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    kb.on('keydown-SPACE', (e: KeyboardEvent) => {
      e.preventDefault();
      if (this.phase === 'running') this.player.requestJump();
    });
    kb.on('keydown-UP', (e: KeyboardEvent) => {
      e.preventDefault();
      if (this.phase === 'running') this.player.requestJump();
    });
    kb.on('keydown-W', () => {
      if (this.phase === 'running') this.player.requestJump();
    });
    kb.on('keydown-DOWN', (e: KeyboardEvent) => {
      e.preventDefault();
      if (this.phase === 'running') this.player.requestSlide(true);
    });
    kb.on('keydown-S', () => {
      if (this.phase === 'running') this.player.requestSlide(true);
    });
    kb.on('keyup-DOWN', () => {
      /* held slide is duration based */
    });
    kb.on('keydown-P', () => this.togglePause());
    kb.on('keydown-ESC', () => this.togglePause());
  }

  private gesture = { x: 0, y: 0, t: 0, handled: false };

  /**
   * Gesture contract: a simple tap jumps, a downward drag slides.
   * The jump fires on release so a swipe is never misread as a jump — the
   * on-screen JUMP button exists for players who want zero-latency input.
   */
  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (this.phase !== 'running') return;
    this.gesture = { x: p.x, y: p.y, t: this.time.now, handled: false };
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (this.phase !== 'running' || this.gesture.handled) return;
    if (p.y - this.gesture.y > 34) {
      this.gesture.handled = true;
      this.player.requestSlide(true);
    }
  }

  private onPointerUp(p: Phaser.Input.Pointer): void {
    if (this.phase !== 'running' || this.gesture.handled) return;
    const dy = p.y - this.gesture.y;
    const dx = Math.abs(p.x - this.gesture.x);
    const dt = this.time.now - this.gesture.t;
    if (dy > 34) {
      this.player.requestSlide(true);
      return;
    }
    // ignore long drags and upward swipes
    if (dt > 600 || dx > 90) return;
    this.player.requestJump();
  }

  /* ------------------------------------------------------------------ */
  /* lifecycle                                                          */
  /* ------------------------------------------------------------------ */

  startRun(): void {
    if (this.phase === 'countdown' || this.phase === 'running') return;
    this.scene.restart({ art: this.art, custom: this.usingCustomArt });
  }

  pause(): void {
    if (this.phase !== 'running') return;
    this.phase = 'paused';
    audio.duck();
    Portal.gameplayStop();
    this.tweens.pauseAll();
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'running';
    audio.unduck();
    Portal.gameplayStart();
    this.tweens.resumeAll();
  }

  togglePause(): void {
    if (this.phase === 'running') {
      bus.emit('run:pause', undefined);
    } else if (this.phase === 'paused') {
      bus.emit('run:resume', undefined);
    }
  }

  /* ------------------------------------------------------------------ */
  /* main loop                                                          */
  /* ------------------------------------------------------------------ */

  private busy = false;

  update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 1 / 30);

    if (this.phase === 'running') {
      this.elapsed += dt;
      this.updateDifficulty(dt);
      this.stepWorld(dt);
      this.checkCollisions();
      this.updateScore(dt);
      this.checkMilestones();
      this.emitHud(dt);
    } else if (this.phase === 'dying') {
      // slow drift while the death effect plays
      this.distancePx += this.speed * dt * 0.15;
    }

    this.updatePresentation(dt);
  }

  private updateDifficulty(dt: number): void {
    let stage = STAGES[0];
    for (const s of STAGES) if (this.elapsed >= s.start) stage = s;
    const idx = STAGES.indexOf(stage);
    const next = STAGES[idx + 1];
    let target = stage.speed;
    if (next) {
      const t = Phaser.Math.Clamp((this.elapsed - stage.start) / (next.start - stage.start), 0, 1);
      target = Phaser.Math.Linear(stage.speed, next.speed, t);
    }
    // never exceed the cap
    target = Math.min(target, Math.min(760, this.capForTier(stage.maxTier)));
    this.speed = Phaser.Math.Linear(this.speed, target, 1 - Math.exp(-dt * 0.9));
    audio.setIntensity(Phaser.Math.Clamp((this.speed - 320) / 400, 0, 1));
  }

  private capForTier(_tier: number): number {
    return 800;
  }

  private stepWorld(dt: number): void {
    const speed = this.speed;

    // parallax
    this.far.tilePositionX += speed * dt * 0.06;
    this.mid.tilePositionX += speed * dt * 0.14;
    this.near.tilePositionX += speed * dt * 0.3;
    this.ground.tilePositionX += speed * dt;

    this.distancePx += speed * dt;

    // pits
    for (const pit of this.pits) pit.x -= speed * dt;

    const overPit = this.pits.some(
      (p) => this.player.x + 14 > p.x && this.player.x - 14 < p.x + p.w,
    );
    this.overPit = overPit;

    if (this.player.state === 'run' || this.player.state === 'slide') {
      if (overPit) this.player.forceFall();
    }

    const res = this.player.update(dt, overPit);
    if (res.jumped) {
      audio.play('jump');
      this.spawnDust();
    }
    if (res.landed) {
      audio.play('land');
      this.spawnDust();
    }

    if (this.player.feetY > DESIGN.H + 140) {
      this.die('pit');
      return;
    }

    this.moveHazards(dt, speed);
    this.movePickups(dt, speed);
    this.moveDrones(dt, speed);
    this.cullAndSpawn(dt, speed);
  }

  /* ------------------------------------------------------------------ */
  /* hazards                                                            */
  /* ------------------------------------------------------------------ */

  private spawnGroup(): SpawnGroup {
    return { id: this.groupId++, remaining: 0, damaged: false, rewarded: false };
  }

  private addHazard(kind: HazardKind, x: number, group: SpawnGroup): Hazard {
    const spec = HAZARD[kind];
    const texture =
      kind === 'spike' ? 'spike' : kind === 'crate' ? 'crate' : kind === 'laser' ? 'laser' : 'bolt';

    const img = this.add
      .image(x, GROUND_Y - (spec.spriteLift ?? spec.lift), texture)
      .setOrigin(0.5, 1)
      .setDepth(7);

    if (kind === 'bolt') {
      img.setOrigin(0.5, 0.5);
      img.setScale(0.7);
    }

    const h: Hazard = {
      kind,
      img,
      x,
      bottomY: GROUND_Y - spec.lift,
      w: spec.w,
      h: spec.h,
      lift: spec.lift,
      rect: new Phaser.Geom.Rectangle(0, 0, spec.w, spec.h),
      passed: false,
      minGap: Number.POSITIVE_INFINITY,
      group,
      vy: 0,
      landed: false,
      life: 0,
    };
    group.remaining++;
    this.hazards.push(h);
    this.updateHazardRect(h);
    return h;
  }

  private updateHazardRect(h: Hazard): void {
    let top: number;
    if (h.kind === 'bolt') {
      top = h.img.y - h.h / 2;
    } else {
      top = h.bottomY - h.h;
    }
    h.rect.setTo(h.x - h.w / 2, top, h.w, h.h);
  }

  private addPit(x: number, w: number): void {
    const lip = this.add
      .rectangle(x, GROUND_Y + 2, w, 138, 0x01020a, 1)
      .setOrigin(0, 0)
      .setDepth(5);
    const rimL = this.add
      .rectangle(x - 2, GROUND_Y, 3, 30, 0x22e6ff, 1)
      .setOrigin(0, 0)
      .setDepth(6);
    const rimR = this.add
      .rectangle(x + w, GROUND_Y, 3, 30, 0x22e6ff, 1)
      .setOrigin(0, 0)
      .setDepth(6);
    this.pits.push({ x, w, gfx: [lip, rimL, rimR] });
  }

  private moveHazards(dt: number, speed: number): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];

      // Everything drifts with the world, including bolts in mid-air, so a
      // projectile always lands ahead of where it was fired rather than
      // "sticking" to the screen.
      h.x -= speed * dt;
      h.img.x = h.x;

      if (h.kind === 'bolt') {
        if (!h.landed) {
          h.vy += 2600 * dt;
          h.img.y += h.vy * dt;
          if (h.img.y >= GROUND_Y - 13) {
            h.img.y = GROUND_Y - 13;
            h.landed = true;
            h.life = 0.85;
            this.spawnBurst(h.x, GROUND_Y - 10, 0xff2d6f);
          }
        } else {
          h.life -= dt;
          h.img.setAlpha(Math.min(1, h.life * 3));
          if (h.life <= 0) {
            h.img.destroy();
            this.hazards.splice(i, 1);
            continue;
          }
        }
      }

      this.updateHazardRect(h);

      // pulse the laser so it reads as active
      if (h.kind === 'laser') {
        h.img.setAlpha(0.82 + Math.sin(this.elapsed * 22) * 0.18);
      }

      if (h.x + h.w < -80) {
        h.img.destroy();
        this.hazards.splice(i, 1);
        continue;
      }

      // passed the player?
      if (!h.passed && h.x + h.w / 2 < this.player.x - 22) {
        h.passed = true;
        this.onHazardPassed(h);
      }
    }

    for (let i = this.pits.length - 1; i >= 0; i--) {
      const p = this.pits[i];
      // visuals follow the logical pit position
      p.gfx[0].x = p.x;
      p.gfx[1].x = p.x - 2;
      p.gfx[2].x = p.x + p.w;
      if (p.x + p.w < -60) {
        p.gfx.forEach((g) => g.destroy());
        this.pits.splice(i, 1);
      }
    }
  }

  private onHazardPassed(h: Hazard): void {
    if (h.minGap > 0 && h.minGap < NEAR_MISS_GAP) {
      this.nearMisses++;
      this.score += SCORE.nearMiss;
      audio.play('nearMiss');
      bus.emit('run:toast', 'NEAR MISS +25');
    }

    if (h.group) {
      h.group.remaining--;
      if (h.group.remaining <= 0 && !h.group.rewarded && !h.group.damaged) {
        h.group.rewarded = true;
        this.score += 60;
        bus.emit('run:toast', 'CLEAN +60');
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* drones                                                             */
  /* ------------------------------------------------------------------ */

  private addDrone(x: number): void {
    const y = GROUND_Y - 250;
    const img = this.add.image(x, y, 'drone').setDepth(8);
    const beam = this.add
      .rectangle(x, y + 20, 3, 0, 0xff2d6f, 0.55)
      .setOrigin(0.5, 0)
      .setDepth(7);
    this.drones.push({ img, beam, x, y, fireTimer: 0.85, fired: false, alive: true });
  }

  private moveDrones(dt: number, speed: number): void {
    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      d.x -= speed * dt;
      d.img.x = d.x;
      d.img.y = d.y + Math.sin(this.elapsed * 3 + i) * 7;
      d.beam.x = d.x;

      if (!d.fired) {
        d.fireTimer -= dt;
        const len = Math.max(0, GROUND_Y - (d.img.y + 24));
        d.beam.height = len * Phaser.Math.Clamp(1 - d.fireTimer / 0.85, 0, 1);
        d.beam.setAlpha(0.25 + Math.sin(this.elapsed * 26) * 0.2);

        if (d.fireTimer <= 0) {
          d.fired = true;
          d.beam.destroy();
          const bolt = this.addHazard('bolt', d.x, this.spawnGroup());
          bolt.img.y = d.img.y + 26;
          bolt.vy = 120;
          audio.play('slide');
        }
      }

      if (d.x < -140) {
        if (d.beam.active) d.beam.destroy();
        d.img.destroy();
        this.drones.splice(i, 1);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* spawning                                                           */
  /* ------------------------------------------------------------------ */

  private cullAndSpawn(dt: number, speed: number): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnPattern(speed);
    }

    this.pickupTimer -= dt;
    if (this.pickupTimer <= 0) {
      this.spawnPickup(speed);
      const bonus = Save.multiplier('shield');
      this.pickupTimer = 34 - bonus * 12 + Math.random() * 10;
    }
  }

  private currentStage() {
    let stage = STAGES[0];
    for (const s of STAGES) if (this.elapsed >= s.start) stage = s;
    return stage;
  }

  private pickPattern(): Pattern {
    const stage = this.currentStage();
    const maxTier = Math.min(stage.maxTier, PATTERNS_BY_TIER.length - 1);
    const pool: Pattern[] = [];
    for (let t = 0; t <= maxTier; t++) {
      const list = PATTERNS_BY_TIER[t];
      if (!list) continue;
      // bias toward the newest tier available
      const weight = t === maxTier ? 3 : t === maxTier - 1 ? 2 : 1;
      for (let w = 0; w < weight; w++) pool.push(...list);
    }
    if (pool.length === 0) return PATTERNS[0];

    for (let attempt = 0; attempt < 12; attempt++) {
      const p = pool[Math.floor(Math.random() * pool.length)];
      if (p.id === this.lastPatternId) continue;
      if (this.recentPatterns.slice(-2).includes(p.id)) continue;
      return p;
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private spawnPattern(speed: number): void {
    const pattern = this.pickPattern();
    const stage = this.currentStage();
    const startX = DESIGN.W + 140;
    const group = this.spawnGroup();

    this.lastPatternId = pattern.id;
    this.recentPatterns.push(pattern.id);
    if (this.recentPatterns.length > 4) this.recentPatterns.shift();

    if (pattern.teach && !this.taught.has(pattern.teach)) {
      this.taught.add(pattern.teach);
      bus.emit('run:toast', pattern.teach === 'jump' ? 'SPACE / TAP — JUMP' : 'DOWN — SLIDE');
    }

    for (const item of pattern.items) {
      const x = startX + item.at * speed;
      if (item.type === 'pit') {
        this.addPit(x, item.width ?? 180);
      } else if (item.type === 'drone') {
        this.addDrone(x);
      } else {
        this.addHazard(item.type, x, group);
      }
    }

    this.spawnFragments(pattern, startX, speed);

    const lastAt = pattern.items.reduce((m, i) => Math.max(m, i.at), 0);
    const gap = pattern.tail + stage.recovery + Math.random() * 0.45;
    this.spawnTimer = Math.max(0.7, lastAt + gap);
    this.spawnCount++;
  }

  private spawnFragments(pattern: Pattern, startX: number, speed: number): void {
    const style = pattern.fragments;
    if (style === 'none') return;

    const add = (x: number, y: number) => {
      const img = this.add.image(x, y, 'fragment').setDepth(6).setScale(0.62);
      this.pickups.push({
        kind: 'fragment',
        img,
        x,
        y,
        baseY: y,
        r: 30,
        vy: 0,
        taken: false,
        phase: Math.random() * Math.PI * 2,
      });
    };

    const firstAt = pattern.items[0]?.at ?? 0;
    const baseX = startX + firstAt * speed;
    const baseY = GROUND_Y - 120;

    switch (style) {
      case 'line':
        for (let i = 0; i < 5; i++) add(baseX + i * 62 + 60, GROUND_Y - 62);
        break;
      case 'high':
        for (let i = 0; i < 5; i++) add(baseX + i * 62 + 60, GROUND_Y - 190);
        break;
      case 'arc':
      case 'double-arc': {
        const span = 300;
        for (let i = 0; i < 7; i++) {
          const t = i / 6;
          const y = baseY - Math.sin(t * Math.PI) * 74;
          add(baseX - 40 + t * span, y);
        }
        if (style === 'double-arc') {
          const bx = baseX + 1.15 * speed;
          for (let i = 0; i < 7; i++) {
            const t = i / 6;
            const y = baseY - Math.sin(t * Math.PI) * 74;
            add(bx - 40 + t * span, y);
          }
        }
        break;
      }
    }
  }

  private spawnPickup(speed: number): void {
    const roll = Math.random();
    const kind: Pickup['kind'] = roll < 0.62 ? 'shield' : roll < 0.85 ? 'magnet' : 'boost';
    const x = DESIGN.W + 120;
    const y = GROUND_Y - 150;
    const tex = kind === 'shield' ? 'shieldPickup' : kind === 'magnet' ? 'shieldPickup' : 'shieldPickup';
    const img = this.add.image(x, y, tex).setDepth(6).setScale(0.8);
    if (kind === 'magnet') img.setTint(0x22e6ff);
    if (kind === 'boost') img.setTint(0xffc93c);

    this.pickups.push({
      kind,
      img,
      x,
      y,
      baseY: y,
      r: 34,
      vy: 0,
      taken: false,
      phase: 0,
    });
    void speed;
  }

  /* ------------------------------------------------------------------ */
  /* pickups                                                            */
  /* ------------------------------------------------------------------ */

  private movePickups(dt: number, speed: number): void {
    const magnetRadius = 90 + Save.multiplier('magnet') * 210;
    const magnetOn = this.elapsed < this.magnetUntil;

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.phase += dt * 3;
      p.x -= speed * dt;

      if (p.kind === 'fragment' && magnetOn) {
        const dx = this.player.x - p.x;
        const dy = this.player.feetY - 60 - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist < magnetRadius) {
          const pull = (1 - dist / magnetRadius) * 900 * dt;
          p.x += (dx / dist) * pull;
          p.y += (dy / dist) * pull;
        }
      }

      p.img.x = p.x;
      if (p.kind === 'fragment') {
        p.img.y = p.y + Math.sin(p.phase) * 5;
        p.img.setRotation(p.phase * 0.4);
      } else {
        p.img.y = p.baseY + Math.sin(p.phase * 0.6) * 8;
        p.img.setRotation(Math.sin(p.phase * 0.3) * 0.15);
      }

      if (p.x < -80) {
        p.img.destroy();
        this.pickups.splice(i, 1);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* collision                                                          */
  /* ------------------------------------------------------------------ */

  private checkCollisions(): void {
    if (this.busy) return;
    const body = this.player.bodyRect(this._body);

    for (const h of this.hazards) {
      if (h.passed || h.kind === 'bolt' && !h.landed) continue;

      const rect = h.rect;
      const overlapX = body.right > rect.x && body.left < rect.right;
      if (!overlapX) continue;

      if (Phaser.Geom.Intersects.RectangleToRectangle(body, rect)) {
        this.handleHit(h);
        return;
      }

      // track clearance for the near-miss bonus
      if (h.kind !== 'laser') {
        let gap: number;
        if (body.bottom <= rect.y) gap = rect.y - body.bottom;
        else if (body.top >= rect.bottom) gap = body.top - rect.bottom;
        else gap = 0;
        if (gap < h.minGap) h.minGap = gap;
      }
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.taken) continue;
      const dx = Math.abs(p.x - this.player.x);
      const dy = Math.abs(p.img.y - (this.player.feetY - 56));
      if (dx < p.r + 26 && dy < p.r + 56) {
        this.collect(p);
      }
    }
  }

  private _body = new Phaser.Geom.Rectangle();

  private handleHit(h: Hazard): void {
    if (this.elapsed < this.shieldUntil) {
      // shield absorbs exactly one hit
      this.shieldUntil = 0;
      this.player.flash(260);
      audio.play('shieldBreak');
      this.spawnBurst(h.x, h.bottomY - 30, 0xa855f7);
      bus.emit('run:powerup', null);
      bus.emit('run:toast', 'SHIELD BROKEN');
      if (h.group) h.group.damaged = true;
      h.img.destroy();
      const idx = this.hazards.indexOf(h);
      if (idx >= 0) this.hazards.splice(idx, 1);
      this.shake(0.008, 120);
      return;
    }
    this.die(h.kind);
  }

  private collect(p: Pickup): void {
    p.taken = true;
    p.img.destroy();
    const idx = this.pickups.indexOf(p);
    if (idx >= 0) this.pickups.splice(idx, 1);

    if (p.kind === 'fragment') {
      const mult = 1 + Save.multiplier('fragment') * 0.5;
      this.runFragments += 1;
      this.score += Math.round(SCORE.fragment * mult);
      audio.play('pickup');
      this.spawnBurst(p.x, p.y, 0x22e6ff, 4);
    } else if (p.kind === 'shield') {
      this.shieldDuration = 18 + Save.multiplier('shield') * 8;
      this.shieldUntil = this.elapsed + this.shieldDuration;
      audio.play('shield');
      this.spawnBurst(p.x, p.y, 0xa855f7, 8);
      bus.emit('run:toast', 'SHIELD ACTIVE');
    } else if (p.kind === 'magnet') {
      this.magnetUntil = this.elapsed + 11;
      audio.play('shield');
      bus.emit('run:toast', 'MAGNET ACTIVE');
    } else {
      this.boostUntil = this.elapsed + 6;
      audio.play('shield');
      bus.emit('run:toast', 'BOOST x1.5');
    }
  }

  private die(cause: string): void {
    if (this.phase !== 'running') return;
    this.phase = 'dying';
    this.busy = true;
    this.player.kill();
    audio.play('hit');
    audio.duck();
    Portal.gameplayStop();
    this.shake(0.02, 320);
    this.cameras.main.flash(160, 255, 40, 90);

    this.spawnBurst(this.player.x, this.player.feetY - 60, 0xff2d6f, 18);

    this.time.delayedCall(520, () => this.finishRun(cause));
  }

  private finishRun(_cause: string): void {
    this.phase = 'over';
    const distance = Math.floor(this.distancePx / PX_PER_METER);
    const finalScore = Math.floor(this.score + distance * SCORE.perMeter);
    const isBest = Save.data.bestScore < finalScore;
    Save.recordRun(finalScore, distance, this.runFragments, this.elapsed);

    bus.emit('run:over', {
      score: finalScore,
      distance,
      fragments: this.runFragments,
      best: Save.data.bestScore,
      isBest,
      milestone: this.currentStage().label,
    });
  }

  /* ------------------------------------------------------------------ */
  /* score + hud                                                        */
  /* ------------------------------------------------------------------ */

  private updateScore(dt: number): void {
    const boost = this.elapsed < this.boostUntil ? 1.5 : 1;
    this.score += this.speed * dt * 0.06 * boost;

    if (this.shieldUntil > 0 && this.elapsed > this.shieldUntil) {
      this.shieldUntil = 0;
      bus.emit('run:powerup', null);
    }
  }

  private checkMilestones(): void {
    const metres = Math.floor(this.distancePx / PX_PER_METER);
    const next = (this.lastMilestone + 1) * SCORE.milestoneMeters;
    if (metres >= next) {
      this.lastMilestone++;
      this.score += SCORE.milestone;
      audio.play('milestone');
      const district = DISTRICTS[this.lastMilestone % DISTRICTS.length];
      bus.emit('run:toast', `${next}m · ${district.name}`);
      Portal.happytime();
    }

    const zoneIndex = this.districtIndexFor(metres);
    if (zoneIndex !== this.zone) {
      this.zone = zoneIndex;
    }
  }

  private districtIndexFor(metres: number): number {
    let idx = 0;
    for (let i = 0; i < DISTRICTS.length; i++) if (metres >= DISTRICTS[i].at) idx = i;
    return idx;
  }

  private emitHud(dt: number): void {
    this.hudTimer += dt;
    if (this.hudTimer < 0.08) return;
    this.hudTimer = 0;

    bus.emit('run:hud', {
      score: Math.floor(this.score + (this.distancePx / PX_PER_METER) * SCORE.perMeter),
      distance: Math.floor(this.distancePx / PX_PER_METER),
      fragments: this.runFragments,
      threat: Phaser.Math.Clamp(this.elapsed / 240, 0, 1),
      stage: this.currentStage().label,
    });

    if (this.elapsed < this.shieldUntil) {
      bus.emit('run:powerup', {
        kind: 'shield',
        remaining: this.shieldUntil - this.elapsed,
        total: this.shieldDuration,
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* presentation                                                       */
  /* ------------------------------------------------------------------ */

  private applyZone(index: number, instant: boolean): void {
    const d = DISTRICTS[index];
    this.colors = {
      far: d.far,
      mid: d.mid,
      near: d.near,
      sky: mixColor(d.accent, 0xffffff, 0.55),
    };
    if (instant) {
      this.far.setTint(this.colors.far);
      this.mid.setTint(this.colors.mid);
      this.near.setTint(this.colors.near);
      this.sky.setTint(this.colors.sky);
      this.ground.setTint(mixColor(d.accent, 0xffffff, 0.88));
    }
  }

  private updatePresentation(dt: number): void {
    const d = DISTRICTS[this.zone];
    const target = {
      far: d.far,
      mid: d.mid,
      near: d.near,
      sky: mixColor(d.accent, 0xffffff, 0.55),
    };
    const t = 1 - Math.exp(-dt * 1.4);
    this.colors.far = mixColor(this.colors.far, target.far, t);
    this.colors.mid = mixColor(this.colors.mid, target.mid, t);
    this.colors.near = mixColor(this.colors.near, target.near, t);
    this.colors.sky = mixColor(this.colors.sky, target.sky, t);

    this.far.setTint(this.colors.far);
    this.mid.setTint(this.colors.mid);
    this.near.setTint(this.colors.near);
    this.sky.setTint(this.colors.sky);
    this.ground.setTint(mixColor(d.accent, 0xffffff, 0.88));

    // danger vignette grows with speed
    const threat = Phaser.Math.Clamp((this.speed - 380) / 380, 0, 1);
    this.vignette.setFillStyle(0x2a0018, threat * 0.16);
  }

  private shake(intensity: number, duration: number): void {
    if (!this.shakeEnabled) return;
    this.cameras.main.shake(duration, intensity);
  }

  private spawnDust(): void {
    if (!this.effectsEnabled) return;
    const p = this.add
      .image(this.player.x - 18, GROUND_Y - 2, 'dust')
      .setDepth(5)
      .setScale(0.9)
      .setAlpha(0.7);
    this.tweens.add({
      targets: p,
      x: p.x - 60,
      alpha: 0,
      scale: 1.8,
      duration: 420,
      ease: 'Quad.easeOut',
      onComplete: () => p.destroy(),
    });
  }

  private spawnBurst(x: number, y: number, color: number, count = 8): void {
    if (!this.effectsEnabled) return;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const dist = 26 + Math.random() * 54;
      const p = this.add.image(x, y, 'glow').setTint(color).setDepth(9).setScale(0.5);
      this.tweens.add({
        targets: p,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        scale: 0.12,
        duration: 320 + Math.random() * 240,
        ease: 'Quad.easeOut',
        onComplete: () => p.destroy(),
      });
    }
  }
}

/** tiny helper so the fragment switch reads cleanly */
function mixColor(a: number, b: number, t: number): number {
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(
    Phaser.Display.Color.ValueToColor(a),
    Phaser.Display.Color.ValueToColor(b),
    100,
    Math.round(Phaser.Math.Clamp(t, 0, 1) * 100),
  );
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
}
