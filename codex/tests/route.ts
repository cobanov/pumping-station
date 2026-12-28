// Drive the same player, gravity gun and fixed-step simulation as the animation loop.
// Each segment can also run in isolation to exercise the checkpoint constructors.
import type { Game, Input } from '../src/physics/game'
import { Vector3 as V } from 'three'
import type { Prop } from '../src/physics/room'
import { socket } from '../src/station/plan'
const assert = {
  ok(v: unknown, msg = 'Station route failed') {
    if (!v) throw new Error(msg)
  },
  equal(a: unknown, b: unknown, msg = 'Unexpected station state') {
    if (a !== b) throw new Error(msg + ' (' + a + ' / ' + b + ')')
  },
}
export function pilot(g: Game, input: Input) {
  const m = g.mission!
  // Replay the same launch spin in Node and Chrome. Restore the engine RNG
  // immediately after each batch so tooling and rendering keep their own seeds.
  let seed = 1515
  const run = (n: number) => {
    const random = Math.random
    try {
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
      for (let i = 0; i < n; i++) g.step(input)
    } finally {
      Math.random = random
    }
  }
  const aim = (v: V) => {
    const d = v.clone().sub(g.eye).normalize()
    g.yaw = Math.atan2(-d.x, -d.z)
    g.pitch = Math.asin(d.y)
  }
  const move = (x: number, z: number) => {
    const d = new V(x, 0, z)
    input.keys.add('KeyW')
    for (let j = 0; j < 360; j++) {
      const v = d.clone().sub(g.eye)
      v.y = 0
      if (v.length() < 0.83) break
      const wanted = Math.atan2(-v.x, -v.z)
      if (j === 0 && g.gun.held) {
        const delta = wanted - g.yaw
        input.keys.clear()
        const turn = Math.atan2(Math.sin(delta), Math.cos(delta))
        for (let k = 0; k < 26; k++) {
          g.yaw += turn / 26
          run(1)
        }
        input.keys.add('KeyW')
      }
      g.yaw = wanted
      run(1)
    }
    input.keys.clear()
    run(22)
    assert.ok(
      Math.hypot(g.eye.x - x, g.eye.z - z) < 0.9,
      'Walk to ' + [x, z] + ' stopped at ' + g.eye.toArray(),
    )
  }
  const take = (p: Prop) => {
    aim(new V().copy(p.body.translation()))
    input.right = input.holding = true
    run(45)
    input.holding = false
    assert.equal(g.gun.held?.collider.handle, p.collider.handle, 'grab ' + p.kind)
  }
  const drop = () => {
    input.right = true
    run(1)
  }
  const fire = (target: V) => {
    aim(target)
    run(32)
    input.left = true
    run(38)
  }
  const props = [...g.props.values()]
  run(25)
  return { g, input, m, run, aim, move, take, drop, fire, props }
}
export const route = [
  (controls: ReturnType<typeof pilot>, review = false) => {
    const { g, m, take, props, fire, move, run } = controls
    take(props[0])
    fire(new V(-1.35, 2.18, -5.92))
    run(80)
    assert.ok(m.solved)
    move(-1.35, -7.8)
    assert.equal(m.checkpoint, 1)
  },
  (controls: ReturnType<typeof pilot>, review = false) => {
    const { g, input, m, props, move, run, take, drop } = controls
    const blocks = props.filter((p) => p.kind === 'brick' && p.paint === 2)
    move(0, -12.18)
    for (const [i, p] of [blocks[0], blocks[2], blocks[3]].entries()) {
      take(p)
      g.pitch = 0.32
      const turn = ([0.7, -0.7, 0][i] - g.yaw) / 32
      for (let k = 0; k < 32; k++) {
        g.yaw += turn
        run(1)
      }
      assert.ok(g.gun.held, 'lost block ' + i)
      run(32)
      drop()
      run(85)
    }
    run(235)
    assert.ok(
      m.solved,
      JSON.stringify({
        angle: m.angle,
        weight: m.load,
        blocks: blocks.map((p) => p.body.translation()),
      }),
    )
    if (review) {
      move(-2.75, -10.36)
      controls.aim(new V(0.65, 1.48, -16.5))
      return
    }
    input.jump = true
    move(0, -15.9)
    move(0, -29.6)
    assert.equal(m.checkpoint, 2)
  },
  (controls: ReturnType<typeof pilot>, review = false) => {
    const { g, m, props, move, run, take, drop } = controls
    const drums = props.filter((p) => p.kind === 'drum' && p.paint === 2)
    move(0, -33.95)
    for (const p of [drums[2], drums[3], drums[0]]) {
      take(p)
      g.pitch = 0
      g.yaw = 0
      run(40)
      drop()
      run(160)
    }
    run(320)
    assert.ok(
      m.solved,
      JSON.stringify({ deck: m.deck, count: m.raised, drums: drums.map((p) => p.body.translation()) }),
    )
    if (review) {
      controls.aim(new V(0, 3.18, -39.3))
      return
    }
    move(0, -51.9)
    assert.equal(m.checkpoint, 3)
  },
  (controls: ReturnType<typeof pilot>, review = false) => {
    const { g, m, move, take, run, aim } = controls
    take(m.cell)
    g.pitch = 0
    for (const [x, z] of [
      [-4.48, -54.1],
      [-4.48, -60.7],
      [4.55, -60.7],
      [4.55, -68.6],
    ])
      move(x, z)
    aim(new V(...socket))
    run(90)
    assert.ok(
      m.solved,
      JSON.stringify({ eye: g.eye, cell: m.cell.body.translation(), held: g.gun.held?.kind }),
    )
    assert.ok(m.cell.sealed)
    if (review) {
      move(2.87, -66.62)
      aim(new V(...socket).add(new V(0, 0.36, 0)))
      return
    }
    move(0, -69)
    move(0, -73)
    assert.equal(m.checkpoint, 4)
  },
  (controls: ReturnType<typeof pilot>, review = false) => {
    const { g, m, props, move, input, aim, run } = controls
    let shots = 0
    for (let i = 0; i < 25 && !m.solved && !m.dead; i++) {
      if (m.arena.intermission > 0) run(Math.ceil(m.arena.intermission * 60) + 10)
      const d = m.arena.drones.find((d) => d.hp > 0)!
      const candidates = props
        .filter((p) => p.body.isEnabled() && p.at[2] < -72)
        .sort((p, b) => g.eye.distanceTo(p.body.translation()) - g.eye.distanceTo(b.body.translation()))
      for (const p of candidates) {
        aim(new V().copy(p.body.translation()))
        if (g.gun.acquire(g)?.prop !== p) continue
        input.right = input.holding = true
        for (let j = 0; j < 70 && !g.gun.held; j++) run(1)
        input.holding = false
        if (g.gun.held) break
      }
      if (!g.gun.held) break
      for (let j = 0; j < 35; j++) {
        aim(d.at.clone().add(new V(0, 0.005 * g.eye.distanceToSquared(d.at), 0)))
        run(1)
      }
      if (g.gun.held) {
        input.left = true
        shots++
      }
      run(38)
    }
    assert.ok(m.solved, JSON.stringify({ shots, kills: m.arena.kills, health: m.health }))
    assert.equal(m.arena.kills, 8)
    run(80)
    move(0, -87)
    move(-2.56, -92)
    move(-2.56, -95.6)
    move(0, -95.6)
    move(0, -97.9)
    assert.equal(m.complete, true)
  },
]
