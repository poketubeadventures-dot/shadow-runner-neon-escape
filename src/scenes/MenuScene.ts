/**
 * MenuScene — an ambient, slowly scrolling city behind the DOM menu.
 * Keeps the front screen alive instead of a flat colour.
 */

import Phaser from 'phaser';
import { DESIGN, DISTRICTS, GROUND_Y } from '../game/config';
import type { ArtKeys } from '../game/art';

export class MenuScene extends Phaser.Scene {
  private far!: Phaser.GameObjects.TileSprite;
  private mid!: Phaser.GameObjects.TileSprite;
  private near!: Phaser.GameObjects.TileSprite;
  private ground!: Phaser.GameObjects.TileSprite;
  private runner!: Phaser.GameObjects.Image;
  private art!: ArtKeys;
  private t = 0;
  private speed = 120;

  constructor() {
    super('MenuScene');
  }

  create(): void {
    const d = DISTRICTS[0];
    this.t = 0;

    this.add
      .image(0, 0, 'sky')
      .setOrigin(0)
      .setDisplaySize(DESIGN.W, DESIGN.H)
      .setTint(0x8fa8ff)
      .setDepth(0);

    this.far = this.add
      .tileSprite(0, GROUND_Y - 400, DESIGN.W, 420, 'skyline-far')
      .setOrigin(0, 0)
      .setTint(d.far)
      .setDepth(1);
    this.mid = this.add
      .tileSprite(0, GROUND_Y - 356, DESIGN.W, 400, 'skyline-mid')
      .setOrigin(0, 0)
      .setTint(d.mid)
      .setDepth(2);
    this.near = this.add
      .tileSprite(0, GROUND_Y - 250, DESIGN.W, 300, 'skyline-near')
      .setOrigin(0, 0)
      .setTint(d.near)
      .setDepth(3);

    this.add
      .rectangle(0, GROUND_Y + 60, DESIGN.W, 90, 0x05070f, 0.85)
      .setOrigin(0, 0)
      .setDepth(3);

    this.ground = this.add
      .tileSprite(0, GROUND_Y, DESIGN.W, 140, 'ground')
      .setOrigin(0, 0)
      .setDepth(4);

    // darken the lower half so the menu text stays readable
    this.add
      .rectangle(0, 0, DESIGN.W, DESIGN.H, 0x03040c, 0.5)
      .setOrigin(0)
      .setDepth(5);

    this.art = (this.registry.get('art') as ArtKeys) ?? {
      run: ['shadow-run-0'],
      jump: 'shadow-jump',
      slide: 'shadow-slide',
      hit: 'shadow-hit',
    };

    // Normalise the menu runner the same way the gameplay sprite is normalised,
    // so a 441×577 custom PNG and the 240×300 procedural art read at the same
    // size instead of the custom art suddenly filling the screen.
    const custom = !!this.registry.get('customArt');
    const src = this.textures.get(this.art.run[0]).getSourceImage() as {
      width: number;
      height: number;
    };
    this.runner = this.add
      .image(215, GROUND_Y, this.art.run[0])
      .setOrigin(0.5, custom ? 1 : 0.953)
      .setScale(230 / src.height)
      .setDepth(6)
      .setAlpha(0.9);

    this.cameras.main.fadeIn(400, 0, 0, 0);
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 1 / 30);
    this.t += dt;

    this.far.tilePositionX += this.speed * dt * 0.06;
    this.mid.tilePositionX += this.speed * dt * 0.14;
    this.near.tilePositionX += this.speed * dt * 0.3;
    this.ground.tilePositionX += this.speed * dt;

    const frame = Math.floor(this.t * 12) % this.art.run.length;
    this.runner.setTexture(this.art.run[frame]);
    this.runner.y = GROUND_Y + Math.sin(this.t * 9) * 2;
  }
}
