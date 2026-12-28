# Plan

A first-person physics game: one 10 to 15 minute level in an abandoned canal pumping station, built around a gravity gun, drawn with 2004-era techniques.

## Principles

- `src/sim` is the game. It has no DOM and no renderer, so the same code runs in the browser, in Vitest and under Playwright.
- The sim steps at a fixed 60 Hz and emits events (launch, impact, land). Rendering and audio only read state and events, and draw between the last two steps.
- Every gun, player and world number lives in `src/config/tuning.ts`, and the debug panel edits that object live.
- The baker and the world shader import one shared file for the basis vectors and tangent frame, so they cannot drift apart.

## Milestones

1. **Gravity gun in a greybox room.** Player, gun, 30 props, debug views 6 and 7, unit tests. Stop for a playtest.
2. **Lighting in one small textured room.** Offline baker (4 lightmap layers, ambient cube probes), world shader, prop lighting, debug views 1 to 5. Stop for screenshots.
3. **World materials.** CC0 texture conversion script, detail textures, vertex blending, decals, 3D skybox, fog.
4. **The level.** Safe area, seesaw, floating barrels, power cell, drone arena, saw blades, explosive barrels, checkpoints, sound.
5. **Performance and polish.** 60 fps at 1080p on an integrated GPU, first load under 60 MB.

## Performance

Measured with `npm run bench` on an Apple M4 (integrated GPU) at 1920x1080, production build, frames drawn back to back without waiting for the display. Six places in the level, worst one listed.

| | Before milestone 5 | After |
| --- | --- | --- |
| GPU, WebGPU | 5.4 ms | 2.9 ms |
| GPU, WebGL2 | 13.0 ms | 5.1 ms |
| Draw calls | 443 | 221 |
| First load | 39.2 MB | 30.7 MB |

60 fps allows 16.7 ms. No weaker GPU has been measured. There the internal resolution drops in steps, down to 55% of the width and height, until frames arrive in time. If that does not help, for example under a 30 fps battery saver, it returns to full resolution. The menu can fix it at 100%, 75% or 50%.

- The skybox, world and gun share one 4x MSAA target that is converted to the canvas once. Drawing each pass to the canvas made three.js resolve and convert the full screen up to five times per frame.
- Props, the gun and level parts are one mesh per material, and copies of a prop share their geometry.
- Lightmaps are stored gzipped and unpacked in the browser.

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
    water.ts             buoyancy and drag
    blades.ts            saw blades that stick in wood and cut drones
    drones.ts            flying, aiming, shooting, breaking
    levelLogic.ts        doors, strike plates, sockets, waves, checkpoints, hints
  level/
    propCatalog.ts       prop types
    greybox.ts           milestone 1 room and prop placement
    lightingRoom.ts      milestone 2 room, as data the baker can read
    yard.ts              milestone 3 outdoor room
    rooms.ts             rooms the baker and game know by name
    loadRoom.ts          colliders and props for a data room
    station.ts           the level: brushes, lights, puzzles, checkpoints
    carve.ts             cuts doorways and windows out of a wall
  render/
    renderer.ts          WebGPURenderer, WebGL2 fallback, all passes into one MSAA target
    autoScale.ts         lowers the internal resolution when the GPU cannot keep up
    mergeParts.ts        joins model parts into one mesh per material
    worldView.ts         static brushes with planar UVs
    propView.ts          prop meshes
    gunView.ts           gun model and animation
    debugDraw.ts         colliders, gun target
    textures.ts          greybox textures drawn in code
    litStage.ts          draws a baked room: meshes, cubemaps, debug views 1 to 5
    worldMaterial.ts     radiosity normal mapping, TSL
    propLight.ts         probe blending, smoothing, 4 strongest lights
    propMaterial.ts      ambient cube and half-Lambert, TSL
    blobShadows.ts       one soft projected shadow per prop
    decalView.ts         projected decals: lit, or multiplied over the wall
    levelView.ts         doors, strike plates, sockets, drone shots
    waterView.ts         murky water with ripples and reflections
    effects.ts           sparks, smoke, fire, splashes, burn marks
    skybox.ts            canal and far bank at 1/16 scale, drawn first
  shared/                used by the baker and the game
    rnm.ts               basis vectors and tangent frame
    faces.ts             brush faces and lightmap layout
    probes.ts            ambient cube lookup
    decals.ts            clips a decal box against wall faces
    ground.ts            vertex alpha for blended ground
    noise.ts             tileable noise
    room.ts              room data types
    level.ts             puzzle, checkpoint and wave data types
  audio/audio.ts         synthesized sound
  ui/                    debug panel, HUD, saved settings, styles
tools/
  bench.mjs              first load size and frame cost of the production build
  bake/                  lightmap and probe baker, worker_threads
  textures/              CC0 download, PBR to base + normal/mask converter, decal painter
public/
  textures/, baked/      generated by the tools, checked in
tests/
  unit/                  Vitest, real physics
  play/                  Playwright, real keyboard and mouse
```
