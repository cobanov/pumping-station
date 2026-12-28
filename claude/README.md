# Pumping Station

This is the Claude version. [Compare both games](../README.md) or run `npm run claude` from the repository root.

For the commands below, start in `claude/` and run `npm ci` once. The baked lighting and converted textures are included.

A first-person physics game in three.js, built around a gravity gun. See [docs/PLAN.md](docs/PLAN.md) for the milestones and file structure, and [CREDITS.md](CREDITS.md) for sources.

| Command | What it does |
| --- | --- |
| `npm run dev` | Game at http://localhost:5188 (`?webgl` forces the WebGL2 fallback) |
| `npm run bake station` | Bake light for a room: `station`, `yard` or `lighting`. The full level takes about 7 minutes on 10 cores, the small rooms about 20 s. Add `-- --fast` for a draft in under a minute |
| `npm run textures` | Download the CC0 originals to `assets-src/`, convert them and paint the decals. Needs ImageMagick. Bake again afterwards |
| `npm test` | Unit tests on the real physics |
| `npm run play` | Playwright plays the game and saves screenshots to `shots/` |
| `npm run bench` | Build, then measure the first load and the frame cost on both backends |
| `npm run build` | Type check and production build |

All gameplay numbers are in `src/config/tuning.ts`. Press P in the game to edit them live.

The game opens the full level, `station`. Your checkpoint is saved in the browser, and R goes back to it. `?checkpoint=0` to `?checkpoint=5` start at the yard, pump hall, basin, cell room, workshop or arena. The smaller test rooms are `?room=yard`, `?room=lighting` and `?room=greybox`.

Changing the brushes or lights in `src/level/` makes the baked light stale, and the game says so until you bake again.

## License

[MIT](../LICENSE). The Poly Haven source textures are CC0 and are listed in [CREDITS.md](CREDITS.md).
