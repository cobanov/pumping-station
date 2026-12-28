import { Quaternion, Vector3 } from 'three';
import type { Surface } from '../config/surfaces';
import type { Vec3 } from '../shared/rnm';
import type { LevelData } from '../shared/level';
import type { RoomData, WorldMaterialId } from '../shared/room';
import { LevelLogic } from '../sim/levelLogic';
import { RAPIER } from '../sim/physics';
import type { Sim } from '../sim/sim';
import { Water } from '../sim/water';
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
  if (room.level) {
    addRigs(sim, room.level);
    const drones = Math.max(0, room.level.encounters.reduce((n, e) => n + e.waves.flat().length, 0));
    for (let i = 0; i < drones; i++) sim.drones.add(sim.physics.addProp(PROPS.drone, new Vector3(0, -5, 0), undefined, false));
    sim.physics.water = new Water(room.level.water);
    sim.level = new LevelLogic(sim, room.level, SURFACE);
  }
  sim.start(new Vector3(...room.spawn.pos), room.spawn.yaw);
}

/** Distance from the pivot to the middle of the plank. */
const PLANK_OFFSET = 0.15;

/** Moving parts that are props with a constraint. */
function addRigs(sim: Sim, level: LevelData): void {
  const { physics } = sim;
  for (const r of level.rigs) {
    const pos = new Vector3(...r.pos);
    if (r.kind === 'seesaw') {
      const rot = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), r.tilt);
      const middle = new Vector3(-PLANK_OFFSET, 0, 0).applyQuaternion(rot).add(pos);
      const plank = physics.addProp(PROPS.seesaw, middle, rot, false);
      const anchor = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y, pos.z));
      physics.world.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: PLANK_OFFSET, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), anchor, plank.body, true);
    } else {
      const deck = physics.addProp(PROPS.lift, pos, undefined, false);
      deck.body.setEnabledTranslations(false, true, false, true);
      deck.body.lockRotations(true, true);
    }
  }
}
