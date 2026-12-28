import test from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { Vector3 as V } from 'three'
import { Gun, type Aim } from '../src/physics/gun'
import { Game, Input } from '../src/physics/game'
import { addBlock, addProp, groups, items } from '../src/physics/room'
import { DT, RAD } from '../src/tuning'
await R.init()

function near(value: number, expected: number, eps = 0.025) {
  assert.ok(Math.abs(value - expected) < eps, value + ' vs ' + expected)
}
function setup(mass: number, z = -2, x = 0, size = 1) {
  const w = new R.World({ x: 0, y: 0, z: 0 })
  w.timestep = DT
  w.maxCcdSubsteps = 4
  w.numSolverIterations = 8
  const p = addProp(w, {
    kind: 'crate',
    size: [size, size, size],
    at: [x, 0, z],
    paint: 0,
    yaw: 0,
    mass,
  })
  const a: Aim = { eye: new V(), pitch: 0, yaw: 0 }
  const player = w.createCollider(R.ColliderDesc.capsule(0.57, 0.32).setCollisionGroups(groups(4)))
  const gun = new Gun(w, new Map([[p.collider.handle, p]]), player)
  w.step()
  const tick = (right = false, held = false, left = false) => {
    gun.step(a, right, held, left)
    w.step()
  }
  return { w, p, a, gun, tick }
}
for (const [mass, launch, punt] of [
  [20, 38.1, 34.29],
  [250, 33.7152, 16.764],
]) {
  test('launch ' + mass + ' kg', () => {
    const { p, tick } = setup(mass)
    tick(true)
    assert.ok(p.body.isDynamic())
    near(p.body.mass(), 1)
    near(p.body.angularDamping(), 10)
    tick(false, false, true)
    near(-p.body.linvel().z, launch)
    near(p.body.mass(), mass)
    near(p.body.angularDamping(), 0.22)
    assert.ok(p.body.isCcdEnabled())
  })
  test('center punt ' + mass + ' kg', () => {
    const { p, tick } = setup(mass)
    tick(false, false, true)
    near(-p.body.linvel().z, punt)
    near(new V().copy(p.body.angvel()).length(), 0)
    assert.ok(p.body.isCcdEnabled())
  })
}
test('18 cm, 5 kg crate stays in front of a 10 cm wall across launch phases', () => {
  for (let n = 0; n < 15; n++) {
    const { p, w, tick } = setup(5, -1.3, 0, 0.18)
    const z = -4 - n * 0.046
    addBlock(w, { at: [0, 0, z], size: [18, 18, 0.1], finish: 'wall' })
    tick(true)
    tick(false, false, true)
    for (let j = 0; j < 90; j++) {
      assert.ok(p.body.translation().z > z)
      tick()
    }
    w.free()
  }
})
test('press against wall without chatter and release after grace', () => {
  const { p, w, tick, gun, a } = setup(20, -1.8)
  addBlock(w, { at: [0, 0, -2.44], size: [12, 12, 0.1], finish: 'wall' })
  tick(true)
  a.eye.z = -0.84
  const zs: number[] = []
  for (let i = 1; i < 59; i++) {
    tick()
    assert.ok(gun.held)
    if (i > 22) zs.push(p.body.translation().z)
  }
  assert.ok(
    Math.max(...zs) - Math.min(...zs) < 0.01,
    'wall drift ' + (Math.max(...zs) - Math.min(...zs)),
  )
  assert.ok(gun.contact < 0.2 && gun.error > 0.3)
  tick()
  assert.ok(!gun.held)
  near(p.body.mass(), 20)
})
test('pull applies a mass-scaled pulse at six-tick intervals and catches', () => {
  const { p, tick, gun } = setup(20, -10)
  tick(true, true)
  near(p.body.linvel().z, (101.6 * 20.5) / 50 / 20)
  for (let i = 0; i < 5; i++) tick(false, true)
  near(p.body.linvel().z, (101.6 * 20.5) / 50 / 20)
  tick(false, true)
  near(p.body.linvel().z, (2 * 101.6 * 20.5) / 50 / 20)
  for (let i = 0; i < 60; i++) tick(false, true)
  assert.equal(gun.held, p)
})
test('drops and refuses support, rejects excess mass, clamps release', () => {
  const { a, p, gun, tick } = setup(250)
  tick(true)
  p.body.setLinvel({ x: 99, y: 0, z: 0 }, true)
  p.body.setAngvel({ x: 100, y: 0, z: 0 }, true)
  a.floor = p.collider
  gun.step(a, false, false, false)
  assert.ok(!gun.held)
  near(p.body.linvel().x, 7.24)
  near(p.body.angvel().x, 720 * RAD)
  assert.equal(gun.acquire(a), undefined)
  const heavy = setup(251)
  heavy.tick(true)
  assert.ok(!heavy.gun.held)
})
test('cone checks visibility and defers player collision until clear', () => {
  const { a, p, w, gun, tick } = setup(50, -4, 0.8)
  assert.equal(gun.acquire(a)?.prop, p)
  addBlock(w, { at: [0, 0, -2], size: [8, 8, 0.2], finish: 'wall' })
  w.step()
  assert.equal(gun.acquire(a), undefined)
  p.body.setTranslation(new V(0, 0, 0), true)
  w.step()
  gun.grab(p, a)
  gun.drop()
  assert.equal(p.collider.collisionGroups(), groups(2, 3))
  p.body.setTranslation(new V(2, 0, 0), true)
  w.propagateModifiedBodyPositionsToColliders()
  tick()
  assert.equal(p.collider.collisionGroups(), groups(2))
})
test('off-axis punt produces spin', () => {
  const { p, tick } = setup(20, -3, 0.35)
  tick(false, false, true)
  assert.ok(Math.abs(p.body.angvel().y) > 1)
})
test('training bay has 30 props, supports sprint, crouch and jump', () => {
  assert.equal(items.length, 30)
  assert.equal(Math.min(...items.map((p) => p.mass)), 2)
  assert.equal(Math.max(...items.map((p) => p.mass)), 250)
  const g = new Game(
      () => {},
      () => {},
    ),
    i = new Input()
  for (let j = 0; j < 25; j++) g.step(i)
  assert.ok(g.grounded)
  assert.equal(g.gun.focus?.prop.mass, 20)
  i.keys.add('KeyC')
  for (let j = 0; j < 20; j++) g.step(i)
  near(g.eye.y, 0.97)
  i.clear()
  i.keys.add('KeyD')
  i.keys.add('ShiftLeft')
  for (let j = 0; j < 19; j++) g.step(i)
  near(g.velocity.x, 8.13)
  i.jump = true
  g.step(i)
  assert.ok(g.velocity.y > 3)
  g.dispose()
})
test('sprint is limited by original mass, not temporary held mass', () => {
  const g = new Game(
      () => {},
      () => {},
    ),
    i = new Input()
  for (let j = 0; j < 20; j++) g.step(i)
  i.right = true
  i.keys.add('ShiftLeft')
  i.keys.add('KeyD')
  for (let j = 0; j < 20; j++) g.step(i)
  assert.ok(g.gun.held)
  near(g.velocity.x, 4.83 + ((3.81 - 4.83) * 20) / 250)
  g.dispose()
})
test('climb the flight of steps up to the two-metre catwalk', () => {
  const g = new Game(
      () => {},
      () => {},
    ),
    i = new Input()
  g.body.setTranslation(new V(-7.46, 0.92, 6), true)
  for (let j = 0; j < 20; j++) g.step(i)
  i.keys.add('KeyW')
  for (let j = 0; j < 110; j++) g.step(i)
  near(g.eye.y, 3.64)
  assert.ok(g.eye.z < 0 && g.grounded)
  g.dispose()
})
test('blocked near ray shortens the carry distance and pitch is clamped', () => {
  const { w, tick, gun, a } = setup(20, -2)
  tick(true)
  addBlock(w, { at: [0, 0, -1.25], size: [4, 4, 0.1], finish: 'wall' })
  w.step()
  tick()
  near(gun.target.z, -0.5 * (0.575 + 0.5))
  a.pitch = Math.PI / 2
  tick()
  near(Math.asin(gun.target.clone().normalize().y) / RAD, 75)
})
test('aiming down on a punt makes the prop hop', () => {
  const { a, p, tick } = setup(20)
  a.pitch = -0.16
  tick(false, false, true)
  near(p.body.linvel().y, 34.29 * Math.sin(0.16) * 0.65)
})
test('pull stops when the button is released', () => {
  const { tick, gun, p } = setup(20, -12)
  tick(true, true)
  for (let n = 0; n < 12; n++) tick()
  near(p.body.linvel().z, (101.6 * 20.5) / 50 / 20)
  assert.ok(!gun.pulling)
})
