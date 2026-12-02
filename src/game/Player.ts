/**
 * The runner.
 *
 * Physics is hand-rolled rather than using Arcade Physics so the jump arc is
 * deterministic and identical at 30 and 60 FPS: every value is integrated with
 * the clamped delta time from the scene.
 */

import Phaser from 'phaser';
import { GROUND_Y, PHYSICS, PLAYER_BODY, PLAYER_X } from './config';
import type { ArtKeys } from './art';

export type PlayerState = 'run' | 'jump' | 'slide' | 'dead';

const RUN_FPS = 12;

export class Player {
  readonly sprite: Phaser.GameObjects.Image;
  private shadow: Phaser.GameObjects.Image;

  x = PLAYER_X;
  feetY = GROUND_Y;
  vy = 0;
  state: PlayerState = 'run';

  private runTime = 0;
  private slideTimer = 0;
  private coyote = 0;
  private buffer = 0;
  private jumpLock = 0;

  private keys: ArtKeys;
  private custom: boolean;
  private flashUntil = 0;

  constructor(scene: Phaser.Scene, keys: ArtKeys, custom: boolean) {
    this.keys = keys;
    this.custom = custom;

    this.shadow = scene.add
      .image(this.x, GROUND_Y + 6, 'glow')
      .setTint(0x0a1428)
      .setAlpha(0.55)
      .setScale(3.4, 0.55)
      .setDepth(4);

    this.sprite = scene.add
      .image(this.x, this.feetY, keys.run[0])
      .setDepth(6);

    this.applyPose(keys.run[0], 186, 200, 0.953);
  }

  /**
   * Puts a pose on screen at a consistent height no matter what the source
   * texture is. Procedural art and user-supplied PNGs can have completely
   * different resolutions; normalising here means a 256×512 character sheet
   * and the built-in 240×300 runner occupy the same footprint.
   */
  private applyPose(key: string, targetH: number, maxW: number, fallbackOrigin: number): void {
    this.sprite.setTexture(key);
    const src = this.sprite.texture.getSourceImage() as { width: number; height: number };
    const scale = Math.min(targetH / src.height, maxW / src.width);
    const customTex = key.startsWith('custom');
    this.sprite.setScale(scale);
    this.sprite.setOrigin(0.5, customTex ? 1 : fallbackOrigin);
    this.sprite.y = this.feetY;
  }

  get grounded(): boolean {
    return this.state === 'run' || this.state === 'slide';
  }

  /** Collision box in world space. Deliberately smaller than the art. */
  bodyRect(out = new Phaser.Geom.Rectangle()): Phaser.Geom.Rectangle {
    const sliding = this.state === 'slide';
    const w = this.custom ? (sliding ? 62 : 46) : sliding ? PLAYER_BODY.slideW : PLAYER_BODY.standW;
    const h = this.custom ? (sliding ? 58 : 116) : sliding ? PLAYER_BODY.slideH : PLAYER_BODY.standH;
    out.setTo(this.x - w / 2, this.feetY - h, w, h);
    return out;
  }

  requestJump(): void {
    if (this.state === 'dead') return;
    if (this.state === 'slide') return; // ignored during a slide (design guide §4)
    if (this.jumpLock > 0) return;
    this.buffer = PHYSICS.jumpBuffer;
  }

  requestSlide(down = true): void {
    if (this.state === 'dead' || !down) return;
    if (this.state === 'slide') {
      this.slideTimer = PHYSICS.slideTime;
      return;
    }
    if (this.grounded) {
      this.state = 'slide';
      this.slideTimer = PHYSICS.slideTime;
    } else {
      // air-slide becomes a fast fall, which feels responsive
      this.vy = Math.max(this.vy, PHYSICS.fastFallVelocity);
      this.state = 'slide';
      this.slideTimer = PHYSICS.slideTime * 0.6;
    }
  }

  /** Called every frame while the run is live. */
  update(dt: number, overPit: boolean): { jumped: boolean; landed: boolean } {
    const out = { jumped: false, landed: false };

    if (this.jumpLock > 0) this.jumpLock -= dt;
    if (this.buffer > 0) this.buffer -= dt;

    if (this.state === 'run') this.coyote = PHYSICS.coyoteTime;
    else if (this.state === 'jump') this.coyote -= dt;

    // jump
    if (this.buffer > 0 && (this.state === 'run' || (this.state === 'jump' && this.coyote > 0))) {
      this.buffer = 0;
      this.vy = PHYSICS.jumpVelocity;
      this.state = 'jump';
      this.jumpLock = PHYSICS.jumpCooldown;
      out.jumped = true;
    }

    // slide timer
    if (this.state === 'slide') {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0 && this.feetY >= GROUND_Y && !overPit) {
        this.state = 'run';
      }
    }

    // Integrate vertical motion only when actually airborne. A grounded slide
    // must not accumulate gravity and get mistaken for a landing next frame.
    const airborne = this.state === 'jump' || (this.state === 'slide' && this.feetY < GROUND_Y);
    if (airborne) {
      this.vy += PHYSICS.gravity * dt;
      this.feetY += this.vy * dt;
    }

    // land — only from above. Falling past the surface into a pit must never
    // "snap" the runner back up when the far edge scrolls into view.
    const nearSurface = this.feetY >= GROUND_Y && this.feetY < GROUND_Y + 46;
    const canLand =
      nearSurface &&
      this.vy >= 0 &&
      !overPit &&
      this.state !== 'run' &&
      (this.state === 'jump' || this.feetY > GROUND_Y);
    if (canLand) {
      this.feetY = GROUND_Y;
      this.vy = 0;
      this.state = 'run';
      out.landed = true;
    }

    if (this.state === 'run' && !overPit) this.feetY = GROUND_Y;

    this.animate(dt);
    return out;
  }

  private animate(dt: number): void {
    const now = performance.now();

    if (this.state === 'slide') {
      this.applyPose(this.keys.slide, 105, 220, 0.937);
      this.sprite.setTint(now < this.flashUntil ? 0xff9fbf : 0xffffff);
    } else if (this.state === 'jump') {
      this.applyPose(this.keys.jump, 186, 200, 0.953);
      this.sprite.setTint(now < this.flashUntil ? 0xff9fbf : 0xffffff);
    } else if (this.state === 'dead') {
      this.applyPose(this.keys.hit, 186, 200, 0.953);
      this.sprite.setTint(0xff3355);
    } else {
      this.runTime += dt;
      const frame = Math.floor(this.runTime * RUN_FPS) % this.keys.run.length;
      this.applyPose(this.keys.run[frame], 186, 200, 0.953);
      this.sprite.setTint(0xffffff);
    }

    // shadow shrinks and fades with height
    const height = Math.max(0, GROUND_Y - this.feetY);
    const t = Phaser.Math.Clamp(height / 220, 0, 1);
    this.shadow.setPosition(this.x, GROUND_Y + 8);
    this.shadow.setScale(3.4 - t * 1.6, 0.55 - t * 0.2);
    this.shadow.setAlpha(0.55 - t * 0.4);
  }

  /** Called by the scene when the ground disappears underneath the runner. */
  forceFall(): void {
    if (this.state !== 'run' && this.state !== 'slide') return;
    this.state = 'jump';
    this.vy = 0;
  }

  /** Visual-only flash when a shield absorbs a hit. */
  flash(ms = 220): void {
    this.flashUntil = performance.now() + ms;
  }

  kill(): void {
    this.state = 'dead';
    this.vy = 0;
    this.applyPose(this.keys.hit, 186, 200, 0.953);
    this.sprite.setTint(0xff3355);
  }

  reset(): void {
    this.x = PLAYER_X;
    this.feetY = GROUND_Y;
    this.vy = 0;
    this.state = 'run';
    this.runTime = 0;
    this.slideTimer = 0;
    this.buffer = 0;
    this.coyote = 0;
    this.sprite.clearTint();
    this.sprite.setAlpha(1);
    this.sprite.setAngle(0);
    this.applyPose(this.keys.run[0], 186, 200, 0.953);
  }
}
