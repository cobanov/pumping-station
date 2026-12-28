import { Mission } from '../station/mission'
import { supplies, gates } from '../station/plan'
import { solids } from '../lab/layout'
import R from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 as V, MathUtils } from 'three'
import { tuning as t, DT, approach } from '../tuning'
import { addBlock, addProp, blocks, overhead, items, groups, PLAYER, type Prop, type Kind } from './room'
import { Gun, type Cue } from './gun'
export class Input {
  keys = new Set<string>()
  left = false
  right = false
  holding = false
  jump = false
  clear() {
    this.keys.clear()
    this.left = this.right = this.jump = this.holding = false
  }
}
const height = 1.8,
  low = 1.13,
  radius = 0.32
const capsule = (h: number) => new R.Capsule(h / 2 - radius, radius)
export class Game {
  world = new R.World({ x: 0, y: -t.movement.gravity, z: 0 })
  events = new R.EventQueue(true)
  body = this.world.createRigidBody(
    R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.92, 9.65),
  )
  player = this.world.createCollider(
    new R.ColliderDesc(capsule(height)).setCollisionGroups(groups(PLAYER)),
    this.body,
  )
  controller = this.world.createCharacterController(0.012)
  marks: { at: V; normal: V; size: number }[] = []
  props = new Map<number, Prop>()
  gun: Gun
  yaw = 0
  pitch = -0.18
  velocity = new V()
  grounded = false
  crouched = false
  floor?: R.Collider
  eye = new V(0, 1.64, 9.65)
  prev = this.eye.clone()
  mission?: Mission
  steps = 0
  constructor(
    cue: (name: Cue) => void,
    readonly impact: (kind: Kind, strength: number, distance: number) => void,
    readonly lab = false,
    start?: number,
    play: Mission['play'] = () => {},
  ) {
    this.world.timestep = DT
    this.world.numSolverIterations = 8
    this.world.maxCcdSubsteps = 4
    if (start !== undefined) this.controller.setNormalNudgeFactor(0.002)
    this.controller.enableSnapToGround(0.22)
    this.controller.setApplyImpulsesToDynamicBodies(true)
    this.controller.setCharacterMass(78)
    if (lab) {
      this.body.setTranslation(new V(0.8, 0.92, 5.45), true)
      this.eye.set(0.8, 1.64, 5.45)
      this.prev.copy(this.eye)
      this.yaw = 0.091
      this.pitch = -0.078
      for (const b of solids) {
        // Retaining walls are flush with the deck. Keep the top contact on a
        // single collider so it cannot alternate between co-planar surfaces.
        const retaining = b.at[2] === -42.15 || b.at[2] === -34.85 || b.at[2] === -23.25
        addBlock(this.world, {
          ...b,
          at: retaining ? [b.at[0], b.at[1] - 0.08, b.at[2]] : b.at,
          finish: 'wall',
        })
      }
      if (start === undefined)
        addBlock(this.world, {
          at: [gates[0][0], 1.76, gates[0][2]],
          size: [3.55, 3.52, 0.18],
          finish: 'door',
        })
    } else for (const b of [...blocks, ...overhead]) addBlock(this.world, b)
    const arrangement = [
      [0, -1.05, 0.16, -0.24],
      [1, 2.38, -2.32, 0.32],
      [5, 3.05, -3.04, -0.35],
      [2, -3.56, -1.81, 0.24],
      [3, -3.28, -0.72, -0.31],
      [7, -3.98, -3.65, 0.29],
      [4, 2.17, 0.61, 0.36],
    ]
    const inventory = lab
      ? arrangement.map(([id, x, z, yaw]) => {
          const s = items[id]
          return { ...s, at: [x, s.size[1] / 2 + 0.002, z] as [number, number, number], yaw }
        })
      : items
    for (const s of start === undefined ? inventory : [...inventory, ...supplies]) {
      const p = addProp(this.world, s)
      this.props.set(p.collider.handle, p)
    }
    this.gun = new Gun(this.world, this.props, this.player, cue)
    if (lab && start !== undefined) this.mission = new Mission(this, start, play)
    this.world.step()
  }
  get h() {
    return this.crouched ? low : height
  }
  private duck(down: boolean) {
    if (this.crouched === down) return
    const h = down ? low : height,
      pos = new V().copy(this.body.translation())
    pos.y += (h - this.h) / 2
    if (
      !down &&
      this.world.intersectionWithShape(
        pos,
        new Quaternion(),
        capsule(h),
        undefined,
        groups(PLAYER),
        this.player,
      )
    )
      return
    this.body.setTranslation(pos, true)
    this.player.setShape(capsule(h))
    this.world.propagateModifiedBodyPositionsToColliders()
    this.crouched = down
  }
  private move(i: Input) {
    const m = t.movement,
      key = (k: string) => Number(i.keys.has(k))
    this.duck(!!(key('ControlLeft') || key('KeyC') || key('ControlRight')))
    const sprint = key('ShiftLeft') || key('ShiftRight')
    const max = this.crouched
      ? m.crouchSpeed
      : this.gun.held
        ? MathUtils.lerp(m.walk, t.hold.heavySpeed, Math.min(1, this.gun.held.mass / t.trace.maxMass))
        : sprint
          ? m.sprint
          : m.walk
    const wish = new V(key('KeyD') - key('KeyA'), 0, key('KeyS') - key('KeyW'))
      .normalize()
      .applyAxisAngle(new V(0, 1, 0), this.yaw)
    const v = this.velocity
    if (i.jump && this.grounded) {
      v.y = m.jump
      this.grounded = false
    }
    if (this.grounded) {
      v.y = 0
      const speed = v.length()
      if (speed > 0)
        v.multiplyScalar(Math.max(0, 1 - (m.friction * Math.max(speed, m.stopSpeed) * DT) / speed))
    }
    const add = (this.grounded ? max : Math.min(max, m.airCap)) - v.dot(wish)
    if (add > 0)
      v.addScaledVector(
        wish,
        Math.min(add, (this.grounded ? m.acceleration : m.airAcceleration) * max * DT),
      )
    const speed = Math.hypot(v.x, v.z)
    if (this.grounded && speed > max) {
      v.x *= max / speed
      v.z *= max / speed
    }
    v.y -= m.gravity * DT
    const k = this.controller
    if (this.grounded) k.enableAutostep(m.step, 0.18, true)
    else k.disableAutostep()
    const movementRequest = v.clone().multiplyScalar(DT)
    k.computeColliderMovement(this.player, movementRequest, undefined, groups(PLAYER))
    // At a lip Rapier may repeatedly report the same support at zero distance.
    // Resolve that case with one tangent sweep on the actual walkable contact.
    if (
      this.mission &&
      this.grounded &&
      k.numComputedCollisions() &&
      Math.hypot(k.computedMovement().x, k.computedMovement().z) < 1e-5 &&
      Math.hypot(v.x, v.z) > 0.01
    ) {
      const n = k.computedCollision(0)!.normal1
      if (n.y > 0.71) {
        movementRequest.y =
          Math.max(0, -(n.x * movementRequest.x + n.z * movementRequest.z) / n.y) + 0.003
        k.computeColliderMovement(this.player, movementRequest, undefined, groups(PLAYER))
      }
    }
    const movement = k.computedMovement()
    this.grounded = k.computedGrounded() && v.y <= 0
    this.floor = undefined
    for (let j = 0; j < k.numComputedCollisions(); j++) {
      const c = k.computedCollision(j)
      if (!c) continue
      if (c.normal1.y > 0.55 && c.collider) this.floor = c.collider
      if (c.normal1.y < -0.5 && v.y > 0) v.y = 0
      if (Math.abs(c.normal1.y) < 0.12) {
        const n = new V().copy(c.normal1)
        v.addScaledVector(n, -Math.min(0, n.dot(v)))
      }
    }
    if (this.grounded) v.y = 0
    const next = new V().copy(this.body.translation()).add(movement)
    this.body.setNextKinematicTranslation(next)
    const feet = next.y - this.h / 2
    const held = this.gun.held
    if (held) {
      const d = held.collider.castRay(
        new R.Ray({ x: next.x, y: feet + 0.1, z: next.z }, { x: 0, y: -1, z: 0 }),
        0.16,
        false,
      )
      if (d >= 0 && d <= 0.16) this.floor = held.collider
    }
    this.prev.copy(this.eye)
    this.eye.copy(next)
    this.eye.y = approach(
      this.prev.y,
      feet + this.h - 0.17,
      Math.max(0.085, Math.abs(movement.y) * (this.grounded ? 0.35 : 1)),
    )
    this.steps += Math.hypot(movement.x, movement.z) * (this.grounded ? 2.7 : 0)
  }
  step(i: Input) {
    this.world.gravity.y = -t.movement.gravity
    if (this.mission?.complete || this.mission?.dead) return
    this.move(i)
    for (const p of this.props.values()) {
      // Return props thrown over the quay, outside the playable footprint.
      if (this.lab && !p.sealed && p.body.translation().y < -4) {
        p.body.setTranslation(new V(...p.at), true)
        p.body.setLinvel(new V(), true)
        p.body.setAngvel(new V(), true)
      }
      p.prev.copy(p.body.translation())
      p.rot.copy(p.body.rotation())
      p.cooldown -= DT
    }
    this.gun.step(this, i.right, i.holding, i.left)
    i.right = i.left = i.jump = false
    this.mission?.before()
    this.world.step(this.events)
    const contacts: [Prop, number, number][] = []
    this.events.drainContactForceEvents((e) => {
      const a = this.props.get(e.collider1()),
        b = this.props.get(e.collider2())
      const impulse = e.totalForceMagnitude() * DT
      // Only the practice target, saws and fuel drums consume collision events.
      if (this.mission && (this.mission.checkpoint === 0 || this.mission.checkpoint === 4)) {
        if (a && impulse > 2 * a.mass) contacts.push([a, e.collider2(), impulse])
        if (b && impulse > 2 * b.mass) contacts.push([b, e.collider1(), impulse])
      }
      const p = a ?? b
      if (!p || p.cooldown > 0 || p === this.gun.held) return
      const excess = impulse - p.mass * t.movement.gravity * DT * 1.6
      if (excess < Math.max(t.feedback.impactThreshold, p.mass * 0.3)) return
      this.impact(p.kind, excess, this.eye.distanceTo(p.body.translation()))
      if (this.lab && excess > Math.max(12, p.mass * 2.35)) {
        const other = this.world.getCollider(
          p.collider.handle === e.collider1() ? e.collider2() : e.collider1(),
        )
        if (!other.parent()) {
          const size = MathUtils.clamp(Math.sqrt(excess) * 0.026, 0.23, 0.77)
          let point: V | undefined
          this.world.contactPair(p.collider, other, (m) => {
            const pos = m.numSolverContacts() ? m.solverContactPoint(0) : null
            if (pos) point = new V().copy(pos)
          })
          // CCD can separate a fast projectile before the contact event drains.
          // Project onto the collider that actually reported the impulse.
          const witness = other.projectPoint(point ?? p.prev, false)
          if (witness) {
            const at = new V().copy(witness.point)
            const dir = at.clone().sub(p.prev).normalize()
            const hit = other.castRayAndGetNormal(
              new R.Ray(p.prev, dir),
              p.prev.distanceTo(at) + 0.01,
              false,
            )
            const normal = hit ? new V().copy(hit.normal) : dir.negate()
            if (normal.lengthSq() > 0.9) this.marks.push({ at, normal, size })
          }
        }
      }
      p.cooldown = 0.14
    })
    // Body mutations are deferred until Rapier has released its contact event borrow.
    for (const c of contacts) this.mission!.contact(...c)
    this.mission?.after()
  }
  dispose() {
    this.events.free()
    this.world.free()
  }
}
