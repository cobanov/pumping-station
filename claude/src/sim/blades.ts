import { Quaternion, Vector3 } from 'three';
import { TICK, TUNING } from '../config/tuning';
import { RAPIER, type Physics } from './physics';
import type { Prop } from './prop';

const Y = new Vector3(0, 1, 0);

/** Fast saw blades sink into wood and cut straight through drones. Runs just before the physics step. */
export class Blades {
  constructor(
    private readonly physics: Physics,
    private readonly onStick: (blade: Prop) => void,
    private readonly onCut: (blade: Prop, target: Prop, velocity: Vector3) => void,
    private readonly isDrone: (p: Prop) => boolean,
  ) {}

  update(held: Prop | null): void {
    for (const blade of this.physics.props) {
      if (!blade.type.blade || !blade.active || blade.fixed || blade.joint || blade === held) continue;
      const v = new Vector3().copy(blade.body.linvel() as Vector3);
      const speed = v.length();
      if (speed < TUNING.blade.stickSpeed) continue;
      const dir = v.clone().divideScalar(speed);
      const reach = speed * TICK + blade.half.x;

      for (const p of this.physics.props) {
        if (!p.active || !this.isDrone(p)) continue;
        const to = p.pos.clone().sub(blade.pos);
        const along = to.dot(dir);
        if (along < -0.3 || along > reach + p.half.x) continue;
        if (to.addScaledVector(dir, -along).length() < blade.half.x + p.half.x) this.onCut(blade, p, v);
      }

      const hit = this.firstHit(blade, dir, reach);
      if (!hit || this.physics.surfaceOf(hit.collider) !== 'wood' || -hit.normal.dot(dir) < 0.35) continue;
      // The blade keeps its own plane, turned so the plane holds the flight direction.
      const axis = Y.clone().applyQuaternion(blade.rot);
      axis.addScaledVector(dir, -axis.dot(dir));
      if (axis.lengthSq() < 0.05) axis.copy(Math.abs(dir.y) < 0.9 ? Y : new Vector3(1, 0, 0)).addScaledVector(dir, -dir.y);
      axis.normalize();
      const pos = hit.point.clone().addScaledVector(dir, -blade.half.x * (1 - TUNING.blade.stickDepth * 2));
      blade.place(pos, new Quaternion().setFromUnitVectors(Y, axis));
      const target = this.physics.propOf(hit.collider);
      if (target && !target.fixed) this.pin(blade, target, v);
      else this.physics.setFixed(blade);
      this.onStick(blade);
    }
  }

  private firstHit(blade: Prop, dir: Vector3, reach: number) {
    const ray = new RAPIER.Ray(blade.pos, dir);
    const { EXCLUDE_KINEMATIC, EXCLUDE_SENSORS } = RAPIER.QueryFilterFlags;
    const h = this.physics.world.castRayAndGetNormal(ray, reach, true, EXCLUDE_KINEMATIC | EXCLUDE_SENSORS, undefined, blade.collider);
    if (!h) return null;
    return {
      collider: h.collider,
      normal: new Vector3().copy(h.normal as Vector3),
      point: blade.pos.clone().addScaledVector(dir, h.timeOfImpact),
    };
  }

  private pin(blade: Prop, target: Prop, v: Vector3): void {
    const inv = target.rot.clone().invert();
    const at = blade.pos.clone().sub(target.pos).applyQuaternion(inv);
    const rot = inv.multiply(blade.rot);
    const joint = RAPIER.JointData.fixed(at, rot, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 });
    blade.joint = this.physics.world.createImpulseJoint(joint, target.body, blade.body, true);
    blade.joint.setContactsEnabled(false);
    target.body.applyImpulseAtPoint(v.clone().multiplyScalar(blade.mass), blade.pos, true);
  }
}
