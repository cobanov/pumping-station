import R from '@dimforge/rapier3d-compat'
import { MathUtils, Quaternion, Vector3 as V } from 'three'
import { DT, approach, tuning } from '../tuning'
import type { Game } from '../physics/game'
import { addBlock, groups, type Prop, type XYZ } from '../physics/room'
import { boards, gates, pivot, socket, spawns, tilt, waterline } from './plan'
import { Arena } from './arena'

export type EventName =
  | 'relay'
  | 'splash'
  | 'latch'
  | 'motor'
  | 'step'
  | 'charge'
  | 'shot'
  | 'blade'
  | 'break'
  | 'blast'
  | 'hit'
  | 'lost'
  | 'clear'
  | 'power'
export type Fx = { name: EventName; at: V; life: number }
const axis = new V(1, 0, 0)
const pos = (a: XYZ) => new V(...a)
const rotation = (a: number) => new Quaternion().setFromAxisAngle(axis, a)
const align = (p: Prop, at: V) => {
  p.body.setLinvel(new V(), true)
  p.body.setAngvel(new V(), true)
  p.body.setTranslation(at, true)
  p.body.setRotation(new Quaternion(), true)
  p.prev.copy(at)
  p.rot.identity()
}
export class Mission {
  game: Game
  checkpoint: number
  elapsed = 0
  stageTime = 0
  solved = false
  complete = false
  health = 100
  hurt = 0
  dead = 0
  message = ''
  messageTime = 0
  gates: R.Collider[] = []
  travel = [0, 0, 0, 0, 0]
  wood = new Map<number, XYZ>()
  ramp: R.RigidBody
  angle = -0.07
  angularSpeed = 0
  load = 0
  lift: R.RigidBody
  bridge: R.RigidBody
  deck = 1.99
  verticalSpeed = 0
  channels = new Map<Prop, number>()
  raised = 0
  cell: Prop
  effects: Fx[] = []
  arena: Arena
  stride = 0
  play: (name: EventName, at?: V) => void
  constructor(game: Game, start: number, play: Mission['play']) {
    this.game = game
    this.checkpoint = start
    this.play = play
    const [x, y, z] = spawns[start]
    game.body.setTranslation(new V(x, y + 0.92, z), true)
    game.eye.set(x, y + 1.64, z)
    game.prev.copy(game.eye)
    game.yaw = [0.335, -0.123, 0, -0.36, 0][start]
    game.pitch = [-0.19, -0.06, -0.11, -0.07, -0.038][start]
    const block = (at: XYZ, size: XYZ) => addBlock(game.world, { at, size, finish: 'door' })
    for (const [i, [x, y, z]] of gates.entries()) {
      const door = block([x, y + 1.76, z], [3.55, 3.52, i ? 0.32 : 0.18])
      if (i < start) {
        door.setEnabled(false)
        this.travel[i] = 1
      }
      this.gates.push(door)
    }
    for (const at of boards) this.wood.set(block(at, [3.45, 2.96, 0.24]).handle, at)
    const moving = (at: XYZ, size: XYZ, angle = 0) => {
      const b = game.world.createRigidBody(
        R.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(...at)
          .setRotation(rotation(angle)),
      )
      game.world.createCollider(
        R.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
          .setFriction(1.1)
          .setCollisionGroups(groups(1)),
        b,
      )
      return b
    }
    if (start >= 2) {
      this.angle = tilt
      this.load = 96
    }
    this.ramp = moving(pivot, [3.4, 0.28, 10.24], this.angle)
    game.world.createCollider(
      R.ColliderDesc.cuboid(1.69, 0.04, 0.05)
        .setTranslation(0, 0.174, 5.07)
        .setCollisionGroups(groups(1)),
      this.ramp,
    )
    if (start >= 3) this.deck = 3.1
    this.lift = moving([0, this.deck - 0.13, -39.52], [4.42, 0.26, 4.9])
    this.bridge = moving([0, start >= 3 ? 2.52 : 0, -36.08], [3.72, 0.2, 2.24], 0.405)
    this.bridge.setEnabled(start >= 3)
    const props = [...game.props.values()]
    this.cell = props.find((p) => p.kind === 'cell')!
    if (start >= 3) {
      for (const [i, p] of props
        .filter((p) => p.paint === 2 && p.kind === 'drum')
        .slice(0, 3)
        .entries()) {
        this.channels.set(p, i)
        this.pin(p, new V((i - 1) * 1.37, 2.16, -39.4))
      }
      this.raised = 3
    }
    if (start >= 4) this.pin(this.cell, pos(socket))
    this.arena = new Arena(this)
  }
  private pin(p: Prop, at: V) {
    p.sealed = true
    align(p, at)
    p.body.setBodyType(R.RigidBodyType.Fixed, true)
  }
  announce(text: string) {
    this.message = text
    this.messageTime = 2.5
  }
  effect(name: EventName, at: V) {
    this.play(name, at)
    this.effects.push({ name, at: at.clone(), life: 0 })
  }
  unlock() {
    if (this.solved) return
    this.solved = true
    this.play(this.checkpoint === 3 ? 'power' : 'relay')
    this.announce(
      ['Impact accepted', 'Ramp locked', 'Lift secured', 'Circuit restored', 'Outlet clear'][
        this.checkpoint
      ],
    )
  }
  // Sum the moments of supported loads about the x axle. The return spring and
  // hydraulic damper are integrated at 60 Hz. A pawl locks only at the upper stop.
  private balance() {
    let moment = 0
    this.load = 0
    const g = this.game
    for (const p of g.props.values()) {
      if (p === g.gun.held || p.sealed || !p.body.isEnabled()) continue
      const v = new V().copy(p.body.translation()).sub(pos(pivot)).applyQuaternion(rotation(-this.angle))
      if (
        Math.abs(v.x) > 1.76 ||
        Math.abs(v.z) > 5.24 ||
        v.y < 0.1 ||
        v.y > 0.26 + p.size[1] ||
        Math.abs(p.body.linvel().y) > 1.2
      )
        continue
      const hit = g.world.castRay(
        new R.Ray(p.body.translation(), { x: 0, y: -1, z: 0 }),
        p.size[1] + 0.24,
        true,
        undefined,
        undefined,
        p.collider,
      )
      if (hit?.collider.parent()?.handle !== this.ramp.handle) continue
      moment += v.z * p.mass
      if (v.z > 2.4) this.load += p.mass
    }
    if (g.floor?.parent()?.handle === this.ramp.handle) moment += 78 * (g.eye.z - pivot[2])
    const torque = (moment - 310) * tuning.movement.gravity - 1150 * (this.angle + 0.07)
    this.angularSpeed += (torque / 1950 - 3.8 * this.angularSpeed) * DT
    this.angle = MathUtils.clamp(this.angle + this.angularSpeed * DT, -0.07, tilt)
    if (this.angle === -0.07 || this.angle === tilt) this.angularSpeed = 0
    if (this.angle === tilt && this.load >= 96) this.unlock()
    this.ramp.setNextKinematicRotation(rotation(this.angle))
  }
  private flotation() {
    const g = this.game
    let upward = 0
    this.raised = 0
    for (const p of g.props.values()) {
      if (p.kind !== 'drum' || p.paint !== 2 || p === g.gun.held) continue
      const b = p.body,
        at = new V().copy(b.translation())
      if (at.z >= -35 || at.z <= -42 || at.y > waterline + 0.62) continue
      const v = new V().copy(b.linvel())

      const submerged = MathUtils.clamp((waterline + 0.67 - at.y) / 1.34, 0, 1)
      // Displaced water supports free drums. The intake draws them under the
      // platform through the closest unused guide, where buoyancy lifts the deck.
      if (!this.channels.has(p) && Math.abs(at.x) < 2.55 && this.channels.size < 3) {
        const slot = [0, 1, 2]
          .filter((i) => ![...this.channels.values()].includes(i))
          .sort((a, b) => Math.abs((a - 1) * 1.37 - at.x) - Math.abs((b - 1) * 1.37 - at.x))[0]
        this.channels.set(p, slot)
        this.effect('splash', at.clone().setY(waterline))
        p.sealed = true
        b.setEnabledRotations(false, false, false, true)
        b.setRotation(new Quaternion(), true)
      }
      const ch = this.channels.get(p)
      if (ch === undefined) {
        v.multiplyScalar(0.94)
        v.y += submerged * 3.4 * tuning.movement.gravity * DT
        v.x -= at.x * 0.45 * DT
        v.z += (-36 - at.z) * 0.44 * DT
        b.setLinvel(v, true)
        continue
      }
      const x = (ch - 1) * 1.37
      const target = new V(x, 0.62, -39.4)
      if (at.z > -37.8) {
        target.z = at.y > 0.94 || Math.abs(at.x - x) > 0.32 ? -36.1 : -38.5
      }
      const seated = at.z < -38.2
      const velocity = target.sub(at).multiplyScalar(4.2).clampLength(0, 3.3)
      if (seated) {
        const displaced = 1000 * Math.PI * 0.44 ** 2 * 1.34 * submerged
        velocity.y = MathUtils.clamp(
          v.y * 0.81 + (displaced / p.mass - 1) * tuning.movement.gravity * DT,
          0,
          2.25,
        )
        if (at.y + 0.98 >= this.deck - 0.07) {
          upward += Math.max(0, displaced - p.mass)
          this.raised++
        }
      }
      b.setLinvel(velocity, true)
    }
    const net = (upward - 190) * tuning.movement.gravity
    this.verticalSpeed = MathUtils.clamp(
      this.verticalSpeed + DT * (net / 330 - 5 * this.verticalSpeed),
      -0.4,
      0.58,
    )
    this.deck = MathUtils.clamp(
      this.deck + this.verticalSpeed * DT,
      1.99,
      this.raised >= 3 ? 3.1 : 1.99 + 0.29 * this.raised,
    )
    if (this.deck === 3.1) {
      this.unlock()
      for (const [p, i] of this.channels) this.pin(p, new V((i - 1) * 1.37, 2.16, -39.4))
    }
    this.lift.setNextKinematicTranslation(new V(0, this.deck - 0.13, -39.52))
  }
  private power() {
    const at = new V().copy(this.cell.body.translation())
    if (at.distanceTo(pos(socket)) > 0.85 || this.game.gun.held !== this.cell) return
    this.game.gun.drop(true)
    this.pin(this.cell, pos(socket))
    this.effect('power', pos(socket))
    this.unlock()
  }
  contact(p: Prop, other: number, impulse: number) {
    if (p === this.game.gun.held || p.sealed) return
    if (this.checkpoint === 0 && other === this.gates[0].handle && impulse > p.mass * 3.1) {
      const c = p.body.translation()
      if (Math.hypot(c.x + 1.35, c.y - 1.74) < 1.24) this.unlock()
      else this.announce('Aim for the centre of the rings')
    }
    if (this.checkpoint === 4) this.arena.contact(p, other, impulse)
  }
  damage(n: number) {
    if (this.hurt > 0.25 || this.dead > 0 || this.complete) return
    this.health = Math.max(0, this.health - n)
    this.hurt = 0.54
    this.play('hit')
    if (!this.health) {
      this.dead = 1.72
      this.play('lost')
    }
  }
  before() {
    if (this.complete || this.dead > 0) return
    this.elapsed += DT
    this.stageTime += DT
    this.messageTime -= DT
    this.hurt = Math.max(0, this.hurt - DT)
    this.effects = this.effects.filter((e) => (e.life += DT) < 1.05)
    if (this.checkpoint === 1 && !this.solved) this.balance()
    if (this.checkpoint === 2 && !this.solved) this.flotation()
    if (this.deck === 3.1) {
      if (this.lift.isKinematic() && Math.abs(this.lift.translation().y - 2.97) < 1e-4) {
        this.lift.setBodyType(R.RigidBodyType.Fixed, true)
      }
      if (!this.bridge.isEnabled()) this.bridge.setEnabled(true)
      const at = new V().copy(this.bridge.translation())
      at.y = approach(at.y, 2.52, DT * 2.6)
      this.bridge.setNextKinematicTranslation(at)
    }
    if (this.checkpoint === 3 && !this.solved) this.power()
    if (this.solved) {
      const i = this.checkpoint
      this.travel[i] = Math.min(1, this.travel[i] + DT * 0.8)
      if (this.travel[i] > 0.62 && this.gates[i].isEnabled()) this.gates[i].setEnabled(false)
    }
  }
  after() {
    const g = this.game,
      z = g.eye.z,
      feet = g.body.translation().y - g.h / 2
    if (g.steps - this.stride > 4.6) {
      this.stride = g.steps
      this.play('step')
    }
    if (this.checkpoint === 4 && !this.solved) this.arena.step()
    if ((feet < 1.45 && z < -34.9 && z > -42.2) || feet < -1.5) {
      this.play('splash')
      g.gun.drop(true)
      g.body.setTranslation(new V(0, 2.2 + g.h / 2 + 0.02, -32.35), true)
      if (feet < -1.5)
        g.body.setTranslation(pos(spawns[this.checkpoint]).add(new V(0, g.h / 2 + 0.02, 0)), true)
      g.velocity.set(0, 0, 0)
      g.eye.copy(g.body.translation()).add(new V(0, g.h / 2 - 0.17, 0))
      g.prev.copy(g.eye)
      g.yaw = 0
      g.pitch = -0.16
      this.announce('Back on the quay')
      return
    }
    if (this.solved && z < gates[this.checkpoint][2] - 0.66) {
      if (this.checkpoint === 4) {
        this.complete = true
        this.play('clear')
        return
      }
      this.checkpoint++
      this.solved = false
      this.stageTime = 0
      this.announce('Checkpoint saved')
      this.play('latch')
    }
  }
  get goal() {
    if (this.solved)
      return [
        'Enter the counterweight hall',
        'Jump over the load and climb the ramp',
        'Cross the raised platform',
        'Enter the spillway',
        'Leave through the outlet',
      ][this.checkpoint]
    switch (this.checkpoint) {
      case 0:
        return this.game.gun.held
          ? 'Launch at the centre of the rings'
          : 'Grab a crate and hit the target on the shutter'
      case 1:
        return this.load >= 96
          ? 'Shift the weight closer to the striped edge'
          : 'Load the near end of the ramp  ·  ' + this.load + ' / 96 kg'
      case 2:
        return this.channels.size === 3
          ? 'Wait for the lift to lock'
          : 'Float drums under the platform  ·  ' + this.channels.size + ' / 3'
      case 3:
        return this.game.gun.held === this.cell
          ? 'Carry the cell to the matching socket'
          : 'Find the amber power cell'
      default:
        return this.arena.goal
    }
  }
}
