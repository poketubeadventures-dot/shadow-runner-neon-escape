/**
 * BootScene
 *
 * 1. Looks for optional character art in src/assets/char/ (see
 *    src/assets/char/README.md). Files are bundled by Vite, so a missing pose
 *    costs nothing — no 404 probe at runtime, we fall back to the built-in
 *    procedural runner.
 * 2. Generates every other texture procedurally.
 * 3. Hands over to the menu.
 */

import Phaser from 'phaser';
import { buildArt, type ArtKeys } from '../game/art';
import { bus } from '../game/events';
import { Portal } from '../game/portal';

/**
 * Every PNG dropped into src/assets/char/ is resolved at build time. The map is
 * empty when the folder only contains this README, which is the default.
 */
const CHAR_ART = import.meta.glob('../assets/char/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

function charUrl(file: string): string | null {
  return CHAR_ART[`../assets/char/${file}`] ?? null;
}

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

    const load = (key: string, file: string): Promise<boolean> => {
      const url = charUrl(file);
      return url ? loadImage(this, key, url) : Promise.resolve(false);
    };

    const [hasSingle, hasSheet, hasJump, hasSlide, hasHit] = await Promise.all([
      load('custom-run', 'shadow-run.png'),
      load('custom-run-sheet', 'shadow-run-sheet.png'),
      load('custom-jump', 'shadow-jump.png'),
      load('custom-slide', 'shadow-slide.png'),
      load('custom-hit', 'shadow-hit.png'),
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

    // If only a single custom run pose is supplied, reuse it for jump / slide /
    // hit so the character never pops back to the procedural runner mid-run.
    const fallback = custom.run?.[0];
    const finalArt: ArtKeys = {
      run: custom.run ?? art.run,
      jump: custom.jump ?? fallback ?? art.jump,
      slide: custom.slide ?? fallback ?? art.slide,
      hit: custom.hit ?? fallback ?? art.hit,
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
