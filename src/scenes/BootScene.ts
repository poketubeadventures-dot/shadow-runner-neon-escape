/**
 * BootScene
 *
 * 1. Looks for optional character art in /assets/char/ (see
 *    public/assets/char/README.md). Missing files are not an error — we fall
 *    back to the built-in procedural runner.
 * 2. Generates every other texture procedurally.
 * 3. Hands over to the menu.
 */

import Phaser from 'phaser';
import { buildArt, type ArtKeys } from '../game/art';
import { bus } from '../game/events';
import { Portal } from '../game/portal';

const CHAR_DIR = 'assets/char';

function loadImage(scene: Phaser.Scene, key: string, url: string): Promise<boolean> {
  return new Promise((resolve) => {
    // If it is already in the texture manager (hot reload) just accept it.
    if (scene.textures.exists(key)) return resolve(true);
    const img = new Image();
    img.onload = () => {
      try {
        if (scene.textures.exists(key)) scene.textures.remove(key);
        scene.textures.addImage(key, img);
        resolve(true);
      } catch {
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

/**
 * Slices a horizontal sheet into individual textures so the run cycle can use
 * a real sprite sheet if the artist provides one.
 */
function sliceSheet(
  scene: Phaser.Scene,
  sheetKey: string,
  frames: number,
  outPrefix: string,
): string[] {
  const tex = scene.textures.get(sheetKey);
  const src = tex.getSourceImage() as HTMLImageElement;
  const fw = Math.floor(src.width / frames);
  const fh = src.height;
  const keys: string[] = [];

  for (let i = 0; i < frames; i++) {
    const key = `${outPrefix}-${i}`;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const ct = scene.textures.createCanvas(key, fw, fh);
    if (!ct) continue;
    ct.getContext().drawImage(src, i * fw, 0, fw, fh, 0, 0, fw, fh);
    ct.refresh();
    keys.push(key);
  }
  return keys;
}

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  async create(): Promise<void> {
    bus.emit('boot:progress', 0.15);

    // --- optional custom character art -------------------------------
    const custom: Partial<ArtKeys> = {};
    let usingCustom = false;

    const [hasSingle, hasSheet, hasJump, hasSlide, hasHit] = await Promise.all([
      loadImage(this, 'custom-run', `${CHAR_DIR}/shadow-run.png`),
      loadImage(this, 'custom-run-sheet', `${CHAR_DIR}/shadow-run-sheet.png`),
      loadImage(this, 'custom-jump', `${CHAR_DIR}/shadow-jump.png`),
      loadImage(this, 'custom-slide', `${CHAR_DIR}/shadow-slide.png`),
      loadImage(this, 'custom-hit', `${CHAR_DIR}/shadow-hit.png`),
    ]);

    bus.emit('boot:progress', 0.45);

    // --- procedural art ----------------------------------------------
    const art = buildArt(this);
    bus.emit('boot:progress', 0.8);

    if (hasSheet) {
      const frames = sliceSheet(this, 'custom-run-sheet', 4, 'custom-runframe');
      if (frames.length) {
        custom.run = frames;
        usingCustom = true;
      }
    } else if (hasSingle) {
      custom.run = ['custom-run'];
      usingCustom = true;
    }
    if (hasJump) {
      custom.jump = 'custom-jump';
      usingCustom = true;
    }
    if (hasSlide) {
      custom.slide = 'custom-slide';
      usingCustom = true;
    }
    if (hasHit) {
      custom.hit = 'custom-hit';
      usingCustom = true;
    }

    const finalArt: ArtKeys = {
      run: custom.run ?? art.run,
      jump: custom.jump ?? art.jump,
      slide: custom.slide ?? art.slide,
      hit: custom.hit ?? art.hit,
    };

    this.registry.set('art', finalArt);
    this.registry.set('customArt', usingCustom);

    // Wait one frame so the canvas textures are uploaded before first render.
    this.time.delayedCall(30, () => {
      bus.emit('boot:progress', 1);
      Portal.loadingFinished();
      this.scene.start('MenuScene');
      bus.emit('boot:done', undefined);
    });
  }
}
