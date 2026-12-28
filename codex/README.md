# Counterflow

This is the Codex version. [Compare both games](../README.md) or run `npm run codex` from the repository root.

A first-person gravity-gun game for desktop browsers. Restore the canal pumping station, then clear the spillway. The full level opens by default. The original training hall is at `/?room=01` and the lighting bay is at `/?room=02`.

Run these commands inside `codex/` to work on this version independently.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

For offline play, run `npm run portable` and open `dist/Counterflow.html` in Chrome.

Click Start shift or press Enter to capture the mouse and start the audio. The 20 kg crate starts in your sights. Use the target on the shutter to practise a launch. The door releases on impact. Each subsequent area saves a checkpoint when you cross its threshold. A retry restores the props and health for that area. The browser remembers the checkpoint index and mute setting. If local storage is unavailable, both last until the tab closes.

| Input | Action |
| --- | --- |
| WASD and mouse | Move and look |
| Shift, Space, C or Ctrl | Sprint, jump, crouch |
| Right click | Grab a nearby prop or release it |
| Hold right | Pull a distant prop until it locks |
| Left click | Launch the held prop or punt an object in reach |
| R | Reload the current checkpoint or reset a test bay |
| Shift + R | Start the full level again |
| Esc, Enter | Pause and release the mouse, start or resume |
| M | Toggle sound |
| H | Controls |
| T | Edit tuning values, then resume to try them |
| F2, F3 | Show physics colliders, toggle diagnostics with fps, resolution and gun error |

The sight turns gold when a target is available and blue while holding. The tool display shows kilograms and the current action. Tuning changes survive a room reset and clear on reload. Append `?webgl` to the URL to force the WebGL2 backend.

## Canal station

The route is designed for a first playthrough of about 10–15 minutes. The automated route uses fixed-step input replays and cannot measure a new player's discovery time.

<details>
<summary>Solutions and combat tips</summary>

1. Grab the wooden crate. Aim a little above the centre of the rings and launch it. Walk through the shutter.
2. Load three 32 kg blocks close to the striped edge of the seesaw. A block near the fulcrum produces less torque. Once the pawl catches, jump over the load and walk up.
3. Take the blue drums to the striped quay edge. Drop three into the water between the posts. The intake guides each submerged drum under the lift. Wait for the access bridge to rise. Falling into the basin returns you to the quay.
4. Find the cell on the right. Keep it close to eye level through the two turns, then hold it against the matching socket beside the door.
5. Dodge after the red sight locks. Launch props at the hovering drones. A saw blade can disable an armoured drone in one hit. Blades stick in timber and can be pulled out. Red drums explode on hard impacts and can ignite nearby drums. Stay clear of the blast. Pass the last shutter after the third wave.

</details>

The room plan and moving hardware live in `src/station/`. The layout shares its geometry with the offline baker. `mission.ts` integrates ramp torque, guides and buoyancy at 60 Hz, and manages checkpoints and gates. `arena.ts` resolves attack rays, swept projectile hits, blast chains and timber attachments. `scenery.ts` renders the mechanisms, water and combat effects. The sounds in `src/audio.ts` use Web Audio and run offline.

## Bay 02 and the canal apron

Visit `/?room=02` on the dev server or open `dist/Counterflow-Canal.html` after a portable build. Press **V** to hide the interface and tool. Add `&clean` to the dev URL for that view on load. The room stays paused at the comparison camera until you click. The gravity tool works in both rooms.

| Key | Lighting view |
| --- | --- |
| 1 | Textured room with radiosity normal mapping and local reflections |
| 2 | Flat irradiance only, with untextured probe shading on props |
| 3 | Tangent normal forced to (0, 0, 1), keeping albedo, mask and reflections |
| 4 / 5 / 6 | Individual directional lightmap layers |
| 7 / 8 | Ambient probe grid / local reflection captures |
| 9 / 0 | Vertex alpha on the apron / toggle projected decals |

Mode 2 uses a 0.38 display multiplier to keep the sunlit floor legible. It leaves luminous fixtures and windows visible. The other two comparison views share exposure. Look at the floor joints and pipe reflections when switching between 1 and 3.

The baker uses Node 26, `worker_threads` on all available cores and a triangle BVH. Run `npm run bake` to regenerate `src/lab/bay.bin` after editing the layout or material colors. The default spacing is 20 cm, with 10 cm charts where shadows matter. It samples sun, sky, area and point lighting, then transfers four diffuse bounces with 256 hemisphere rays per luxel. Neighboring floor sections exchange border samples. The gzip-compressed binary stores four tightly packed 1024 × 1061 RGBA16F layers followed by 25 × 11 × 146 ambient cubes, six RGB16F samples per cube. The lightmap has two texels of padding and no mipmaps.

The baker and TSL shader use the same tangent frames. Eight cube cameras capture the static geometry at startup. Dynamic props use trilinear probe interpolation, temporal smoothing and four local half-Lambert lights. The soft projected prop shadows affect only horizontal static receivers. The rear opening now leads to the canal. From the original spawn, turn around and walk outside.

## Milestone 3 material workflow

Open `/?room=02&view=canal` for the skyline. Use `view=wall` for the posters or `view=ground` for the mud and gravel. Append `&clean` for a clear camera. Visit `/?room=01` for the training room.

- The converted files and the HDR sky are checked in. Runtime never requests third-party URLs. Run `npm run textures -- --download` to fetch the four CC0 sets again. Alternatively use `npm run textures -- --input PATH` with local files named `ID_diff_1k.jpg`, `ID_ao_1k.jpg`, `ID_nor_gl_1k.jpg` and `ID_rough_1k.jpg`.
- Add `--set ID --size 1024 --output PATH` to prepare one additional set without replacing the game materials. Default output is 512 px. The converter applies AO, edge grime, color gain and 20% desaturation. It renormalizes tangent normals and stores inverse roughness in alpha. Use the manifest to keep the baker in sync with the converted colors.
- Rebuild lighting with `npm run bake` after changing materials or geometry. TSL blends the base, normal and specular mask using the mesh color attribute’s alpha. In mode 9, black is mud and white is gravel. Detail is tiled 8× and multiplied into linear albedo at twice its intensity.
- Projectors clip to receiving brush faces and reuse the chart UVs for lighting. Hard prop collisions can leave up to 48 transient marks. Reset clears these. The sky is a separate 1/16-scale scene with its own camera, fog and static reflection capture. The distant barge, canal and industrial buildings are scenery. The apron ends at the guardrail.

## Measuring performance

Run each benchmark separately in Chrome with hardware acceleration available. Each run starts a temporary local HTTP server for the production build. Results include the asset list, frame intervals, adapter and canvas resolution.

```sh
npm run portable
RESULTS=test-results/gpu npm run bench
RESULTS=test-results/gl npm run bench -- --gl
RESULTS=test-results/combat SECONDS_PER_ROOM=30 npm run bench -- spillway
RESULTS=test-results/uncapped npm run bench -- --uncapped
```

The default captures eight seconds per area after two seconds of warmup at 1920 × 1080. Playwright drives normal controls and checks the active renderer. WebGPU runs also count canvas acquisitions and wait for final queue completion. Use the capped frame intervals for pacing and the uncapped `drainedFps` for comparing throughput on the same machine. The benchmark checks a 60,000,000-byte budget for the HTTP transfer, decoded response bodies and the self-contained HTML separately.

The web build loads the bake, sky and material maps as individual assets in parallel. Serve the build with gzip enabled to reproduce the transfer measurements. The portable build embeds those assets as data URLs. Rendering skips geometry beyond closed bulkheads, batches decals within rooms, reuses lighting for stationary props and prepares combat effects before play.

## Verification

- `npm run test:station` runs Playwright on WebGPU and WebGL2 against the dev server. It checks aiming, launch, movement, sound and checkpoint controls, then replays inputs across the whole level. `npm run station` captures the offline game and solved puzzle views after a portable build with Vite running.
- `npm test` runs physics, lighting, projection and texture tests in Node.
- `npm run build` type-checks and builds the production site.
- `npm run portable` also writes the standalone game as `Counterflow.html` and a canal test build with license notices under `dist/`.
- With the dev server on port 5173, run `npm run test:browser` and `npm run test:browser -- --gl` for Playwright. The browser tests use Google Chrome. Override the channel with `CHROME_CHANNEL` or the dev URL with `URL`. Screenshots go to `test-results/`.
- After a portable build, `node tests/portable.mjs` checks the local file with network access disabled.

- With the dev server on port 5173, `npm run test:lighting` checks the flat-normal GPU output and carries the crate through a lighting change on both backends. `npm run compare` writes three 1920 × 1080 screenshots under `test-results/`.

- `npm run test:canal` checks both renderers for marks, reset, the doorway and skybox parallax. `npm run canal` captures the four room views plus the vertex-alpha diagnostic.

## Implementation

One world unit is one metre. Rapier advances at 60 Hz with interpolated camera and prop transforms. The tool drives dynamic bodies with capped linear and angular velocities. Sweeping the held shape clips inward motion at walls while preserving lateral motion. Contact reduces angular correction. The unclipped target drives the release error test. Collision filtering separates player and held prop until the shapes clear.

Pump Hall 01 retains the original greybox geometry and temporary direct lighting. Lighting Bay 02 is independent of that setup. See [the plan](PLAN.md) and [credits](CREDITS.md).
