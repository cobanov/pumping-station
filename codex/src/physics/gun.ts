import R from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 as V, MathUtils } from 'three'
import { tuning as t, DT, RAD, approach } from '../tuning'
import { groups, type Prop } from './room'
export type Aim = { eye: V; yaw: number; pitch: number; floor?: R.Collider | null }
export type Cue = 'launch' | 'punt' | 'drop' | 'grab' | 'pull' | 'dry'
type Hit = { prop: Prop; point: V; distance: number }
const up = new V(0, 1, 0),
  identity = new Quaternion()
const vec = (v: R.Vector) => new V(v.x, v.y, v.z)
const turn = (yaw: number) => new Quaternion().setFromAxisAngle(up, yaw)
export const direction = (a: Aim, pitch = a.pitch) =>
  new V(-Math.sin(a.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(a.yaw) * Math.cos(pitch))
export function launchSpeed(mass: number) {
  const l = t.launch
  return MathUtils.lerp(l.lightSpeed, l.heavySpeed, MathUtils.smoothstep(mass, l.lightMass, l.heavyMass))
}
export function extent(p: Prop, view: V) {
  const d = view.clone().applyQuaternion(new Quaternion().copy(p.body.rotation()).invert())
  const [x, y, z] = p.size
  return (
    0.5 *
    (Math.abs(d.y) * y +
      (p.kind === 'drum' || p.kind === 'blade'
        ? Math.hypot(d.x, d.z) * x
        : Math.abs(d.x) * x + Math.abs(d.z) * z))
  )
}
export class Gun {
  held?: Prop
  focus?: Hit
  pulling?: Prop
  target = new V()
  error = 0
  contact = 1
  cooldown = 0
  private age = 0
  private pulse = 0
  private relative = new Quaternion()
  private saved = { linear: 0, angular: 0, ccd: false }
  private separated = new Set<Prop>()
  constructor(
    readonly world: R.World,
    readonly props: Map<number, Prop>,
    readonly player: R.Collider,
    readonly cue: (c: Cue) => void = () => {},
  ) {}

  private allowed(p: Prop | undefined, a: Aim): p is Prop {
    return (
      !!p &&
      !p.sealed &&
      p.body.isEnabled() &&
      p.mass <= t.trace.maxMass &&
      p.collider.handle !== a.floor?.handle
    )
  }

  private trace(a: Aim, length: number, half = 0): Hit | undefined {
    const dir = direction(a)
    const result = half
      ? this.world.castShape(
          a.eye,
          identity,
          dir,
          new R.Cuboid(half, half, half),
          0,
          length,
          true,
          undefined,
          undefined,
          this.player,
        )
      : this.world.castRay(new R.Ray(a.eye, dir), length, true, undefined, undefined, this.player)
    if (!result) return
    const prop = this.props.get(result.collider.handle)
    if (!this.allowed(prop, a)) return
    const distance = 'time_of_impact' in result ? result.time_of_impact : result.timeOfImpact
    const center = dir.multiplyScalar(distance).add(a.eye)
    // The support witness on a face can be an arbitrary corner. Project the trace
    // center onto that face to preserve the actual moment arm of a centered shot.
    const point = half ? prop.collider.projectPoint(center, false)?.point : center
    return { prop, point: point ? vec(point) : center, distance }
  }

  acquire(a: Aim) {
    const g = t.trace
    const hit = this.trace(a, g.reach) ?? this.trace(a, g.reach, g.grabBox)
    if (hit) return hit
    let best: Hit | undefined
    const view = direction(a)
    for (const p of this.props.values()) {
      if (!this.allowed(p, a)) continue
      const point = vec(p.body.translation()),
        dir = point.clone().sub(a.eye),
        distance = dir.length()
      if (
        distance > g.grabRange ||
        (best && distance >= best.distance) ||
        dir.normalize().dot(view) <= g.coneDot
      )
        continue
      const visible = this.world.castRay(
        new R.Ray(a.eye, dir),
        distance,
        true,
        undefined,
        undefined,
        this.player,
      )
      if (visible?.collider.handle === p.collider.handle) best = { prop: p, point, distance }
    }
    return best
  }

  grab(p: Prop, a: Aim) {
    if (!this.allowed(p, a) || this.held) return
    this.freeBlade(p)
    this.held = p
    this.pulling = undefined
    this.separated.delete(p)
    this.age = this.error = 0
    this.contact = 1
    this.relative.copy(p.body.rotation()).premultiply(turn(-a.yaw))
    const b = p.body
    this.saved = { linear: b.linearDamping(), angular: b.angularDamping(), ccd: b.isCcdEnabled() }
    p.collider.setMass(t.hold.mass)
    b.recomputeMassPropertiesFromColliders()
    b.setAngularDamping(t.hold.angularDamping)
    b.setLinearDamping(t.hold.linearDamping)
    p.collider.setCollisionGroups(groups(2, 3))
    b.enableCcd(true)
    b.wakeUp()
    this.cue('grab')
  }

  private freeBlade(p: Prop) {
    if (!p.embedded) return
    if (p.attachment) {
      this.world.removeImpulseJoint(p.attachment, true)
      p.attachment = undefined
    } else p.body.setBodyType(R.RigidBodyType.Dynamic, true)
    p.embedded = false
  }
  drop(quiet = false) {
    const p = this.held
    if (!p) return
    this.held = undefined
    const b = p.body
    p.collider.setMass(p.mass)
    b.recomputeMassPropertiesFromColliders()
    b.setAngularDamping(this.saved.angular)
    b.setLinearDamping(this.saved.linear)
    b.enableCcd(this.saved.ccd)
    b.setLinvel(vec(b.linvel()).clampLength(0, t.hold.dropSpeed), true)
    b.setAngvel(vec(b.angvel()).clampLength(0, t.hold.dropSpin * RAD), true)
    this.separated.add(p)
    this.restoreCollisions()
    if (!quiet) this.cue('drop')
  }

  restoreCollisions() {
    for (const p of this.separated) {
      const c = this.player
      if (p.collider.intersectsShape(c.shape, c.translation(), c.rotation())) continue
      p.collider.setCollisionGroups(groups(2))
      this.separated.delete(p)
    }
  }

  fire(a: Aim) {
    if (this.cooldown > 0) return
    this.pulling = undefined
    const dir = direction(a),
      l = t.launch
    if (this.held) {
      const p = this.held,
        b = p.body
      this.drop(true)
      b.enableCcd(true)
      b.setLinvel(new V(), true)
      b.setAngvel(new V(), true)
      b.setLinvel(dir.multiplyScalar(launchSpeed(p.mass)), true)
      const spin = () => MathUtils.randFloatSpread(2 * l.spin) * RAD
      b.setAngvel(new V(spin(), spin(), spin()), true)
      this.cue('launch')
    } else {
      const hit = this.trace(a, l.puntRange, l.puntBox) ?? this.trace(a, l.puntRange)
      if (!hit) {
        this.cue('dry')
        return
      }
      const { prop: p, point } = hit
      this.freeBlade(p)
      if (dir.y < 0) dir.y *= -l.hop
      p.body.enableCcd(true)
      p.body.applyImpulse(dir.clone().multiplyScalar(l.center), true)
      p.body.applyImpulseAtPoint(dir.multiplyScalar(l.edge * Math.min(p.mass, l.massCap)), point, true)
      this.cue('punt')
    }
    this.cooldown = t.feedback.cooldown
  }

  private pull(a: Aim) {
    const p = this.pulling,
      g = t.trace
    if (!this.allowed(p, a)) {
      this.pulling = undefined
      return
    }
    const delta = vec(p.body.translation()).sub(a.eye),
      distance = delta.length()
    const ray = this.world.castRay(
      new R.Ray(a.eye, delta.normalize()),
      g.reach,
      true,
      undefined,
      undefined,
      this.player,
    )
    if (!ray || ray.collider.handle !== p.collider.handle || delta.dot(direction(a)) < g.coneDot) {
      this.pulling = undefined
      return
    }
    if (distance <= g.grabRange || ray.timeOfImpact <= g.grabRange) {
      this.grab(p, a)
      return
    }
    this.pulse -= DT
    if (this.pulse > 1e-6) return
    this.pulse = Math.max(g.pullInterval, DT)
    const scale = p.mass < g.pullThreshold ? (p.mass + g.pullOffset) / g.pullThreshold : 1
    this.freeBlade(p)
    p.body.applyImpulse(delta.multiplyScalar(-g.pullImpulse * scale), true)
    this.cue('pull')
  }

  private obstructed(p: Prop) {
    let touching = false
    this.world.contactPairsWith(p.collider, (c) => {
      if (c.handle === this.player.handle || (this.props.get(c.handle)?.mass ?? Infinity) <= p.mass)
        return
      this.world.contactPair(p.collider, c, (m) => {
        if (m.numSolverContacts() > 0) touching = true
      })
    })
    return touching
  }

  private drive(a: Aim, p: Prop) {
    const b = p.body,
      h = t.hold
    if (p.collider.handle === a.floor?.handle) {
      this.drop()
      return
    }
    // Update live inspector changes without losing the original release settings.
    if (Math.abs(b.mass() - h.mass) > 1e-5) {
      p.collider.setMass(h.mass)
      b.recomputeMassPropertiesFromColliders()
    }
    if (Math.abs(b.angularDamping() - h.angularDamping) > 1e-5) b.setAngularDamping(h.angularDamping)
    if (Math.abs(b.linearDamping() - h.linearDamping) > 1e-5) b.setLinearDamping(h.linearDamping)
    const view = direction(a, MathUtils.clamp(a.pitch, -h.pitch * RAD, h.pitch * RAD))
    const r = h.radius + extent(p, view),
      length = h.clearance + 2 * r
    const wall = this.world.castRay(
      new R.Ray(a.eye, view),
      length * 0.5,
      true,
      R.QueryFilterFlags.ONLY_FIXED,
    )
    this.target
      .copy(view)
      .multiplyScalar(wall ? h.blockedFraction * r : h.clearance + r)
      .add(a.eye)
    const delta = this.target.clone().sub(b.translation())
    this.age += DT
    this.error = MathUtils.lerp(this.error, delta.length(), 1 - Math.exp(-DT / h.smoothing))
    if (this.age + 1e-6 >= h.grace && this.error > h.errorLimit) {
      this.drop()
      return
    }
    this.contact = approach(this.contact, this.obstructed(p) ? h.contactMin : 1, h.contactRate * DT)
    const q = turn(a.yaw)
      .multiply(this.relative)
      .multiply(new Quaternion().copy(b.rotation()).invert())
      .normalize()
    // Shortest arc in world space, using the quaternion logarithm.
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w)
    const axis = new V(q.x, q.y, q.z)
    const angle = 2 * Math.atan2(axis.length(), q.w)
    const cap = h.spin * RAD * Math.pow(this.contact, h.exponent)
    b.setAngvel(axis.normalize().multiplyScalar(Math.min(angle / DT, cap)), true)
    const velocity = delta.multiplyScalar(1 / DT).clampLength(0, h.speed)
    // Clip just the part of this step that would go through a solid plane.
    // Repeated full-speed impacts against the same wall excite the solver.
    if (velocity.lengthSq() > 1e-8) {
      const hit = this.world.castShape(
        b.translation(),
        b.rotation(),
        velocity,
        p.collider.shape,
        0,
        DT,
        false,
        R.QueryFilterFlags.ONLY_FIXED,
        undefined,
        this.player,
      )
      if (hit) {
        const normal = vec(hit.normal1)
        velocity.addScaledVector(
          normal,
          -Math.min(velocity.dot(normal), 0) * (1 - hit.time_of_impact / DT),
        )
      }
    }
    b.setLinvel(velocity, true)
  }

  step(a: Aim, rightPress: boolean, rightDown: boolean, leftPress: boolean) {
    this.cooldown = Math.max(0, this.cooldown - DT)
    if (this.cooldown < 1e-6) this.cooldown = 0
    this.restoreCollisions()
    this.focus = this.held ? undefined : this.acquire(a)
    if (rightPress && !this.cooldown) {
      if (this.held) this.drop()
      else if (this.focus) {
        if (this.focus.distance <= t.trace.grabRange) this.grab(this.focus.prop, a)
        else {
          this.pulling = this.focus.prop
          this.pulse = 0
        }
      } else this.cue('dry')
    }
    if (this.pulling && (rightDown || rightPress)) this.pull(a)
    else this.pulling = undefined
    if (leftPress) this.fire(a)
    if (this.held) this.drive(a, this.held)
  }
}
