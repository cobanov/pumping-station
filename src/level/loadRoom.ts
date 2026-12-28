import { Quaternion, Vector3 } from 'three';
import type { Surface } from '../config/surfaces';
import type { RoomData, WorldMaterialId } from '../shared/room';
import { RAPIER } from '../sim/physics';
import type { Sim } from '../sim/sim';
import { PROPS, type PropId } from './propCatalog';

const SURFACE: Record<WorldMaterialId, Surface> = {
  brick: 'concrete', plaster: 'concrete', floor: 'concrete', ceiling: 'concrete', plate: 'metal', planks: 'wood', trim: 'metal',
};

/** Colliders and props for a data-driven room. */
export function loadRoom(sim: Sim, room: RoomData): void {
  for (const b of room.brushes) {
    const [x, y, z] = [0, 1, 2].map((i) => (b.max[i] - b.min[i]) / 2);
    sim.physics.addStatic(
      RAPIER.ColliderDesc.cuboid(x, y, z).setTranslation(b.min[0] + x, b.min[1] + y, b.min[2] + z),
      SURFACE[b.material],
    );
  }
  const up = new Vector3(0, 1, 0);
  for (const p of room.props) {
    sim.physics.addProp(PROPS[p.id as PropId], new Vector3(...p.pos), new Quaternion().setFromAxisAngle(up, p.yaw ?? 0));
  }
  sim.start(new Vector3(...room.spawn.pos), room.spawn.yaw);
}
