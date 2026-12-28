import R from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
export type XYZ = [number, number, number]
export type Finish = 'slab' | 'wall' | 'beam' | 'door' | 'step' | 'rail' | 'deck' | 'bumper' | 'panel'
export type Block = { at: XYZ; size: XYZ; finish: Finish }
export type Kind = 'crate' | 'drum' | 'case' | 'brick' | 'can' | 'cell' | 'blade'
export type Spec = { kind: Kind; mass: number; at: XYZ; size: XYZ; yaw: number; paint: number }
export type Prop = Spec & {
  body: R.RigidBody
  collider: R.Collider
  prev: Vector3
  rot: Quaternion
  sealed?: boolean
  embedded?: boolean
  attachment?: R.ImpulseJoint
  cooldown: number
}
export const PLAYER = 4
export const groups = (member: number, filter = 7) => (member << 16) | filter
export const blocks: Block[] = []
const block = (finish: Finish, at: XYZ, size: XYZ) => blocks.push({ finish, at, size })
block('slab', [0, -0.25, -3], [20, 0.5, 36])
block('beam', [0, 10.25, -3], [20, 0.5, 36])
for (const sign of [-1, 1]) {
  block('wall', [0, 5, -3 + sign * 18.25], [21, 10, 0.5])
  block('wall', [sign * 10.25, 5, -3], [0.5, 10, 36])
  for (let z = -20; z <= 15; z += 6) block('beam', [sign * 9.66, 5, z], [0.72, 10, 0.72])
  for (const x of [-8, -4, 4, 8]) block('beam', [x, 5, -3 + sign * 17.78], [0.54, 10, 0.45])
}
block('door', [0, 2.35, -20.75], [7.2, 4.7, 0.5])
block('door', [0, 2.35, 14.75], [7.2, 4.7, 0.5])
block('deck', [-8, 1.84, -10.5], [3.9, 0.32, 21])
for (let i = 0; i < 10; i++)
  block('step', [-7.55, 0.1 * (i + 1), 3.8 - i * 0.4], [2.9, 0.2 * (i + 1), 0.4])
for (let z = -19; z < 0; z += 4) block('beam', [-6.35, 0.84, z], [0.34, 1.68, 0.34])
block('rail', [-6.12, 2.52, -10.5], [0.09, 1.04, 21])
for (let i = 0; i < 10; i++) block('rail', [-6.12, 1.2 + 0.2 * i - 0.5, 3.8 - i * 0.4], [0.08, 1, 0.4])
for (const z of [-16, -6, 4]) block('bumper', [8.9, 1.65, z], [2.2, 3.3, 3.8])
for (const x of [-4.7, 5.4]) {
  block('panel', [x, 1.5, -9], [2.8, 3, 0.45])
  block('beam', [x, 0.18, -9], [3, 0.36, 1.35])
}
// High throws can hit the suspended machinery and pipe risers.
export const overhead: Block[] = [
  { finish: 'beam', at: [0, 7.33, -5.8], size: [16.4, 0.93, 0.76] },
  { finish: 'beam', at: [-3.45, 6.8, -5.75], size: [1.7, 0.71, 1.22] },
  { finish: 'beam', at: [-3.46, 4.6, -5.75], size: [0.6, 0.56, 0.51] },
]
for (const z of [-16, -6, 4])
  for (const dz of [-0.84, 0.84])
    overhead.push({ finish: 'beam', at: [8.8, 4.32, z + dz], size: [0.86, 2.04, 0.86] })
for (let z = -20; z <= 15; z += 6)
  overhead.push({ finish: 'beam', at: [0, 8.5, z], size: [20, 0.18, 0.24] })
export const items: Spec[] = []
const put = (kind: Kind, mass: number, x: number, z: number, yaw = 0, paint = 0, scale = 1, y = 0) => {
  const dimensions: Record<Kind, XYZ> = {
    blade: [1.02, 0.065, 1.02],
    cell: [0.66, 0.88, 0.55],
    crate: [1.16, 1.16, 1.16],
    drum: [0.88, 1.34, 0.88],
    case: [1.28, 0.78, 0.88],
    brick: [0.64, 0.32, 0.36],
    can: [0.46, 0.6, 0.33],
  }
  const size = dimensions[kind].map((v) => v * scale) as XYZ
  items.push({ kind, mass, at: [x, y + size[1] / 2 + 0.003, z], size, yaw, paint })
}
// The first crate is on the initial sight line. Leave a long central throwing lane.
put('crate', 20, 0, 5.4, -0.16)
put('drum', 45, -2.75, 5.05, 0.15)
put('case', 125, 3.35, 4.4, -0.25)
put('can', 2, -1.67, 4.1, -0.4)
put('brick', 8, 2.15, 5.7, 0.3)
put('drum', 60, 4.1, 2.85, 0, 1)
put('crate', 38, -4.1, 1.8, 0.22, 0, 1.2)
put('crate', 16, -4.06, 1.76, -0.16, 0, 0.85, 1.392)
put('case', 250, -3, 0, -0.23, 1, 1.25)
put('drum', 25, 2.5, -1.35, 0.4)
put('drum', 30, 3.6, -1.75, 0.1, 1)
put('drum', 55, 3, -2.8, -0.34)
put('case', 78, 6, 0.2, 0.31)
put('brick', 12, -2, -3.2, 0.1)
put('brick', 15, -2.9, -3.3, -0.1)
put('brick', 10, -2.52, -3.32, 0, 0, 1, 0.32)
put('can', 5, 0.1, -4.8, -0.2, 1)
put('crate', 32, 4.7, -6, 0.3)
put('case', 180, -7.75, -5.8, 0.2, 0, 1, 2)
put('drum', 48, -7.55, -9.8, 0.1, 0, 1, 2)
put('crate', 20, -3, -13, 0.36)
put('crate', 24, -4.6, -13.1, -0.1)
put('drum', 32, 2.6, -15, 0, 1)
put('case', 95, 5.7, -16.3, -0.1)
put('brick', 6, 1.5, -17.5, 0.65)
put('drum', 40, -5.1, 9, 0.3, 1)
put('can', 4, 6, 8, 0.25)
put('case', 200, 5, 11, 0.1, 1)
put('crate', 28, -4.8, 12, -0.3)
put('drum', 35, 1.5, 12, -0.5)
export function addBlock(world: R.World, b: Block) {
  const [x, y, z] = b.size
  return world.createCollider(
    R.ColliderDesc.cuboid(x / 2, y / 2, z / 2)
      .setTranslation(...b.at)
      .setFriction(0.68)
      .setCollisionGroups(groups(1)),
  )
}
export function addProp(world: R.World, s: Spec): Prop {
  const [x, y, z] = s.size,
    rot = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), s.yaw)
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(...s.at)
      .setRotation(rot)
      .setAngularDamping(0.22)
      .setLinearDamping(0),
  )
  const shape =
    s.kind === 'drum' || s.kind === 'blade'
      ? R.ColliderDesc.cylinder(y / 2, x / 2)
      : R.ColliderDesc.cuboid(x / 2, y / 2, z / 2)
  const collider = world.createCollider(
    shape
      .setMass(s.mass)
      .setFriction(0.67)
      .setRestitution(0.08)
      .setCollisionGroups(groups(2))
      .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS),
    body,
  )
  return { ...s, body, collider, prev: new Vector3(...s.at), rot, cooldown: 0 }
}
