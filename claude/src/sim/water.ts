import { Vector3 } from 'three';
import { TICK, TUNING } from '../config/tuning';
import type { Box } from '../shared/level';
import type { Prop } from './prop';

const POINTS = 8;
const p = new Vector3();

export function volumeOf(prop: Prop): number {
  if (prop.type.volume !== undefined) return prop.type.volume;
  const { x, y, z } = prop.half;
  return prop.type.shape.kind === 'box' ? 8 * x * y * z : Math.PI * x * x * 2 * y;
}

/** Buoyancy and drag for props, from eight sample points per body. */
export class Water {
  private readonly wet = new Set<Prop>();
  constructor(readonly volumes: Box[]) {}

  /** Height of the surface above this point, or null when it is not over or in water. */
  surfaceAt(x: number, y: number, z: number): number | null {
    for (const { min, max } of this.volumes) {
      if (x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2] && y >= min[1] - 0.5 && y <= max[1] + 2) return max[1];
    }
    return null;
  }

  apply(props: Prop[], held: Prop | null, onSplash: (prop: Prop, speed: number) => void): void {
    const w = TUNING.water;
    for (const prop of props) {
      if (!prop.active || prop.fixed) continue;
      const s = this.surfaceAt(prop.pos.x, prop.pos.y, prop.pos.z);
      const reach = prop.half.length();
      if (s === null || prop.pos.y - reach > s) {
        this.wet.delete(prop);
        continue;
      }
      if (!this.wet.has(prop) && prop.pos.y - reach * 0.6 < s) {
        this.wet.add(prop);
        onSplash(prop, prop.body.linvel().y);
      }
      if (prop === held || prop.body.isSleeping()) continue;

      const share = volumeOf(prop) / POINTS;
      const size = Math.cbrt(share);
      const round = prop.type.shape.kind === 'cylinder';
      let sum = 0;
      // Drag acts on the speed from before this tick's buoyancy, or it would eat into the lift
      const before = prop.body.linvel();
      const spin = prop.body.angvel();
      for (let i = 0; i < POINTS; i++) {
        if (round) {
          const a = (i % 4) * (Math.PI / 2);
          p.set(Math.cos(a) * prop.half.x * 0.7, (i < 4 ? 0.577 : -0.577) * prop.half.y, Math.sin(a) * prop.half.z * 0.7);
        } else {
          p.set(i & 1 ? 0.577 : -0.577, i & 2 ? 0.577 : -0.577, i & 4 ? 0.577 : -0.577).multiply(prop.half);
        }
        p.applyQuaternion(prop.rot).add(prop.pos);
        const under = Math.min(1, Math.max(0, (s - p.y) / size + 0.5));
        if (under === 0) continue;
        sum += under / POINTS;
        prop.body.applyImpulseAtPoint({ x: 0, y: w.density * share * under * TUNING.world.gravity * TICK, z: 0 }, p, true);
      }
      const v = prop.body.linvel();
      const a = prop.body.angvel();
      const kv = Math.max(0, 1 - w.drag * sum * TICK);
      // The water a body pushes aside slows it, so light things settle instead of bouncing
      const heave = Math.exp(-w.heaveDrag * sum * volumeOf(prop) * w.density / prop.mass * TICK);
      const ka = Math.max(0, 1 - w.spinDrag * sum * TICK);
      prop.body.setLinvel({ x: v.x + before.x * (kv - 1), y: v.y + before.y * (kv * heave - 1), z: v.z + before.z * (kv - 1) }, true);
      prop.body.setAngvel({ x: a.x + spin.x * (ka - 1), y: a.y + spin.y * (ka - 1), z: a.z + spin.z * (ka - 1) }, true);
    }
  }
}
