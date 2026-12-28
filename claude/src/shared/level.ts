import type { Vec3 } from './rnm.ts';
import type { WorldMaterialId } from './room.ts';

export interface Box {
  min: Vec3;
  max: Vec3;
}

/** A sliding door. It counts as open for every checkpoint after the section that opens it. */
export interface DoorData extends Box {
  id: string;
  material: WorldMaterialId;
  slide: Vec3;
  /** Direction toward the side the player first sees. */
  front: Vec3;
  /** Seconds to travel. */
  time: number;
  /** Section (checkpoint index) in which the player opens it. */
  section: number;
}

/** A plate on a wall that opens a door when something hits it hard. */
export interface PlateData {
  pos: Vec3;
  /** Direction the plate faces. */
  facing: Vec3;
  opens: string;
  section: number;
}

/** Takes the power cell. */
export interface SocketData {
  pos: Vec3;
  facing: Vec3;
  opens: string;
  section: number;
}

export interface CheckpointData extends Box {
  name: string;
  spawn: Vec3;
  yaw: number;
}

export interface EncounterData {
  /** Starts when the player is inside. */
  trigger: Box;
  /** Drones stay inside this box. */
  bounds: Box;
  /** Door shut at the start. */
  closes?: string;
  opens: string;
  section: number;
  /** Spawn points, one list per wave. */
  waves: Vec3[][];
}

/** Shown while the player is inside the box, after `after` has happened and until `done` has. */
export interface HintData extends Box {
  text: string;
  after?: string;
  done?: string;
}

export type RigData =
  /** Plank on a pivot along z, starting at `tilt`. Its -x end is slightly heavier, so it always settles there. */
  | { kind: 'seesaw'; pos: Vec3; tilt: number }
  /** Heavy deck that only moves up and down. */
  | { kind: 'lift'; pos: Vec3 };

export interface LevelData {
  /** Water fills each box up to its top. */
  water: Box[];
  rigs: RigData[];
  doors: DoorData[];
  plates: PlateData[];
  sockets: SocketData[];
  checkpoints: CheckpointData[];
  encounters: EncounterData[];
  hints: HintData[];
  exit: Box;
}

export const inBox = (b: Box, p: { x: number; y: number; z: number }): boolean =>
  p.x >= b.min[0] && p.x <= b.max[0] && p.y >= b.min[1] && p.y <= b.max[1] && p.z >= b.min[2] && p.z <= b.max[2];
