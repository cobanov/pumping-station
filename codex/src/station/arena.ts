import R from '@dimforge/rapier3d-compat'
import { Line3, Quaternion, Vector3 as V } from 'three'
import type { Prop } from '../physics/room'
import { DT } from '../tuning'
import type { Mission } from './mission'

export type Drone = {
  at: V
  aim: V
  hp: number
  cooldown: number
  flash: number
  shot: number
  armored: boolean
}
const waves = [2, 3, 3]
export class Arena {
  drones: Drone[] = []
  wave = 0
  intermission = 0
  kills = 0
  clock = 0
  m: Mission
  constructor(m: Mission) {
    this.m = m
  }
  get goal() {
    const count = this.drones.reduce((n, d) => n + Number(d.hp > 0), 0)
    const status = this.intermission > 0 ? 'Incoming' : count + (count === 1 ? ' drone' : ' drones')
    return 'Wave ' + (this.wave + 1) + ' / 3   ·   ' + status
  }
  private launch() {
    this.clock = 0
    this.drones = Array.from({ length: waves[this.wave] }, (_, i) => {
      const armored = this.wave === 2 && i !== 1
      return {
        at: new V((i - 0.5 * (waves[this.wave] - 1)) * 5, 6, -86),
        aim: new V(),
        hp: armored ? 2 : 1,
        cooldown: 4.3 + i * 1.65,
        flash: 0,
        shot: 0,
        armored,
      }
    })
    this.m.play('motor')
  }
  private hit(d: Drone, n: number) {
    if (!d.hp || d.flash > 0) return
    d.flash = 0.27
    d.hp = Math.max(0, d.hp - n)
    if (!d.hp) this.kills++
    this.m.effect(d.hp ? 'blade' : 'break', d.at)
  }
  private blast(barrel: Prop) {
    const m = this.m,
      g = m.game
    if (!barrel.body.isEnabled() || g.gun.held === barrel) return
    const at = new V().copy(barrel.body.translation())
    barrel.body.setEnabled(false)
    barrel.sealed = true
    m.effect('blast', at)
    for (const d of this.drones) if (d.at.distanceTo(at) < 6.4) this.hit(d, 3)
    if (g.eye.distanceTo(at) < 4.6) m.damage(34)
    for (const p of g.props.values()) {
      if (p.sealed || p.embedded || p === g.gun.held || !p.body.isEnabled()) continue
      const v = new V().copy(p.body.translation()).sub(at)
      const distance = v.length()
      if (distance > 6) continue
      if (p.paint === 3 && distance < 3.85) this.blast(p)
      else {
        v.y += 0.65
        p.body.enableCcd(true)
        p.body.applyImpulse(v.normalize().multiplyScalar(p.mass * (6 - distance) * 3.5), true)
      }
    }
  }
  contact(p: Prop, other: number, impulse: number) {
    if (p.paint === 3 && impulse > p.mass * 6.3) this.blast(p)
    if (p.kind === 'blade' && !p.embedded && impulse > p.mass * 2.2) {
      const wall = this.m.wood.get(other)
      const g = this.m.game
      const crate = g.props.get(other)
      if (crate?.kind === 'crate' && crate !== g.gun.held && p.body.isCcdEnabled()) {
        // Plant the cutting edge in the contacted face. Express the joint in
        // the crate's own frame so the blade follows subsequent rotation.
        const center = new V().copy(crate.body.translation())
        const q = new Quaternion().copy(crate.body.rotation())
        const inverse = q.clone().invert()
        const local = p.prev.clone().sub(center).applyQuaternion(inverse)
        const axis = local.toArray().map(Math.abs)
        const face = axis.indexOf(Math.max(...axis))
        const radius = crate.size[face] * 0.5
        const sign = Math.sign(local.getComponent(face)) || 1
        local.clampScalar(-radius, radius)
        local.setComponent(face, (radius + 0.26) * sign)
        const frame = new Quaternion()
        if (face === 1) frame.setFromAxisAngle(new V(1, 0, 0), Math.PI / 2)
        const at = local.clone().applyQuaternion(q).add(center)
        p.body.setTranslation(at, true)
        p.body.setRotation(q.multiply(frame), true)
        p.body.setLinvel(crate.body.linvel(), true)
        p.body.setAngvel(crate.body.angvel(), true)
        const bolt = R.JointData.fixed(local, frame, new V(), new Quaternion())
        p.attachment = g.world.createImpulseJoint(bolt, crate.body, p.body, true)
        p.attachment.setContactsEnabled(false)
        p.embedded = true
        this.m.effect('blade', at)
        return
      }
      if (!wall) return
      const v = new V().copy(p.body.translation())
      v.z = wall[2] + Math.sign(p.prev.z - wall[2]) * 0.37
      p.body.setTranslation(v, true)
      p.body.setRotation(new Quaternion().setFromAxisAngle(new V(0, 0, 1), 0.12), true)
      p.body.setLinvel(new V(), true)
      p.body.setAngvel(new V(), true)
      p.body.setBodyType(R.RigidBodyType.Fixed, true)
      p.embedded = true
      this.m.effect('blade', v)
    }
  }
  step() {
    const m = this.m,
      g = m.game
    if (this.intermission > 0) {
      this.intermission -= DT
      if (this.intermission <= 0) this.launch()
      return
    }
    if (!this.drones.length) this.launch()
    this.clock += DT
    for (const [i, d] of this.drones.entries()) {
      if (!d.hp) continue
      d.flash = Math.max(0, d.flash - DT)
      d.shot = Math.max(0, d.shot - DT)
      d.cooldown -= DT
      const phase = i * 2.47 + this.wave * 1.08
      if (d.cooldown > 0.92) {
        const x = (i - (this.drones.length - 1) / 2) * 4.9 + 2.18 * Math.sin(this.clock * 0.67 + phase)
        const y = 5.76 + 0.83 * Math.sin(this.clock * 1.43 + phase)
        const z = -83.25 + 3.54 * Math.sin(this.clock * 0.59 + phase)
        d.at.lerp(new V(x, y, z), 0.047)
        if (!d.shot) d.aim.copy(g.eye).add(new V(0, -0.4, 0))
        if (d.cooldown - DT <= 0.92) m.play('charge', d.at)
      } else if (d.cooldown <= 0) {
        // Each burst is telegraphed. The locked ray can miss, or be stopped by a crate.
        const ray = new R.Ray(d.at, d.aim.clone().sub(d.at).normalize())
        const hit = g.world.castRay(ray, 32, true)
        if (hit?.collider.handle === g.player.handle) m.damage(14)
        const target = hit && g.props.get(hit.collider.handle)
        if (target?.paint === 3) this.blast(target)
        d.aim.copy(ray.pointAt(hit?.timeOfImpact ?? 30))
        d.shot = 0.15
        d.cooldown = 5.9 - this.wave * 0.63 + 0.32 * i
        m.play('shot', d.at)
      }
      for (const p of g.props.values()) {
        if (p.sealed || p.embedded || p === g.gun.held || !p.body.isEnabled() || p.prev.z > -65) continue
        const at = new V().copy(p.body.translation())
        const path = new Line3(p.prev, at)
        if (path.distanceSq() < (DT * 4.2) ** 2) continue
        const closest = path.closestPointToPoint(d.at, true, new V())
        if (closest.distanceTo(d.at) > 0.76 + Math.max(p.size[0], p.size[1]) * 0.51) continue
        if (p.paint === 3) this.blast(p)
        else {
          this.hit(d, p.kind === 'blade' || p.mass >= 40 ? 2 : 1)
          if (p.kind !== 'blade')
            p.body.setLinvel(new V().copy(p.body.linvel()).multiplyScalar(-0.18), true)
        }
        break
      }
    }
    if (this.drones.every((d) => !d.hp)) {
      if (this.wave === waves.length - 1) m.unlock()
      else {
        this.wave++
        this.intermission = 3.25
        m.health = Math.min(100, m.health + 20)
        m.announce(this.wave === 2 ? 'Armoured drones inbound' : 'First wave cleared')
      }
    }
  }
}
