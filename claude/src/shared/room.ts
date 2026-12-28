import type { LevelData } from './level.ts';
import type { Vec3 } from './rnm.ts';

/**
 * A room as plain data. The baker, the physics and the renderer all read this, so they cannot disagree.
 * Light values are in display units: a white surface facing a light of strength 1 comes out at 1.
 */
export type WorldMaterialId =
  | 'brick' | 'plaster' | 'floor' | 'ceiling' | 'concrete' | 'plate' | 'planks' | 'trim' | 'corrugated'
  | 'mud' | 'gravel' | 'cobble';

export interface RoomBrush {
  min: Vec3;
  max: Vec3;
  material: WorldMaterialId;
  /** Lightmap texel size in meters. */
  luxel?: number;
  /** Second material painted over the top face with vertex alpha. */
  blend?: GroundBlend;
}

export interface GroundBlend {
  material: WorldMaterialId;
  /** Soft round patches. `k` is the alpha at the center. */
  spots: { x: number; z: number; r: number; k?: number }[];
}

export type DecalId = 'leak' | 'grime' | 'crack' | 'soot' | 'moss' | 'stripes' | 'number' | 'gauge';

/** A box projected along `dir` onto every face inside it. */
export interface RoomDecal {
  id: DecalId;
  pos: Vec3;
  dir: Vec3;
  /** Width and height in meters. */
  size: [number, number];
  /** Reach along `dir`, in meters. */
  depth?: number;
  /** Turn around `dir`, in radians. */
  turn?: number;
}

export type RoomLight =
  | { kind: 'sun'; dir: Vec3; color: Vec3; angle: number }
  | { kind: 'point'; pos: Vec3; color: Vec3 }
  /** One-sided rectangle. Emits along edgeU x edgeV. */
  | { kind: 'area'; corner: Vec3; edgeU: Vec3; edgeV: Vec3; color: Vec3 };

export interface RoomData {
  name: string;
  brushes: RoomBrush[];
  lights: RoomLight[];
  sky: { zenith: Vec3; horizon: Vec3; ground: Vec3 };
  /** Boxes that hold all the air the player can see into. Faces that never touch them are dropped. */
  air: { min: Vec3; max: Vec3 }[];
  probes: { min: Vec3; max: Vec3; step: number };
  cubemaps: Vec3[];
  /** Walls around each cubemap, so reflections line up with the room. Null outdoors. */
  cubeBoxes?: ({ min: Vec3; max: Vec3 } | null)[];
  spawn: { pos: Vec3; yaw: number };
  props: { id: string; pos: Vec3; yaw?: number }[];
  decals?: RoomDecal[];
  /** Invisible walls. */
  clips?: { min: Vec3; max: Vec3 }[];
  fog: { color: Vec3; near: number; far: number };
  /** The sky as seen directly, as a fraction of the light it gives. */
  skyView: number;
  /** Brightness of the lightmap debug views. Defaults to 0.5. */
  debugExposure?: number;
  /** Puzzles, doors, checkpoints and fights. */
  level?: LevelData;
}

export const DEFAULT_LUXEL = 0.2;

export const inAir = (room: RoomData, p: Vec3): boolean =>
  room.air.some(({ min, max }) => p.every((c, i) => c >= min[i] && c <= max[i]));

export function skyRadiance(sky: RoomData['sky'], dir: Vec3): Vec3 {
  const up = dir[1];
  const [a, b, t] = up >= 0 ? [sky.horizon, sky.zenith, Math.sqrt(up)] : [sky.horizon, sky.ground, Math.min(1, -up * 6)];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Point light falloff. The small constant keeps contact distances finite. */
export const pointFalloff = (d2: number): number => 1 / (d2 + 0.01);

/** Changes whenever anything that affects the bake changes. */
export function roomHash(room: RoomData): string {
  const { name, brushes, lights, sky, air, probes } = room;
  const s = JSON.stringify({ name, brushes, lights, sky, air, probes });
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}
