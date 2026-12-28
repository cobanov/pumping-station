import { Quaternion, Vector3 } from 'three';
import type { Surface } from '../config/surfaces';
import type { Vec3 } from '../shared/rnm';
import type { RoomData, WorldMaterialId } from '../shared/room';
import { RAPIER } from '../sim/physics';
import type { Sim } from '../sim/sim';
import { PROPS, type PropId } from './propCatalog';

const SURFACE: Record<WorldMaterialId, Surface> = {
  brick: 'concrete', plaster: 'concrete', floor: 'concrete', ceiling: 'concrete', concrete: 'concrete', cobble: 'concrete',
  gravel: 'concrete', mud: 'concrete', plate: 'metal', trim: 'metal', corrugated: 'metal', planks: 'wood',
};

/** Colliders and props for a data-driven room. */
export function loadRoom(sim: Sim, room: RoomData): void {
  const block = (min: Vec3, max: Vec3, surface: Surface) => {
    const [x, y, z] = [0, 1, 2].map((i) => (max[i] - min[i]) / 2);
    sim.physics.addStatic(RAPIER.ColliderDesc.cuboid(x, y, z).setTranslation(min[0] + x, min[1] + y, min[2] + z), surface);
  };
  for (const b of room.brushes) block(b.min, b.max, SURFACE[b.material]);
  for (const c of room.clips ?? []) block(c.min, c.max, 'concrete');
  const up = new Vector3(0, 1, 0);
  for (const p of room.props) {
    sim.physics.addProp(PROPS[p.id as PropId], new Vector3(...p.pos), new Quaternion().setFromAxisAngle(up, p.yaw ?? 0));
  }
  sim.start(new Vector3(...room.spawn.pos), room.spawn.yaw);
}
