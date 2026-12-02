# Shadow Runner: Neon Escape

A fast, neon-soaked 2D endless runner that runs entirely in the browser.
Sprint through the dystopian megacity NEXUS-9, jump the gaps, slide the laser
grid and stay one step ahead of ORION's drones.

**Play it:** <https://poketubeadventures-dot.github.io/shadow-runner-neon-escape/>

No install, no download, no external services — the whole game is a small
Phaser 3 + Vite + TypeScript bundle with bundled character art, procedurally
drawn environments and synthesised audio.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Jump | `Space`, `↑`, `W` | Tap, or hit **JUMP** |
| Slide | `↓`, `S` | Swipe down, or hit **SLIDE** |
| Pause | `P`, `Esc` | Pause button |

The runner moves automatically. A short tap is a jump; a downward drag is a
slide. Jump input is buffered and has coyote time, so it feels responsive
rather than twitchy.

## Features

- One continuous run across four districts and six threat stages, from
  **Initiation** to **Maximum Threat**.
- Four hazard types — spikes, crates, laser barriers and drone bolts — arranged
  into 21 hand-authored patterns that are proven solvable at every speed.
- Fragment pickups, a one-hit shield power-up, near-miss bonuses, combos and a
  distance multiplier.
- Score, distance, local best score and a persistent fragment wallet.
- Four permanent upgrades: shield duration, fragment magnet, boost, fragment
  yield.
- A **CHARACTER** screen showing the original artwork, plus a character avatar
  on the main menu.
- Pause / resume, retry, settings (music, SFX, screen shake, particles) and a
  how-to-play panel.
- Fully responsive: 16:9 playfield with a full-screen menu layer, safe-area
  aware, touch controls on coarse pointers, and a portrait rotate hint.
- Accessibility touches: reduced-motion support, keyboard-only navigation and
  no flashing full-screen effects.

## Tech

- **Phaser 3** for the game loop and rendering (Canvas 2D fallback built in).
- **Vite** for the dev server and production build.
- **TypeScript** in strict mode.
- Environment art, hazards and effects are generated at boot with the Canvas
  API; all audio is synthesised with Web Audio. The character ships as a small
  set of bundled PNGs. There are no CDN calls and no external fonts, which
  keeps the initial download well below portal limits.

## Develop

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm build      # type-check + production build into dist/
pnpm preview    # serve the production build
```

Force a renderer for debugging:

```
http://localhost:5173/?renderer=canvas
http://localhost:5173/?renderer=webgl
```

## Verification

Pattern fairness is proved numerically time-to-time, not guessed:

```bash
node tools/verify-patterns.ts
```

It checks every pattern at every stage speed, reports the worst-case travel
gap and confirms the tightest input window stays above a minimum slack, then
prints a pass/fail summary. Current result: **21 patterns × 8 speeds, PASS**.

## Custom character art

The game ships with the runner artwork in
[`src/assets/char/`](src/assets/char/README.md). To swap in your own character,
drop PNGs into that folder using the documented names and sizes. Files are
bundled at build time. If only `shadow-run.png` is supplied, it is reused for
the jump and hit poses so the character never pops back to procedural art
mid-run; a missing slide pose falls back the same way.

## Deploy

Pushing to `main` builds the game and deploys it to GitHub Pages via
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). The build uses
relative paths (`base: './'`), so it also works when zipped for itch.io or a
game portal.

## Project layout

```
src/
  main.ts              Phaser boot + renderer selection
  ui.ts                DOM screen wiring (menu, HUD, pause, results, upgrades)
  styles.css           neon theme + responsive layout
  game/
    config.ts          tuning, stages, districts, upgrades, scoring
    patterns.ts        21 authored obstacle patterns (seconds-based)
    Player.ts          manual delta-time runner physics
    art.ts             procedural textures
    audio.ts           Web Audio synth music + SFX
    save.ts            localStorage persistence
    portal.ts          portal SDK hooks (no-op by default)
    events.ts          typed event bus
  scenes/              BootScene, MenuScene, GameScene
tools/
  verify-patterns.ts   fairness / spacing / economy verifier
```

## License

MIT — see [LICENSE](LICENSE).
