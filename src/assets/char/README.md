# Custom character art (optional)

Drop your character PNGs in this folder and the game will bundle and use them
instead of the built-in procedural runner. If a file is missing, the game keeps
the procedural art for that pose — nothing breaks, and no request is made.

| File | Used for | Recommended size |
| --- | --- | --- |
| `shadow-run.png` | Idle / single running pose | 256 × 512, transparent background |
| `shadow-run-sheet.png` | 4-frame run cycle (horizontal, equal frames) | 1024 × 512 (4 × 256) |
| `shadow-jump.png` | Jump / airborne pose | 256 × 512 |
| `shadow-slide.png` | Slide pose | 512 × 256 |
| `shadow-hit.png` | Death / hit pose | 256 × 512 |
| `shadow-portrait.png` | Character-screen showcase (not animated) | 441 × 577 |
| `shadow-avatar.png` | Small round avatar in the menu button | 348 × 348 |

Notes:

- PNG with alpha only. The character is drawn with its **feet at the ground
  line**, so keep transparent padding modest and consistent across poses.
- If `shadow-run-sheet.png` exists it wins over `shadow-run.png`.
- Use the same body scale in every pose so the character does not pop between
  run, jump and slide.
- Keep the exact file names above. Vite picks the files up at build time, so
  rebuild (or push — CI rebuilds) after adding them.
- The game scales the art to a ~149 × 186 px footprint; higher resolution is
  fine and looks sharper on retina screens.
