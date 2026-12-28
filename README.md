# Pumping Station · Claude & Codex

Two independent takes on the same game brief. Use a gravity gun to move heavy objects, solve physics puzzles and fight drones in an abandoned canal pumping station. Both games run in the browser with Three.js and Rapier.

| [Claude · Pumping Station](claude/README.md) | [Codex · Counterflow](codex/README.md) |
| :---: | :---: |
| [![Claude’s opening yard with a wall target and wooden crates](docs/claude.jpg)](docs/claude.jpg) | [![Codex’s induction hall with a 20 kg crate and shutter target](docs/codex.jpg)](docs/codex.jpg) |
| `npm run claude` | `npm run codex` |
| [Open port 5188](http://127.0.0.1:5188/) | [Open port 5189](http://127.0.0.1:5189/) |

## Play locally

Use Node.js 24 or 26 with npm, a desktop browser and a mouse. Run these commands in a terminal.

```sh
git clone https://github.com/cobanov/pumping-station.git
cd pumping-station
npm run compare
```

To play just one version, replace the last command with `npm run claude` or `npm run codex`. The first run installs each selected game's dependencies from its own lockfile. The lighting and textures are already included.

Open [Claude](http://127.0.0.1:5188/) or [Codex](http://127.0.0.1:5189/) once the server is ready. Click **Click to play** in Claude or **Start shift** in Codex. Keep the terminal open while you play. **Ctrl+C** stops the servers.

## Compare the games

Open both links in separate tabs. In each opening area, grab a wooden crate and launch it at the red target. Try pulling a distant object, carrying it against a wall and launching objects of different weights. Press **Esc** to release the mouse before switching tabs. Each game saves its own checkpoints.

For a visual comparison, use the same window size and set Claude’s resolution to **Full** in its start menu. Both versions support WebGPU and a WebGL2 fallback. To try WebGL2 directly, open [Claude with WebGL2](http://127.0.0.1:5188/?webgl) and [Codex with WebGL2](http://127.0.0.1:5189/?webgl).

## Controls

| Action | Both games |
| --- | --- |
| Move and look | WASD and mouse |
| Sprint, jump, crouch | Shift, Space, Ctrl or C |
| Pull and grab | Hold right mouse |
| Drop | Right click while holding |
| Launch or punt | Left click |
| Retry checkpoint | R |
| Release mouse | Esc |

## Development

Each folder is a standalone project with its own sources, assets, tests and build scripts. To work on either version directly, run `npm ci` inside its folder, then `npm run dev`, `npm test` or `npm run build`. Run the versions separately when benchmarking.

| Version | Guide | Implementation | Credits |
| --- | --- | --- | --- |
| Claude | [Run and build](claude/README.md) | [Plan](claude/docs/PLAN.md) · [Source](claude/src/) | [Assets and libraries](claude/CREDITS.md) |
| Codex | [Run and build](codex/README.md) | [Plan](codex/PLAN.md) · [Source](codex/src/) | [Assets and libraries](codex/CREDITS.md) |

[MIT license](LICENSE)
