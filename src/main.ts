import Phaser from 'phaser';
import './styles.css';

import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';
import { initUI } from './ui';
import { Portal } from './game/portal';
import { Save } from './game/save';
import { audio } from './game/audio';
import { DESIGN } from './game/config';

async function boot(): Promise<void> {
  Save.load();

  // Portal init never rejects; the game must start regardless.
  await Portal.init();

  // Phaser requires an explicit renderer when you hand it your own canvas.
  // `?renderer=canvas|webgl` forces one; otherwise WebGL is preferred and we
  // fall back to Canvas2D on devices where it is unavailable.
  const forced = new URLSearchParams(location.search).get('renderer');
  const webglSupported = (() => {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  })();
  const useWebgl = forced === 'webgl' || (forced !== 'canvas' && webglSupported);

  const game = new Phaser.Game({
    type: useWebgl ? Phaser.WEBGL : Phaser.CANVAS,
    parent: 'playfield',
    canvas: document.getElementById('game') as HTMLCanvasElement,
    width: DESIGN.W,
    height: DESIGN.H,
    backgroundColor: '#05060f',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: DESIGN.W,
      height: DESIGN.H,
    },
    render: {
      antialias: true,
      roundPixels: false,
      powerPreference: 'high-performance',
    },
    // The game uses its own Web Audio engine.
    audio: { noAudio: true },
    input: { activePointers: 2 },
    banner: false,
    scene: [BootScene, MenuScene, GameScene],
  });

  initUI(game);

  audio.setMusic(Save.settings.music);
  audio.setSfx(Save.settings.sfx);

  // Handy for debugging from the console; harmless in production.
  (window as unknown as { __game?: Phaser.Game }).__game = game;
}

void boot();
