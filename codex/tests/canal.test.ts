import test from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { Game, Input } from '../src/physics/game'
import { project } from '../src/lab/project'
import { gravelWeight, groundLattice } from '../src/lab/ground'
import { surfaces, point } from '../src/lab/layout'
await R.init()
test('the apron has a continuous blend with both endpoints and partial weights', () => {
  const ground = surfaces.find((s) => s.mat === 'mud')!
  const { coords, indices } = groundLattice(ground.w, ground.h)
  const values = coords.map(([u, v]) => {
    const p = point(ground, u, v)
    return gravelWeight(p.x, p.z)
  })
  assert.ok(values.includes(0) && values.includes(1))
  assert.ok(values.filter((a) => a > 0 && a < 1).length > 1000)
  assert.ok(indices.every((i) => i >= 0 && i < coords.length))
  assert.ok(values.every((a) => a >= 0 && a <= 1))
})
test('a projected mark crosses four charts without leaving its footprint or hitting the ceiling', () => {
  const { coords, positions, indices, charts } = project({
    at: [0, 0, 0.5],
    normal: [0, 1, 0],
    w: 1,
    h: 1,
    angle: 0.5,
  })
  assert.ok(indices.length >= 24)
  assert.ok(coords.every((a) => a >= -1e-5 && a <= 1.00001))
  assert.ok(charts.every((a) => a >= 0 && a <= 1))
  for (let i = 1; i < positions.length; i += 3) assert.ok(positions[i] < 0.005)
})
test('player can walk through the bay onto the apron and is stopped by the guardrail', () => {
  const game = new Game(
      () => {},
      () => {},
      true,
    ),
    input = new Input()
  game.yaw = Math.PI
  input.keys.add('KeyW')
  for (let i = 0; i < 185; i++) game.step(input)
  assert.ok(game.eye.z > 15 && game.eye.z < 15.84)
  assert.ok(game.grounded)
  game.dispose()
})
test('a launched crate creates a projectable contact mark at the rear shutter', () => {
  const g = new Game(
      () => {},
      () => {},
      true,
    ),
    input = new Input()
  g.yaw = 0.335
  g.pitch = -0.195
  input.right = true
  for (let j = 0; j < 60; j++) g.step(input)
  assert.equal(g.gun.held?.mass, 20)
  g.pitch = 0.046
  g.yaw = 0.185
  for (let j = 0; j < 30; j++) g.step(input)
  input.left = true
  for (let j = 0; j < 40; j++) g.step(input)
  assert.ok(
    g.marks.some(
      (hit) =>
        hit.at.z < -5.7 &&
        project({
          at: hit.at.toArray(),
          normal: hit.normal.toArray(),
          w: hit.size,
          h: hit.size,
          depth: 0.16,
        }).indices.length > 0,
    ),
  )
  g.dispose()
})
