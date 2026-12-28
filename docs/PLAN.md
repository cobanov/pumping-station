# Plan

A first-person physics game: one 10 to 15 minute level in an abandoned canal pumping station, built around a gravity gun, drawn with 2004-era techniques.

## Principles

- `src/sim` is the game. It has no DOM and no renderer, so the same code runs in the browser, in Vitest and under Playwright.
- The sim steps at a fixed 60 Hz and emits events (launch, impact, land). Rendering and audio only read state and events, and draw between the last two steps.
- Every gun, player and world number lives in `src/config/tuning.ts`, and the debug panel edits that object live.
- The baker (milestone 2) and the world shader import one shared file for the basis vectors and tangent frame, so they cannot drift apart.

## Milestones

1. **Gravity gun in a greybox room.** Player, gun, 30 props, debug views 6 and 7, unit tests. Stop for a playtest.
2. **Lighting in one small textured room.** Offline baker (4 lightmap layers, ambient cube probes), world shader, prop lighting, debug views 1 to 5. Stop for screenshots.
3. **World materials.** CC0 texture conversion script, detail textures, vertex blending, decals, 3D skybox, fog.
4. **The level.** Safe area, seesaw, floating barrels, power cell, drone arena, saw blades, explosive barrels, checkpoints, sound.
5. **Performance and polish.** 60 fps at 1080p on an integrated GPU, first load under 60 MB.

## File structure

```
index.html               page, menu, crosshair
CREDITS.md               every asset and library source
docs/PLAN.md             this file
src/
  main.ts                boot, frame loop, fixed-step accumulator
  input.ts               pointer lock, keys, edge detection
  config/tuning.ts       all constants (live-editable)
  config/surfaces.ts     friction, bounce and sound per surface
  sim/                   no DOM, no renderer
    sim.ts               owns the world, runs one tick, emits events
    physics.ts           Rapier wrapper: queries, contacts, hooks
    player.ts            Source-style movement
    gravityGun.ts        grab, pull, hold, launch, punt
    prop.ts              prop body, state, interpolation
  level/
    propCatalog.ts       prop types
    greybox.ts           milestone 1 room and prop placement
    station.ts           (M4) the level
  render/
    renderer.ts          WebGPURenderer, WebGL2 fallback, two passes
    worldView.ts         static brushes with planar UVs
    propView.ts          prop meshes
    gunView.ts           gun model and animation
    debugDraw.ts         colliders, gun target
    textures.ts          greybox textures drawn in code
    worldMaterial.ts     (M2) radiosity normal mapping, TSL
    propMaterial.ts      (M2) ambient cubes, TSL
    decals.ts, skybox.ts (M3)
  shared/rnmBasis.ts     (M2) basis and tangent frame, baker + shader
  audio/audio.ts         synthesized sound
  ui/                    debug panel, HUD, styles
tools/
  bake/                  (M2) lightmap and probe baker, worker_threads
  textures/              (M3) CC0 PBR to base + normal/mask converter
tests/
  unit/                  Vitest, real physics
  play/                  Playwright, real keyboard and mouse
```
