import { Quaternion, Vector3 } from 'three';
import type { Surface } from '../config/surfaces';
import { RAPIER } from '../sim/physics';
import type { Prop, PropType } from '../sim/prop';
import type { Sim } from '../sim/sim';
import { PROPS, type PropId } from './propCatalog';

/** Props that need the full level around them. */
const LEVEL_ONLY = new Set<PropId>(['drone', 'cell', 'explosive', 'seesaw', 'lift']);

export type BrushMaterial = 'floor' | 'wall' | 'trim' | 'accent';

/** One solid box. The renderer builds planar-mapped faces from the same data as the collider. */
export interface Brush {
  center: Vector3;
  half: Vector3;
  rot: Quaternion;
  material: BrushMaterial;
}

export interface Label {
  text: string;
  pos: Vector3;
  yaw: number;
  size: number;
}

export interface Level {
  brushes: Brush[];
  labels: Label[];
  seesaw: Prop;
}

type V3 = [number, number, number];
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

export function buildGreybox(sim: Sim): Level {
  const brushes: Brush[] = [];
  const labels: Label[] = [];

  const add = (center: Vector3, half: Vector3, rot: Quaternion, material: BrushMaterial, surface: Surface = 'concrete') => {
    brushes.push({ center, half, rot, material });
    return sim.physics.addStatic(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(center.x, center.y, center.z).setRotation(rot),
      surface,
    );
  };
  /** Axis-aligned brush from its min and max corners. */
  const brush = (a: V3, b: V3, material: BrushMaterial, surface?: Surface) => {
    const lo = new Vector3(...a);
    const hi = new Vector3(...b);
    return add(lo.clone().add(hi).multiplyScalar(0.5), hi.sub(lo).multiplyScalar(0.5), new Quaternion(), material, surface);
  };
  const label = (text: string, pos: V3, yaw: number, size = 0.3) => labels.push({ text, pos: new Vector3(...pos), yaw, size });
  const prop = (id: PropId, pos: V3, yaw = 0, tilt?: Quaternion) => {
    const rot = new Quaternion().setFromAxisAngle(Y, yaw);
    if (tilt) rot.multiply(tilt);
    return sim.physics.addProp(PROPS[id], new Vector3(...pos), rot);
  };

  // Shell: 32 x 20 m, open roof with beams
  brush([-16.5, -0.5, -10.5], [16.5, 0, 10.5], 'floor');
  brush([-16.5, 0, -10.5], [16.5, 5, -10], 'wall');
  brush([-16.5, 0, 10], [16.5, 5, 10.5], 'wall');
  brush([-16.5, 0, -10], [-16, 5, 10], 'wall');
  brush([16, 0, -10], [16.5, 5, 10], 'wall');
  for (let x = -12; x <= 12; x += 6) {
    brush([x - 0.15, 4.5, -10], [x + 0.15, 4.95, 10], 'trim', 'metal');
    brush([x - 0.25, 0, 9.7], [x + 0.25, 4.5, 10], 'trim');
  }
  for (const [z0, z1] of [[-10, -9.94], [9.94, 10]]) brush([-16, 0, z0], [16, 0.25, z1], 'trim');

  // Mass row on a plinth along the south wall
  brush([-12, 0, 7.4], [12.2, 0.5, 8.8], 'trim');
  const row = (Object.keys(PROPS) as PropId[]).filter((id) => !LEVEL_ONLY.has(id));
  row.forEach((id, i) => {
    const type: PropType = PROPS[id];
    const x = -11.3 + i * 1.42;
    const h = type.shape.kind === 'box' ? type.shape.half[1] : type.shape.halfHeight;
    prop(id, [x, 0.5 + h + 0.002, 8.1]);
    label(`${type.mass} kg`, [x, 0.25, 7.392], Math.PI, 0.3);
  });

  // Side room: doorway, wide opening, window, crouch hole
  const roomTop = 3;
  const wallZ = [-5.1, -4.9] as const;
  const northWall = (x0: number, x1: number, y0 = 0, y1 = roomTop) => brush([x0, y0, wallZ[0]], [x1, y1, wallZ[1]], 'wall');
  northWall(-9, -5.55);
  northWall(-5.55, -4.45, 2.1);
  northWall(-4.45, -0.9);
  northWall(-0.9, 0.9, 2.3);
  northWall(0.9, 2.6);
  northWall(2.6, 4.4, 0, 0.95);
  northWall(2.6, 4.4, 2.1);
  northWall(4.4, 6);
  brush([-9.2, 0, -10], [-9, roomTop, -4.9], 'wall');
  brush([6, 1.1, -10], [6.2, roomTop, -4.9], 'wall');
  brush([6, 0, -10], [6.2, 1.1, -8.2], 'wall');
  brush([6, 0, -6.8], [6.2, 1.1, -4.9], 'wall');
  // Door frames
  for (const x of [-5.55, -4.45]) brush([x - 0.05, 0, -5.16], [x + 0.05, 2.15, -4.84], 'accent', 'wood');
  brush([-5.6, 2.1, -5.16], [-4.4, 2.2, -4.84], 'accent', 'wood');
  label('1.0 m door', [-5, 2.5, -4.89], 0, 0.28);
  label('window', [3.5, 2.5, -4.89], 0, 0.28);
  label('crouch', [6.21, 1.4, -7.5], Math.PI / 2, 0.28);
  prop('crate', [-6.5, 0.34, -7.6], 0.3);
  prop('crate', [-6.45, 1.01, -7.65], 0.15);
  prop('smallCrate', [2.2, 0.21, -8.4], 0.6);

  // Stairs up to a platform, with a ramp down the other side
  const deck = 2.4;
  for (let i = 0; i < 12; i++) brush([8.2 + i * 0.3, 0, -9.94], [8.5 + i * 0.3, (i + 1) * 0.2, -7.8], 'trim');
  brush([11.8, 0, -9.94], [16, deck, -5.5], 'wall');
  const rampLen = Math.hypot(deck, 5);
  const slope = Math.atan2(deck, 5);
  add(
    new Vector3(14.9, deck / 2 - 0.1 * Math.cos(slope), -3 - 0.1 * Math.sin(slope)),
    new Vector3(1.1, 0.1, rampLen / 2),
    new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), slope),
    'trim',
  );
  prop('barrel', [15.2, deck + 0.45, -8.6]);

  // Step, jump and crouch-jump heights
  brush([-15.94, 0, -9.94], [-14, 1.0, -8], 'accent', 'wood');
  brush([-14, 0, -9.94], [-12, 0.45, -8], 'accent', 'wood');
  label('0.45', [-13, 0.22, -7.99], 0, 0.22);
  label('1.0', [-15, 0.5, -7.99], 0, 0.22);

  // Seesaw
  const pivot = new Vector3(-1.5, 0.55, 1.2);
  brush([pivot.x - 0.12, 0, pivot.z - 0.75], [pivot.x + 0.12, 0.5, pivot.z - 0.55], 'accent', 'metal');
  brush([pivot.x - 0.12, 0, pivot.z + 0.55], [pivot.x + 0.12, 0.5, pivot.z + 0.75], 'accent', 'metal');
  const seesaw = sim.physics.addProp(
    { id: 'plank', name: 'Seesaw', mass: 45, surface: 'wood', shape: { kind: 'box', half: [2.2, 0.05, 0.5] } },
    pivot,
    new Quaternion().setFromAxisAngle(Z, 0.22),
    false,
  );
  const anchor = sim.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(pivot.x, pivot.y, pivot.z));
  const o = { x: 0, y: 0, z: 0 };
  sim.physics.world.createImpulseJoint(RAPIER.JointData.revolute(o, o, { x: 0, y: 0, z: 1 }), anchor, seesaw.body, true);
  prop('cinder', [-4.8, 0.11, 1.8], 0.1);
  prop('cinder', [-4.8, 0.11, 2.05], 0.05);
  prop('cinder', [-4.8, 0.32, 1.92], 1.5);

  // Range: a 0.1 m wall, a shelf to clear and a painted target
  brush([8, 0, 0.2], [8.1, 2.5, 3.2], 'wall');
  label('0.1 m wall', [7.99, 2, 1.7], -Math.PI / 2, 0.28);
  brush([12.4, 0.95, 2.4], [13, 1.05, 6.2], 'accent', 'wood');
  for (const z of [2.6, 6]) brush([12.6, 0, z - 0.08], [12.8, 0.95, z + 0.08], 'accent', 'wood');
  prop('can', [12.7, 1.16, 3]);
  prop('smallCrate', [12.7, 1.26, 3.9], 0.1);
  prop('smallCrate', [12.7, 1.66, 3.95], 0.3);
  brush([15.8, 0.6, 2.8], [16, 3.4, 5.6], 'accent', 'wood');

  // Loose props near the start
  prop('barrel', [-9.6, 0.45, -1.8]);
  prop('tire', [-8.4, 0.11, 2.6]);
  prop('saw', [5, 0.02, 3.6]);

  sim.start(new Vector3(-13, 0.01, 0), -Math.PI / 2);
  return { brushes, labels, seesaw };
}
