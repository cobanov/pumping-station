# Counterflow credits

## Artwork, game design and sounds

- The supplied gameplay brief defines the gravity tool behavior, numerical parameters and training goals.
- The CF-6 lifting tool, its display, moving arms, pump hall, practice props, targets, labels, interface mark and floor pattern were made for this project. Geometry uses primitives and curves. The floor and signs use generated canvas artwork. The interface uses local system fonts.
- All gun sounds and collisions were synthesized for this project using Web Audio oscillators, generated noise, filters and envelopes. No sampled audio or music.
- The original training bay uses only project-made art and audio. No reference game files, engine SDK code or sampled sound recordings were used.

## Runtime libraries and implementation references

- [Three.js](https://github.com/mrdoob/three.js) and its geometry helpers, MIT. See [WebGPURenderer](https://threejs.org/docs/pages/WebGPURenderer.html), [Lambert node material](https://threejs.org/docs/pages/MeshLambertNodeMaterial.html) and [TSL](https://github.com/mrdoob/three.js/wiki/Three.js-Shading-Language).
- [Rapier 3D compat](https://github.com/dimforge/rapier.js), Apache-2.0. See [world queries](https://rapier.rs/javascript3d/classes/World.html), [character controller](https://rapier.rs/docs/user_guides/javascript/character_controller/) and [CCD](https://rapier.rs/docs/user_guides/javascript/rigid_body_ccd/).
- Development uses [Vite](https://vite.dev), [TypeScript](https://www.typescriptlang.org), [tsx](https://tsx.is), [Prettier](https://prettier.io), [Playwright](https://playwright.dev) and Node.js. Exact versions are recorded in package-lock.json.
- The portable build includes both runtime license texts.

## Lighting Bay 02, Milestone 2

- Original procedural tile, block, painted metal, concrete, shutter and corrosion textures were generated from height fields in `src/lab/textures.ts`. The room, lettering, lights and materials were authored in code. The baked lighting file and three reflection captures use that room.
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) 0.10.1, MIT, supplies offline ray traversal. The baker uses Node.js worker threads.
- Rendering references include the Three.js documentation for [array textures](https://threejs.org/docs/pages/DataArrayTexture.html), [texture nodes](https://threejs.org/docs/pages/TextureNode.html), and [cube captures](https://threejs.org/docs/pages/CubeCamera.html). The tangent basis, blending equation, ambient cube weighting and physical measurements came from the supplied brief.

## Canal apron, Milestone 3

All five external visual sources come from [Poly Haven under CC0](https://polyhaven.com/license).

| Source | Author | Use |
| --- | --- | --- |
| [Gravelly Sand](https://polyhaven.com/a/gravelly_sand) | Dario Barresi | Gravel, vertex alpha 1 |
| [Mud Forest](https://polyhaven.com/a/mud_forest) | eye-candy.xyz | Mud, vertex alpha 0 |
| [Concrete Wall 004](https://polyhaven.com/a/concrete_wall_004) | Charlotte Baglioni and Dario Barresi | Concrete walls and beams |
| [Rusty Metal 02](https://polyhaven.com/a/rusty_metal_02) | Rob Tuytel | Painted pipes and risers |
| [Kloofendal Overcast (Pure Sky)](https://polyhaven.com/a/kloofendal_overcast_puresky) | Greg Zaal | 2K HDR cloud layer behind the miniature |

The PBR inputs are converted offline with [Sharp](https://sharp.pixelplumbing.com/) using `scripts/materials.mjs`. The manifest records input file checksums and color adjustments. The detail map, vertex weights, projected marks, two illustrated posters, architecture, cranes, industrial skyline, barge and water shader were created for this project. The sky texture supplies clouds only.

## Canal station, Milestone 4

- The station architecture, tipping deck, water lift, barriers, switchgear, cell, blades, fuel drums, targets, armoured and unarmoured drones, signs and particles were created for Counterflow using Three.js geometry, canvas artwork and the existing credited materials.
- The pool uses generated ripples and a local reflection capture. The launch, impact, footstep, machinery, wind, water, electrical, drone, alarm and explosion effects use original Web Audio synthesis. There are no additional samples or external downloads.

## Final pass, Milestone 5

- The shift menu, objective and health displays, wayfinding signs, valve and gauge models, and smoke artwork were created for Counterflow with HTML, CSS, Three.js geometry and generated canvas textures. All material and sky sources are credited above.
