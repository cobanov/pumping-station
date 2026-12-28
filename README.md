# Pumping Station

A first-person physics game in three.js, built around a gravity gun. See [docs/PLAN.md](docs/PLAN.md) for the milestones and file structure, and [CREDITS.md](CREDITS.md) for sources.

| Command | What it does |
| --- | --- |
| `npm run dev` | Game at http://localhost:5188 (`?webgl` forces the WebGL2 fallback) |
| `npm test` | Unit tests on the real physics |
| `npm run play` | Playwright plays the game and saves screenshots to `shots/` |
| `npm run build` | Type check and production build |

All gameplay numbers are in `src/config/tuning.ts`. Press P in the game to edit them live.
