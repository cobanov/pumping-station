import type { Vec3 } from '../../src/shared/rnm.ts';
import type { WorldMaterialId } from '../../src/shared/room.ts';
import { clamp, fbm, step } from '../../src/shared/noise.ts';

/** One CC0 set, repeated `repeat` times across the 3.25 m tile. */
export interface Layer {
  source: string;
  repeat: number;
  /** Turn the source a quarter so its boards or ribs run the other way. */
  turn?: boolean;
  /** 0 keeps the color, 1 makes it grey. */
  desaturate: number;
  /** Multiplies the color, sRGB. */
  tint: Vec3;
  /** Strength of the source normal map. */
  bump: number;
  /** Specular mask = scale * (1 - roughness) ^ power. */
  spec: { scale: number; power: number };
}

export interface Recipe {
  size: 512 | 1024;
  top: Layer;
  /** Second layer shown where `reveal` is 1, such as plaster under paint. The top layer gets a raised lip there. */
  under?: Layer;
  reveal?: (u: number, v: number) => number;
  /** Baked ambient occlusion strength. */
  ao: number;
  /** Dirt gathered in recesses and along edges: strength and color. */
  grime: { amount: number; color: Vec3 };
  /** Broad stains and damp. Returns a color multiplier and an added specular mask. */
  weather?: (u: number, v: number) => { shade: number; wet: number };
}

const GREY: Vec3 = [1, 1, 1];
const DIRT: Vec3 = [0.2, 0.2, 0.165];

/** Damp patches: darker, smoother and shinier. */
const damp = (seed: number, from: number, wet: number, dark: number, cells = 3, soft = 0.12) => (u: number, v: number) => {
  const d = step(from, from + soft, fbm(u, v, cells, 5, seed));
  return { shade: 1 - d * dark, wet: d * wet };
};
/** Vertical runs below ledges, for walls. */
const runs = (seed: number, amount: number) => (u: number, v: number) => {
  const r = step(0.52, 0.85, fbm(u, v, 24, 3, seed, 0.1)) * step(0.35, 0.65, fbm(u, v, 4, 3, seed + 9));
  return { shade: (1 - r * amount) * (0.88 + 0.24 * fbm(u, v, 3, 4, seed + 20)), wet: 0 };
};
const flakes = (cells: number, seed: number, from: number, soft: number) => (u: number, v: number) =>
  clamp(step(from, from + soft, fbm(u, v, cells, 5, seed)));

const layer = (source: string, repeat: number, o: Partial<Layer> = {}): Layer => ({
  source, repeat, desaturate: 0.2, tint: GREY, bump: 1, spec: { scale: 0.5, power: 1.5 }, ...o,
});

export const RECIPES: Record<WorldMaterialId, Recipe> = {
  brick: {
    size: 1024, ao: 0.9, grime: { amount: 0.6, color: DIRT }, weather: runs(300, 0.3),
    top: layer('factory_brick', 2, { desaturate: 0.45, tint: [0.84, 0.78, 0.72], spec: { scale: 0.45, power: 1.4 } }),
  },
  plaster: {
    size: 512, ao: 0.8, grime: { amount: 0.35, color: DIRT }, weather: runs(320, 0.24),
    top: layer('painted_plaster_wall', 2, { desaturate: 0.85, tint: [0.85, 0.9, 0.79], spec: { scale: 0.7, power: 1.2 } }),
    under: layer('plastered_wall_04', 1, { desaturate: 0.6, tint: [0.92, 0.88, 0.79], bump: 1.8, spec: { scale: 0.15, power: 1.5 } }),
    reveal: flakes(6, 40, 0.585, 0.012),
  },
  floor: {
    size: 1024, ao: 0.8, grime: { amount: 0.4, color: DIRT }, weather: damp(77, 0.5, 0.75, 0.42),
    top: layer('concrete_floor_worn_001', 1, { tint: [1.52, 1.52, 1.4], bump: 1.2, spec: { scale: 0.3, power: 1.4 } }),
  },
  ceiling: {
    size: 512, ao: 0.8, grime: { amount: 0.5, color: DIRT }, weather: damp(88, 0.4, 0.02, 0.3, 4, 0.4),
    top: layer('plastered_wall_04', 1, { desaturate: 0.4, tint: [0.86, 0.86, 0.79], bump: 1.5, spec: { scale: 0.12, power: 1.5 } }),
  },
  concrete: {
    size: 512, ao: 0.9, grime: { amount: 0.5, color: DIRT }, weather: runs(340, 0.4),
    top: layer('concrete_wall_008', 1, { desaturate: 0.72, tint: [0.84, 0.87, 0.84], bump: 1.3, spec: { scale: 0.25, power: 1.6 } }),
  },
  plate: {
    size: 1024, ao: 0.9, grime: { amount: 0.5, color: [0.17, 0.15, 0.12] }, weather: damp(92, 0.5, 0.3, 0.2, 5),
    top: layer('metal_plate', 5, { desaturate: 0.7, tint: [2.5, 2.55, 2.5], bump: 1.1, spec: { scale: 1.3, power: 1.1 } }),
  },
  planks: {
    size: 1024, ao: 0.9, grime: { amount: 0.5, color: [0.15, 0.13, 0.1] }, weather: damp(112, 0.52, 0.16, 0.25, 4),
    top: layer('weathered_brown_planks', 2, { desaturate: 0.3, tint: [1.18, 1.14, 1.04], bump: 1.2, spec: { scale: 0.35, power: 1.4 } }),
  },
  trim: {
    size: 512, ao: 0.8, grime: { amount: 0.4, color: DIRT },
    top: layer('green_metal_rust', 3, { desaturate: 0.5, tint: [1.08, 1.1, 1.05], spec: { scale: 0.8, power: 1.2 } }),
    under: layer('rusty_metal_02', 3, { desaturate: 0.42, tint: [0.6, 0.5, 0.42], bump: 1.4, spec: { scale: 0.1, power: 1.5 } }),
    reveal: flakes(20, 120, 0.61, 0.03),
  },
  corrugated: {
    size: 512, ao: 0.9, grime: { amount: 0.4, color: DIRT }, weather: runs(360, 0.3),
    top: layer('corrugated_iron_02', 1, { desaturate: 0.35, tint: [1.45, 1.48, 1.42], bump: 1.4, spec: { scale: 0.9, power: 1.3 } }),
    under: layer('rusty_metal_02', 3, { desaturate: 0.4, tint: [0.58, 0.47, 0.4], bump: 1, spec: { scale: 0.1, power: 1.5 } }),
    reveal: (u, v) => 0.85 * step(0.52, 0.66, fbm(u, v, 9, 5, 130, 0.35)),
  },
  mud: {
    size: 512, ao: 0.9, grime: { amount: 0.2, color: DIRT }, weather: damp(140, 0.48, 0.55, 0.35, 4),
    top: layer('brown_mud_03', 2, { desaturate: 0.45, tint: [1.02, 1.02, 0.97], spec: { scale: 0.4, power: 1.5 } }),
  },
  gravel: {
    size: 512, ao: 0.9, grime: { amount: 0.3, color: DIRT },
    top: layer('gravel_concrete_03', 2, { desaturate: 0.35, tint: [1.15, 1.15, 1.06], spec: { scale: 0.25, power: 1.5 } }),
  },
  cobble: {
    size: 1024, ao: 1, grime: { amount: 0.55, color: DIRT }, weather: damp(150, 0.5, 0.35, 0.28),
    top: layer('cobblestone_floor_08', 2, { desaturate: 0.55, tint: [0.95, 0.96, 0.91], spec: { scale: 0.6, power: 1.3 } }),
  },
};
