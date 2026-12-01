/**
 * Procedural art.
 *
 * Every texture is drawn once at boot into a canvas texture. That keeps the
 * initial download to a few hundred KB of JS (Poki caps it at 8 MB) and means
 * zero licensing risk for portal submission.
 *
 * Quality notes:
 *  - Neon glow uses canvas `shadowBlur`, which is cheap because it runs once.
 *  - Skylines are white silhouettes on transparent, tinted at runtime so four
 *    districts share three textures instead of twelve.
 */

import Phaser from 'phaser';

export interface ArtKeys {
  run: string[];
  jump: string;
  slide: string;
  hit: string;
}

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Scene = Phaser.Scene;

function canvasFor(scene: Scene, key: string, w: number, h: number): CanvasRenderingContext2D {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`could not create canvas texture ${key}`);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

function finish(scene: Scene, key: string): void {
  (scene.textures.get(key) as Phaser.Textures.CanvasTexture).refresh();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/* ------------------------------------------------------------------ */
/* sky + skyline                                                       */
/* ------------------------------------------------------------------ */

function buildSky(scene: Scene): void {
  // Drawn at the design resolution so stars stay crisp when the canvas is 1:1.
  const W = 1280;
  const H = 720;
  const ctx = canvasFor(scene, 'sky', W, H);

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#04050d');
  g.addColorStop(0.4, '#0a0f28');
  g.addColorStop(0.72, '#161b42');
  g.addColorStop(1, '#2e2358');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const rnd = mulberry32(1337);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * W;
    const y = rnd() * H * 0.64;
    const r = rnd() * 1.1 + 0.35;
    ctx.globalAlpha = 0.2 + rnd() * 0.65;
    ctx.fillStyle = rnd() > 0.86 ? '#8fe9ff' : '#cfd8ff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // horizon haze — the city light bouncing off the smog
  const haze = ctx.createLinearGradient(0, H * 0.58, 0, H);
  haze.addColorStop(0, 'rgba(90,170,255,0)');
  haze.addColorStop(0.55, 'rgba(90,170,255,0.14)');
  haze.addColorStop(1, 'rgba(150,110,255,0.3)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, H * 0.58, W, H * 0.42);

  // moon / ORION eye
  ctx.save();
  ctx.shadowColor = '#4fe3ff';
  ctx.shadowBlur = 60;
  const mx = W * 0.78;
  const my = H * 0.2;
  const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 92);
  mg.addColorStop(0, 'rgba(200,245,255,0.95)');
  mg.addColorStop(0.35, 'rgba(80,200,255,0.5)');
  mg.addColorStop(1, 'rgba(40,120,255,0)');
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.arc(mx, my, 92, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  finish(scene, 'sky');
}

function buildSkyline(
  scene: Scene,
  key: string,
  opts: { w: number; h: number; minH: number; maxH: number; density: number; seed: number; windows: boolean },
): void {
  const { w, h, minH, maxH, density, seed, windows } = opts;
  const ctx = canvasFor(scene, key, w, h);
  const rnd = mulberry32(seed);

  ctx.fillStyle = '#ffffff';

  let x = -20;
  while (x < w + 20) {
    const bw = 26 + rnd() * 78;
    const bh = minH + rnd() * (maxH - minH);
    const y = h - bh;
    ctx.fillRect(x, y, bw, bh);

    // roof antenna / spire
    if (rnd() > 0.76) {
      ctx.fillRect(x + bw * 0.48, y - 14 - rnd() * 26, 2.5, 40);
    }
    // stepped top
    if (rnd() > 0.6) {
      ctx.fillRect(x + bw * 0.2, y - 8, bw * 0.6, 8);
    }
    // gaps so it reads as separate towers
    x += bw + (rnd() > density ? 6 + rnd() * 18 : 0);
  }

  if (windows) {
    // punch dark holes so lit windows can glow through the tint
    ctx.globalCompositeOperation = 'destination-out';
    const rnd2 = mulberry32(seed + 99);
    let wx = 0;
    while (wx < w) {
      const colW = 10;
      for (let wy = h * 0.35; wy < h - 6; wy += 9) {
        if (rnd2() > 0.72) {
          ctx.fillRect(wx + 3, wy, colW * 0.4, 3);
        }
      }
      wx += colW;
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  finish(scene, key);
}

/* ------------------------------------------------------------------ */
/* ground                                                             */
/* ------------------------------------------------------------------ */

function buildGround(scene: Scene): void {
  const W = 256;
  const H = 140;
  const ctx = canvasFor(scene, 'ground', W, H);

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1b2547');
  g.addColorStop(0.18, '#0d1430');
  g.addColorStop(1, '#05070f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // neon lip
  ctx.save();
  ctx.shadowColor = '#37e8ff';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#5ff0ff';
  ctx.fillRect(0, 0, W, 3.5);
  ctx.restore();

  // panel seams
  ctx.strokeStyle = 'rgba(80,150,220,0.16)';
  ctx.lineWidth = 1.5;
  for (let x = 0; x <= W; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 4);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, 34);
  ctx.lineTo(W, 34);
  ctx.stroke();

  // hazard chevrons along the lip
  ctx.fillStyle = 'rgba(90,220,255,0.1)';
  for (let x = 8; x < W; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, 8);
    ctx.lineTo(x + 12, 8);
    ctx.lineTo(x + 4, 20);
    ctx.lineTo(x - 8, 20);
    ctx.closePath();
    ctx.fill();
  }

  finish(scene, 'ground');
}

/* ------------------------------------------------------------------ */
/* hazards                                                            */
/* ------------------------------------------------------------------ */

function buildHazards(scene: Scene): void {
  // ---- spike (cluster of blades) ----
  {
    const W = 96;
    const H = 64;
    const ctx = canvasFor(scene, 'spike', W, H);
    const draw = (x: number, w: number, hgt: number) => {
      ctx.save();
      ctx.shadowColor = '#ff2d6f';
      ctx.shadowBlur = 14;
      const g = ctx.createLinearGradient(0, H - hgt, 0, H);
      g.addColorStop(0, '#ff8fb0');
      g.addColorStop(0.35, '#ff2d6f');
      g.addColorStop(1, '#5c0a24');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x + w / 2, H - hgt);
      ctx.lineTo(x + w, H);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    draw(4, 34, 46);
    draw(30, 38, 60);
    draw(60, 32, 42);
    // base plate
    ctx.fillStyle = '#151024';
    ctx.fillRect(0, H - 7, W, 7);
    ctx.fillStyle = 'rgba(255,45,111,0.45)';
    ctx.fillRect(0, H - 7, W, 2);
    finish(scene, 'spike');
  }

  // ---- crate ----
  {
    const W = 104;
    const H = 100;
    const ctx = canvasFor(scene, 'crate', W, H);
    ctx.save();
    ctx.shadowColor = 'rgba(255,140,60,0.55)';
    ctx.shadowBlur = 12;
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#3a2a44');
    g.addColorStop(0.5, '#241a30');
    g.addColorStop(1, '#120c1c');
    ctx.fillStyle = g;
    roundRect(ctx, 3, 3, W - 6, H - 6, 6);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#ff9a4d';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,154,77,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(12, 12);
    ctx.lineTo(W - 12, H - 12);
    ctx.moveTo(W - 12, 12);
    ctx.lineTo(12, H - 12);
    ctx.stroke();

    // warning stripes
    ctx.fillStyle = 'rgba(255,154,77,0.5)';
    for (let i = 0; i < 4; i++) ctx.fillRect(14 + i * 20, H - 22, 9, 12);
    finish(scene, 'crate');
  }

  // ---- laser barrier (post + beam) ----
  {
    // The beam is drawn at 16..60 from the top of a 116px-tall texture. The
    // sprite's bottom sits on the ground, which puts the beam at 56..100px
    // above the ground — exactly the collision box.
    const W = 150;
    const H = 116;
    const beamTop = 16;
    const beamBottom = 60;
    const ctx = canvasFor(scene, 'laser', W, H);

    // posts
    for (const px of [2, W - 14]) {
      ctx.fillStyle = '#1a1030';
      roundRect(ctx, px, 0, 12, H, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,45,111,0.7)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ff2d6f';
      ctx.shadowColor = '#ff2d6f';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(px + 6, beamTop + 4, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // beam
    ctx.save();
    ctx.shadowColor = '#ff2d6f';
    ctx.shadowBlur = 22;
    const bg = ctx.createLinearGradient(0, beamTop, 0, beamBottom);
    bg.addColorStop(0, 'rgba(255,80,130,0.18)');
    bg.addColorStop(0.5, 'rgba(255,60,120,0.95)');
    bg.addColorStop(1, 'rgba(255,80,130,0.18)');
    ctx.fillStyle = bg;
    ctx.fillRect(6, beamTop, W - 12, beamBottom - beamTop);
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,220,235,0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(6, (beamTop + beamBottom) / 2);
    ctx.lineTo(W - 6, (beamTop + beamBottom) / 2);
    ctx.stroke();
    finish(scene, 'laser');
  }

  // ---- pit edge (drawn as a dark gap with glowing rims) ----
  {
    const W = 64;
    const H = 140;
    const ctx = canvasFor(scene, 'pit', W, H);
    ctx.fillStyle = '#01020a';
    ctx.fillRect(0, 0, W, H);

    const rim = (x: number, dir: number) => {
      ctx.save();
      ctx.shadowColor = '#22e6ff';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#22e6ff';
      ctx.fillRect(x, 0, 3 * dir, 26);
      ctx.restore();
    };
    rim(0, 1);
    rim(W, -1);

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(34,230,255,0.14)');
    g.addColorStop(0.4, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    finish(scene, 'pit');
  }

  // ---- hunter drone ----
  {
    const W = 110;
    const H = 74;
    const ctx = canvasFor(scene, 'drone', W, H);
    ctx.save();
    ctx.shadowColor = '#ff2d6f';
    ctx.shadowBlur = 16;

    // hull
    const g = ctx.createLinearGradient(0, 12, 0, 58);
    g.addColorStop(0, '#2c2440');
    g.addColorStop(1, '#0d0918');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(W / 2, 34, 30, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,80,130,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // eye
    ctx.shadowColor = '#ff2d6f';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#ff5f8d';
    ctx.beginPath();
    ctx.arc(W / 2, 34, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // rotors
    ctx.strokeStyle = 'rgba(150,200,255,0.5)';
    ctx.lineWidth = 2;
    for (const rx of [W / 2 - 34, W / 2 + 34]) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + (rx < W / 2 ? -18 : 18), 34);
      ctx.lineTo(rx, 30);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(rx, 30, 14, 3.4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    finish(scene, 'drone');
  }

  // ---- projectile ----
  {
    const S = 44;
    const ctx = canvasFor(scene, 'bolt', S, S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 1, S / 2, S / 2, S / 2);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.28, '#ff9ab8');
    g.addColorStop(0.6, '#ff2d6f');
    g.addColorStop(1, 'rgba(255,45,111,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
    ctx.fill();
    finish(scene, 'bolt');
  }
}

/* ------------------------------------------------------------------ */
/* pickups                                                            */
/* ------------------------------------------------------------------ */

function buildPickups(scene: Scene): void {
  // energy fragment
  {
    const S = 64;
    const ctx = canvasFor(scene, 'fragment', S, S);
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 18;
    const g = ctx.createLinearGradient(-14, -20, 14, 20);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.4, '#66f0ff');
    g.addColorStop(1, '#1b8fd6');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.lineTo(15, 0);
    ctx.lineTo(0, 21);
    ctx.lineTo(-15, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 11);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.stroke();
    finish(scene, 'fragment');
  }

  // shield
  {
    const S = 76;
    const ctx = canvasFor(scene, 'shieldPickup', S, S);
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.shadowColor = '#a855f7';
    ctx.shadowBlur = 20;
    const g = ctx.createLinearGradient(0, -26, 0, 26);
    g.addColorStop(0, 'rgba(220,180,255,0.95)');
    g.addColorStop(1, 'rgba(120,60,220,0.9)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(22, -13);
    ctx.lineTo(22, 8);
    ctx.quadraticCurveTo(22, 22, 0, 28);
    ctx.quadraticCurveTo(-22, 22, -22, 8);
    ctx.lineTo(-22, -13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(0, 16);
    ctx.moveTo(-10, -4);
    ctx.lineTo(0, 6);
    ctx.lineTo(10, -4);
    ctx.stroke();
    finish(scene, 'shieldPickup');
  }

  // soft glow used for particles and halos
  {
    const S = 32;
    const ctx = canvasFor(scene, 'glow', S, S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    finish(scene, 'glow');
  }

  // ground dust puff
  {
    const S = 24;
    const ctx = canvasFor(scene, 'dust', S, S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(180,225,255,0.75)');
    g.addColorStop(1, 'rgba(120,190,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    finish(scene, 'dust');
  }
}

/* ------------------------------------------------------------------ */
/* the runner                                                         */
/* ------------------------------------------------------------------ */

type Pt = [number, number];

interface Pose {
  bob: number;
  headX: number;
  headY: number;
  hip: Pt;
  shoulder: Pt;
  /** [knee, ankle] pairs, front leg first */
  legFront: [Pt, Pt];
  legBack: [Pt, Pt];
  armFront: [Pt, Pt];
  armBack: [Pt, Pt];
  scarf: Pt[];
}

const RUN_POSES: Pose[] = [
  {
    bob: 0,
    headX: 3,
    headY: -54,
    hip: [0, 0],
    shoulder: [1, -34],
    legFront: [
      [11, 19],
      [18, 41],
    ],
    legBack: [
      [-13, 15],
      [-27, 34],
    ],
    armFront: [
      [11, -17],
      [20, -3],
    ],
    armBack: [
      [-10, -15],
      [-18, -26],
    ],
    scarf: [
      [-6, -30],
      [-30, -24],
      [-46, -12],
      [-30, -18],
    ],
  },
  {
    bob: -3,
    headX: 2,
    headY: -55,
    hip: [0, 0],
    shoulder: [0, -35],
    legFront: [
      [7, 21],
      [3, 44],
    ],
    legBack: [
      [-9, 13],
      [-20, 27],
    ],
    armFront: [
      [7, -19],
      [12, -33],
    ],
    armBack: [
      [-8, -19],
      [-15, -6],
    ],
    scarf: [
      [-6, -31],
      [-32, -20],
      [-48, -6],
      [-30, -13],
    ],
  },
  {
    bob: 0,
    headX: 2,
    headY: -54,
    hip: [0, 0],
    shoulder: [1, -34],
    legFront: [
      [-11, 19],
      [-18, 41],
    ],
    legBack: [
      [13, 15],
      [27, 34],
    ],
    armFront: [
      [-11, -17],
      [-20, -3],
    ],
    armBack: [
      [10, -15],
      [18, -26],
    ],
    scarf: [
      [-6, -30],
      [-30, -26],
      [-46, -18],
      [-30, -20],
    ],
  },
  {
    bob: -3,
    headX: 2,
    headY: -55,
    hip: [0, 0],
    shoulder: [0, -35],
    legFront: [
      [-7, 21],
      [-3, 44],
    ],
    legBack: [
      [9, 13],
      [20, 27],
    ],
    armFront: [
      [-7, -19],
      [-12, -33],
    ],
    armBack: [
      [8, -19],
      [15, -6],
    ],
    scarf: [
      [-6, -31],
      [-34, -24],
      [-50, -12],
      [-30, -16],
    ],
  },
];

const JUMP_POSE: Pose = {
  bob: 0,
  headX: 3,
  headY: -54,
  hip: [0, 0],
  shoulder: [2, -36],
  legFront: [
    [18, -2],
    [10, 16],
  ],
  legBack: [
    [-8, 6],
    [-22, 18],
  ],
  armFront: [
    [14, -22],
    [24, -34],
  ],
  armBack: [
    [-12, -20],
    [-22, -30],
  ],
  scarf: [
    [-6, -32],
    [-34, -34],
    [-52, -26],
    [-34, -24],
  ],
};

function limb(
  ctx: CanvasRenderingContext2D,
  a: Pt,
  b: Pt,
  c: Pt,
  dark: string,
  rim: string,
  s: number,
): void {
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(a[0] * s, a[1] * s);
    ctx.quadraticCurveTo(b[0] * s, b[1] * s, c[0] * s, c[1] * s);
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = rim;
  ctx.lineWidth = 11 * s;
  path();
  ctx.stroke();

  ctx.strokeStyle = dark;
  ctx.lineWidth = 8 * s;
  path();
  ctx.stroke();
}

function drawRunner(scene: Scene, key: string, pose: Pose, w: number, h: number, s: number): void {
  const ctx = canvasFor(scene, key, w, h);
  const cx = w / 2;
  // Leave room for the leg reach (max 44 units) plus the stroke radius.
  const cy = h - 50 * s;

  ctx.save();
  ctx.translate(cx, cy);

  const DARK = '#070a16';
  const RIM = '#37e8ff';

  // back leg + arm first (depth)
  ctx.save();
  ctx.globalAlpha = 0.72;
  limb(ctx, [pose.hip[0] - 4, pose.hip[1]], pose.legBack[0], pose.legBack[1], DARK, '#1b6f8c', s);
  limb(ctx, [pose.shoulder[0] - 5, pose.shoulder[1] + 4], pose.armBack[0], pose.armBack[1], DARK, '#1b6f8c', s);
  ctx.restore();

  // scarf
  ctx.save();
  ctx.shadowColor = '#ff2d6f';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ff2d6f';
  ctx.beginPath();
  const sc = pose.scarf;
  ctx.moveTo(sc[0][0] * s, (sc[0][1] + pose.bob) * s);
  for (let i = 1; i < sc.length; i++) {
    ctx.lineTo(sc[i][0] * s, (sc[i][1] + pose.bob) * s);
  }
  const baseY = (sc[0][1] + pose.bob + 7) * s;
  ctx.lineTo(sc[1][0] * s * 0.8, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // torso
  ctx.save();
  const bob = pose.bob * s;
  ctx.translate(0, bob);
  ctx.shadowColor = RIM;
  ctx.shadowBlur = 16;

  ctx.beginPath();
  ctx.moveTo((pose.shoulder[0] - 9) * s, pose.shoulder[1] * s);
  ctx.quadraticCurveTo((pose.hip[0] - 11) * s, (pose.hip[1] - 14) * s, (pose.hip[0] - 7) * s, pose.hip[1] * s);
  ctx.lineTo((pose.hip[0] + 7) * s, pose.hip[1] * s);
  ctx.quadraticCurveTo((pose.hip[0] + 12) * s, (pose.hip[1] - 16) * s, (pose.shoulder[0] + 9) * s, pose.shoulder[1] * s);
  ctx.closePath();
  ctx.fillStyle = DARK;
  ctx.fill();
  ctx.strokeStyle = RIM;
  ctx.lineWidth = 2.2 * s;
  ctx.stroke();
  ctx.restore();

  // core light in the chest
  ctx.save();
  ctx.shadowColor = '#5ff0ff';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#9ff8ff';
  ctx.beginPath();
  ctx.arc(
    pose.shoulder[0] * s + 2 * s,
    (pose.shoulder[1] + 14 + pose.bob) * s,
    3.2 * s,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  // front leg + arm
  limb(
    ctx,
    [pose.hip[0], pose.hip[1] + pose.bob],
    pose.legFront[0],
    pose.legFront[1],
    DARK,
    RIM,
    s,
  );
  limb(
    ctx,
    [pose.shoulder[0] + 2, pose.shoulder[1] + 4 + pose.bob],
    pose.armFront[0],
    pose.armFront[1],
    DARK,
    RIM,
    s,
  );

  // head + visor
  ctx.save();
  ctx.shadowColor = RIM;
  ctx.shadowBlur = 18;
  ctx.fillStyle = DARK;
  ctx.beginPath();
  ctx.arc(pose.headX * s, (pose.headY + pose.bob) * s, 12 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = RIM;
  ctx.lineWidth = 2.2 * s;
  ctx.stroke();
  ctx.restore();

  // visor
  ctx.save();
  ctx.shadowColor = '#ff2d6f';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = '#ff4d7f';
  ctx.lineWidth = 3.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(pose.headX * s + 1 * s, (pose.headY + pose.bob) * s, 8.4 * s, -0.95, 0.75);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawSlide(scene: Scene): void {
  const w = 340;
  const h = 190;
  const ctx = canvasFor(scene, 'shadow-slide', w, h);
  const s = 2.0;
  const baseY = h - 20;

  ctx.save();
  // Centre the crouched body in the canvas so the sprite origin lines up with
  // the collision box (content spans about -52..+46 units around this point).
  ctx.translate(w / 2 + 6, baseY - 26 * s);

  const DARK = '#070a16';
  const RIM = '#37e8ff';

  // trailing scarf
  ctx.save();
  ctx.shadowColor = '#ff2d6f';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ff2d6f';
  ctx.beginPath();
  ctx.moveTo(-4 * s, -6 * s);
  ctx.lineTo(-34 * s, -14 * s);
  ctx.lineTo(-52 * s, -2 * s);
  ctx.lineTo(-32 * s, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // back leg tucked under
  limb(ctx, [0, 0], [-8 * s, 14 * s], [-24 * s, 18 * s], DARK, '#1b6f8c', s);

  // body low and horizontal
  ctx.save();
  ctx.shadowColor = RIM;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.moveTo(-2 * s, -12 * s);
  ctx.quadraticCurveTo(16 * s, -16 * s, 30 * s, -8 * s);
  ctx.quadraticCurveTo(34 * s, 4 * s, 22 * s, 8 * s);
  ctx.lineTo(4 * s, 10 * s);
  ctx.quadraticCurveTo(-4 * s, 4 * s, -2 * s, -12 * s);
  ctx.closePath();
  ctx.fillStyle = DARK;
  ctx.fill();
  ctx.strokeStyle = RIM;
  ctx.lineWidth = 2.2 * s;
  ctx.stroke();
  ctx.restore();

  // front leg extended forward
  limb(ctx, [4 * s, 6 * s], [26 * s, 16 * s], [46 * s, 14 * s], DARK, RIM, s);

  // front arm braced on the ground
  limb(ctx, [22 * s, -2 * s], [34 * s, 14 * s], [30 * s, 30 * s], DARK, RIM, s);

  // head forward
  ctx.save();
  ctx.shadowColor = RIM;
  ctx.shadowBlur = 18;
  ctx.fillStyle = DARK;
  ctx.beginPath();
  ctx.arc(40 * s, -12 * s, 11 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = RIM;
  ctx.lineWidth = 2.2 * s;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = '#ff2d6f';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = '#ff4d7f';
  ctx.lineWidth = 3.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(42 * s, -12 * s, 7.6 * s, -1.0, 0.6);
  ctx.stroke();
  ctx.restore();

  // motion streaks
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = 'rgba(110,235,255,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-4 * s, -18 * s + i * 9 * s);
    ctx.lineTo(-40 * s, -18 * s + i * 9 * s);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
  finish(scene, 'shadow-slide');
}

function buildPlayer(scene: Scene): ArtKeys {
  const w = 240;
  const h = 300;
  const s = 2.3;

  RUN_POSES.forEach((pose, i) => {
    drawRunner(scene, `shadow-run-${i}`, pose, w, h, s);
  });

  drawRunner(scene, 'shadow-jump', JUMP_POSE, w, h, s);
  drawSlide(scene);
  drawRunner(scene, 'shadow-hit', JUMP_POSE, w, h, s);

  return {
    run: [0, 1, 2, 3].map((i) => `shadow-run-${i}`),
    jump: 'shadow-jump',
    slide: 'shadow-slide',
    hit: 'shadow-hit',
  };
}

/* ------------------------------------------------------------------ */

export function buildArt(scene: Scene): ArtKeys {
  buildSky(scene);
  buildSkyline(scene, 'skyline-far', {
    w: 1280,
    h: 420,
    minH: 90,
    maxH: 300,
    density: 0.25,
    seed: 7,
    windows: false,
  });
  buildSkyline(scene, 'skyline-mid', {
    w: 1280,
    h: 420,
    minH: 120,
    maxH: 330,
    density: 0.45,
    seed: 21,
    windows: true,
  });
  buildSkyline(scene, 'skyline-near', {
    w: 1280,
    h: 420,
    minH: 60,
    maxH: 200,
    density: 0.65,
    seed: 55,
    windows: true,
  });
  buildGround(scene);
  buildHazards(scene);
  buildPickups(scene);
  return buildPlayer(scene);
}
