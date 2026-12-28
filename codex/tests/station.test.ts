import { pilot, route } from './route'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { Vector3 as V } from 'three'
import { Game, Input } from '../src/physics/game'
import { boards } from '../src/station/plan'
await R.init()
function rig(index: number) {
  const g = new Game(
      () => {},
      () => {},
      true,
      index,
    ),
    input = new Input(),
    m = g.mission!
  return pilot(g, input)
}
test('training shot drives the gate and player reaches the ramp checkpoint', () => {
  const controls = rig(0)
  route[0](controls)
  const { g } = controls
  g.dispose()
})
test('three cinder blocks supply enough torque and the locked slope is walkable', () => {
  const controls = rig(1)
  route[1](controls)
  const { g } = controls
  g.dispose()
})
test('drop three buoyant drums in the intake then cross the lift', () => {
  const controls = rig(2)
  route[2](controls)
  const { g } = controls
  g.dispose()
})
test('carried power cell threads the baffles before seating', () => {
  const controls = rig(3)
  route[3](controls)
  const { g } = controls
  g.dispose()
})
test('a launched saw embeds in wood, then pulls free', () => {
  const { g, m, props, take, fire } = rig(4)
  const blade = props.find((p) => p.kind === 'blade')!
  take(blade)
  fire(new V(...boards[0]).add(new V(0, 0.82, 0)))
  assert.ok(blade.embedded, JSON.stringify(blade.body.translation()))
  assert.ok(blade.body.isFixed())
  g.gun.grab(blade, g)
  assert.ok(blade.body.isDynamic())
  assert.equal(m.health, 100)
  g.dispose()
})
test('a fuel drum launched at the concrete cover deals splash damage', () => {
  const { g, m, props, take, fire } = rig(4)
  const drum = props.find((p) => p.paint === 3)!
  take(drum)
  fire(new V(-4.5, 4.1, -81))
  assert.ok(!drum.body.isEnabled())
  assert.ok(m.effects.some((e) => e.name === 'blast'))
  g.dispose()
})
test('standing still in the spillway is lethal, retry restores health and all ammunition', () => {
  const first = rig(4)
  first.run(60 * 42)
  assert.ok(first.m.dead)
  assert.equal(first.m.health, 0)
  first.g.dispose()
  const retry = rig(4)
  assert.equal(retry.m.health, 100)
  assert.equal(retry.props.filter((p) => p.paint === 3 && p.body.isEnabled()).length, 4)
  retry.g.dispose()
})
test('fight three waves with the gravity gun and walk through the final shutter', () => {
  const controls = rig(4)
  route[4](controls)
  const { g } = controls
  g.dispose()
})

test('the entire route can run continuously on the same world and inventory', () => {
  const controls = rig(0)
  for (const segment of route) segment(controls)
  assert.equal(controls.m.complete, true)
  controls.g.dispose()
})
test('the saw stays in a moving wooden crate and detaches on grab', () => {
  const { g, props, take, fire, run, move } = rig(4)
  const blade = props.find((p) => p.kind === 'blade')!
  const crate = props.find((p) => p.kind === 'crate' && p.at[2] === -78)!
  take(blade)
  g.pitch = 0
  run(24)
  move(-5.2, -73.38)
  assert.ok(g.gun.held === blade)
  for (let i = 0; i < 35; i++) {
    g.yaw *= 0.9
    run(1)
  }
  fire(new V().copy(crate.body.translation()).add(new V(0, 0.31, 0)))
  assert.ok(
    blade.attachment?.isValid(),
    JSON.stringify({ blade: blade.body.translation(), crate: crate.body.translation() }),
  )
  const relative = () => new V().copy(blade.body.translation()).distanceTo(crate.body.translation())
  const separation = relative()
  crate.body.applyImpulse(new V(0, 88, -105), true)
  run(34)
  assert.ok(Math.abs(relative() - separation) < 0.035)
  g.gun.grab(blade, g)
  assert.ok(!blade.attachment)
  g.dispose()
})
