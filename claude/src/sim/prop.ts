import type RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { Surface } from '../config/surfaces';

export type PropShape =
  | { kind: 'box'; half: [number, number, number] }
  | { kind: 'cylinder'; radius: number; halfHeight: number };

export interface PropType {
  id: string;
  name: string;
  mass: number;
  surface: Surface;
  shape: PropShape;
  /** Displaced water in m3, when it is not the volume of the shape. */
  volume?: number;
  /** Flies flat, and sticks into wood. */
  blade?: boolean;
  explosive?: boolean;
  /** Can be punted even when it cannot be grabbed. */
  puntable?: boolean;
  /** Seconds until a destroyed one is replaced. */
  respawn?: number;
  /** More boxes on the same body. */
  extra?: { half: [number, number, number]; at: [number, number, number] }[];
}

const axis = new Vector3();

export class Prop {
  readonly half: Vector3;
  /** Transforms of the last two ticks. Rendering draws between them. */
  readonly pos = new Vector3();
  readonly rot = new Quaternion();
  readonly prevPos = new Vector3();
  readonly prevRot = new Quaternion();
  readonly spawnPos = new Vector3();
  readonly spawnRot = new Quaternion();
  /** Whether it can be grabbed when it is new. Drones and used cells change `grabbable`. */
  readonly spawnGrabbable: boolean;
  /** Real mass. The body's own mass is 1 kg while held. */
  readonly mass: number;
  lastImpactTime = -1;
  /** False while destroyed or waiting to appear. */
  active = true;
  /** True while nailed in place: a blade in a wall, or a cell in its socket. */
  fixed = false;
  /** Set when a blade sticks into another prop. */
  joint: RAPIER.ImpulseJoint | null = null;

  constructor(
    readonly index: number,
    readonly type: PropType,
    readonly body: RAPIER.RigidBody,
    readonly collider: RAPIER.Collider,
    public grabbable: boolean,
  ) {
    const s = type.shape;
    this.half = s.kind === 'box' ? new Vector3(...s.half) : new Vector3(s.radius, s.halfHeight, s.radius);
    this.mass = type.mass;
    this.spawnGrabbable = grabbable;
    this.syncCurrent();
    this.spawnPos.copy(this.pos);
    this.spawnRot.copy(this.rot);
    this.prevPos.copy(this.pos);
    this.prevRot.copy(this.rot);
  }

  private syncCurrent(): void {
    this.body.translation(this.pos);
    this.body.rotation(this.rot);
  }

  /** Call once after every physics step. */
  sync(): void {
    this.prevPos.copy(this.pos);
    this.prevRot.copy(this.rot);
    this.syncCurrent();
  }

  /** Half-size of the oriented bounds along a world direction. */
  extentAlong(dir: Vector3): number {
    let r = 0;
    for (let i = 0; i < 3; i++) {
      axis.set(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0).applyQuaternion(this.rot);
      r += Math.abs(axis.dot(dir)) * this.half.getComponent(i);
    }
    return r;
  }

  /** Move without leaving a trail for interpolation. */
  place(pos: Vector3, rot: Quaternion): void {
    this.body.setTranslation(pos, true);
    this.body.setRotation(rot, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.syncCurrent();
    this.prevPos.copy(this.pos);
    this.prevRot.copy(this.rot);
  }

  reset(): void {
    this.place(this.spawnPos, this.spawnRot);
  }
}
