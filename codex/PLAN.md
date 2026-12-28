# Counterflow

Work one milestone at a time. Commit each milestone. Pause for playtesting after step 1 and for visual review after step 2.

1. Build the pump station training bay, player controller, dynamic gravity tool, 30 practice props and tuning panel. Check physics and play with Playwright.
2. Validate the offline radiosity baker, shared tangent frame, static shader and probe lighting in a test room. Compare normal, lightmap-only and flat-normal views.
3. Add texture conversion, vertex blending, decals and skyline.
4. Build the canal route with the seesaw, flotation and power puzzles, then the drone arena. Add checkpoints and environment audio.
5. Profile 1080p performance and initial transfer size, aiming for 60 fps on integrated graphics and under 60 MB.

## First build

    index.html          Game surface and controls
    src/main.ts         Input, fixed clock and presentation
    src/tuning.ts       Live tuning values and units
    src/physics/        Rapier scene, character, traces and gravity tool
    src/view/           Greybox, prop meshes, first-person tool and HUD
    src/audio.ts        Synthesized effects
    tests/              Simulation and browser checks
    CREDITS.md          Art, audio and software provenance
