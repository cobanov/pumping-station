import type { Vec3 } from '../../src/shared/rnm.ts';

/** CC0 texture sets from polyhaven.com that the converter reads. Keep CREDITS.md in step with this list. */
export interface Source {
  /** Real-world width of the tile in meters. */
  meters: number;
  authors: string;
  /** Multiplies the base color after desaturation. */
  tint?: Vec3;
}

export const SOURCES: Record<string, Source> = {
  factory_brick: { meters: 1.5, authors: 'Rob Tuytel' },
  painted_plaster_wall: { meters: 2, authors: 'Amal Kumar' },
  plastered_wall_04: { meters: 3.2, authors: 'Rob Tuytel' },
  concrete_floor_worn_001: { meters: 3, authors: 'Dimitrios Savva, Rico Cilliers' },
  concrete_wall_008: { meters: 2.7, authors: 'Dario Barresi, Charlotte Baglioni' },
  metal_plate: { meters: 0.5, authors: 'Rob Tuytel' },
  green_metal_rust: { meters: 1, authors: 'Rob Tuytel' },
  rusty_metal_02: { meters: 1, authors: 'Rob Tuytel' },
  corrugated_iron_02: { meters: 2.7, authors: 'Jenelle van Heerden, Sergej Majboroda' },
  weathered_brown_planks: { meters: 1.8, authors: 'Dimitrios Savva, Rico Cilliers' },
  brown_mud_03: { meters: 1.3, authors: 'Rob Tuytel' },
  gravel_concrete_03: { meters: 2.1, authors: 'Charlotte Baglioni' },
  cobblestone_floor_08: { meters: 2, authors: 'Rob Tuytel' },
};
