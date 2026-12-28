import * as T from 'three/webgpu'
import { Kit, card, paint, label, TAU } from './kit'
import { tuning } from '../tuning'
import type { Game } from '../physics/game'
const shell = 0xe3982e,
  gold = 0xffbe4d,
  black = 0x151d21,
  iron = 0x344044,
  edge = 0x8b9590,
  chrome = 0xc1c7bb
const cyan = 0x80fffc,
  copper = 0xbd602a
// A compact industrial lifter. All dimensions below are in metres in view space.
export class Tool {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(58, 1, 0.01, 4)
  rack = new T.Group()
  jaws: T.Group[] = []
  light = new T.PointLight(0x45fff5, 0.022, 0.55)
  collar = new T.Group()
  screen = paint(384, 156, () => {})
  last = ''
  open = 0
  swing = 0
  constructor() {
    this.rack.scale.setScalar(0.85)
    this.scene.add(this.rack, new T.HemisphereLight(0xe5faff, 0x917361, 1.45))
    const sun = new T.DirectionalLight(0xffeed0, 2.5)
    sun.position.set(-1, 2, 1)
    const rim = new T.DirectionalLight(0xaddbff, 1.2)
    rim.position.set(1, 1, -1)
    this.scene.add(sun, rim)
    this.rack.add(this.light, this.collar)
    this.light.position.set(0, 0.088, -0.176)
    const k = new Kit()
    k.cyl([0, 0, 0.036], 0.101, 0.465, black, 'z', 32)
    // Insulated rear housing, ribs, exposed conductors and a guarded handle.
    k.box([0, -0.023, 0.128], [0.244, 0.205, 0.242], iron, undefined, 0.029)
    k.box([0, -0.025, 0.112], [0.257, 0.184, 0.174], shell, undefined, 0.024)
    k.box([0, -0.012, 0.23], [0.25, 0.184, 0.054], black, undefined, 0.017)
    for (const s of [-1, 1]) {
      k.box([s * 0.115, 0.03, 0.103], [0.041, 0.076, 0.194], shell, undefined, 0.013)
      for (let j = 0; j < 6; j++)
        k.box([s * 0.134, 0.035, 0.043 + j * 0.023], [0.008, 0.037, 0.011], black, [0.34, 0, 0])
      k.hose(
        [
          [s * 0.06, 0.058, 0.22],
          [s * 0.135, 0.091, 0.162],
          [s * 0.156, 0.05, 0.015],
          [s * 0.122, 0.042, -0.088],
        ],
        0.0115,
        black,
      )
      k.hose(
        [
          [s * 0.077, 0.07, 0.17],
          [s * 0.108, 0.107, 0.116],
          [s * 0.131, 0.063, -0.02],
          [s * 0.109, 0.042, -0.084],
        ],
        0.0054,
        copper,
      )
      k.cyl([s * 0.116, 0.042, -0.072], 0.022, 0.051, edge, 'z', 8)
      k.cyl([s * 0.116, 0.042, -0.046], 0.014, 0.02, black, 'z', 10)
      k.rod([s * 0.113, -0.059, 0.112], [s * 0.112, -0.059, -0.138], 0.012, edge)
    }
    for (const [z, r, h, c] of [
      [-0.012, 0.124, 0.042, black],
      [-0.035, 0.127, 0.019, edge],
      [-0.054, 0.12, 0.02, iron],
      [-0.094, 0.104, 0.064, copper],
      [-0.13, 0.114, 0.018, iron],
      [-0.176, 0.085, 0.092, black],
      [-0.23, 0.113, 0.03, iron],
      [-0.251, 0.117, 0.016, shell],
      [-0.27, 0.105, 0.021, black],
      [-0.293, 0.08, 0.037, edge],
    ]) {
      k.cyl([0, 0, z], r, h, c, 'z', 32)
    }
    for (let j = 0; j < 6; j++)
      k.cyl([0, 0, -0.066 - 0.011 * j], 0.107, 0.0058, j % 2 ? 0xffaf57 : 0xeb8142, 'z', 32)
    for (let j = 0; j < 4; j++) k.cyl([0, 0, -0.143 - 0.021 * j], 0.091, 0.012, cyan, 'z', 32, true)
    const rotor = new Kit()
    for (let j = 0; j < 12; j++) {
      const a = (j / 12) * TAU,
        x = Math.sin(a),
        y = Math.cos(a)
      rotor.box([0.095 * x, 0.095 * y, -0.177], [0.014, 0.012, 0.091], edge, [0, 0, -a])
      k.cyl([0.114 * x, 0.114 * y, -0.022], 0.005, 0.02, black, 'z', 6)
      k.cyl([0.115 * x, 0.115 * y, -0.011], 0.003, 0.002, chrome, 'z', 6)
    }
    rotor.bake(this.collar, false)
    // Recessed instrument with a raised amber shroud.
    k.box([0, 0.085, 0.093], [0.183, 0.083, 0.157], black, undefined, 0.016)
    k.box([0, 0.132, 0.123], [0.182, 0.093, 0.108], shell, [-0.35, 0, 0], 0.012)
    k.box([0, 0.151, 0.165], [0.154, 0.074, 0.044], black, [-0.35, 0, 0], 0.008)
    card(this.rack, this.screen, [0, 0.16, 0.188], 0.138, 0.056, [-0.35, 0, 0], false)
    card(
      this.rack,
      label('CF – 6', '#c5ccba', '#2d3837', 5),
      [-0.089, 0.039, 0.213],
      0.057,
      0.012,
      [-0.39, 0, 0],
    )
    for (const s of [-1, 1]) {
      k.cyl([0.082 * s, 0.154, 0.178], 0.004, 0.007, chrome, 'z', 6)
      k.box([s * 0.084, 0.072, 0.14], [0.009, 0.006, 0.036], cyan, undefined, 0, true)
    }
    for (let i = 0; i < 5; i++) {
      k.box(
        [-0.087, 0.091, 0.11 + i * 0.013],
        [0.006, 0.008, 0.008],
        i === 4 ? 0xff573b : cyan,
        undefined,
        0,
        true,
      )
    }
    for (let i = 0; i < 3; i++) {
      const holder = new T.Group(),
        pivot = new T.Group(),
        arm = new Kit()
      holder.rotation.z = [1.4, -0.67, 3.53][i]
      holder.position.z = -0.23
      this.rack.add(holder)
      holder.add(pivot)
      pivot.position.y = 0.091
      this.jaws.push(pivot)
      arm.cyl([0, 0, 0], 0.042, 0.077, black, 'x', 16)
      for (const s of [-1, 1]) {
        arm.cyl([s * 0.039, 0, 0], 0.031, 0.009, edge, 'x', 12)
        arm.cyl([s * 0.045, 0, 0], 0.016, 0.008, iron, 'x', 6)
        arm.rod([s * 0.027, 0.018, 0.011], [s * 0.027, 0.079, -0.091], 0.009, chrome)
      }
      arm.box([0, 0.046, -0.045], [0.058, 0.092, 0.15], iron, [0.59, 0, 0], 0.012)
      arm.box([0, 0.074, -0.047], [0.064, 0.044, 0.123], shell, [0.59, 0, 0], 0.009)
      for (let j = 0; j < 3; j++)
        arm.box([0, 0.075 + j * 0.012, -0.012 - j * 0.017], [0.066, 0.009, 0.009], black, [0.59, 0, 0])
      arm.box([0, 0.096, -0.139], [0.052, 0.049, 0.131], black, [0.04, 0, 0], 0.009)
      arm.box([0, 0.111, -0.14], [0.055, 0.024, 0.128], gold, [0.04, 0, 0], 0.005)
      arm.cyl([0, 0.09, -0.188], 0.032, 0.063, iron, 'x', 12)
      arm.cyl([0, 0.09, -0.188], 0.014, 0.067, chrome, 'x', 8)
      arm.box([0, 0.068, -0.226], [0.042, 0.032, 0.094], edge, [-0.58, 0, 0], 0.006)
      arm.box([0, 0.052, -0.224], [0.043, 0.009, 0.075], cyan, [-0.58, 0, 0], 0.003, true)
      arm.box([0, 0.04, -0.261], [0.047, 0.033, 0.031], black, [-0.58, 0, 0], 0.005)
      arm.box([0, 0.032, -0.269], [0.04, 0.022, 0.034], cyan, [-0.58, 0, 0], 0.004, true)
      arm.hose(
        [
          [0, -0.01, 0.005],
          [0, 0.006, -0.065],
          [0, 0.051, -0.109],
          [0, 0.066, -0.169],
        ],
        0.008,
        copper,
      )
      arm.bake(pivot, false)
    }
    k.bake(this.rack, false)
  }
  update(g: Game, dt: number, kick: number, time: number) {
    const { held, focus, pulling, cooldown } = g.gun
    const target = held ?? pulling ?? focus?.prop
    const active = !!target && cooldown <= 0
    const state = held
      ? 'LOCK'
      : pulling
        ? 'PULL'
        : cooldown
          ? 'WAIT'
          : focus
            ? focus.distance > tuning.trace.grabRange
              ? 'PULL'
              : 'GRAB'
            : 'SCAN'
    const value = target && !cooldown ? String(target.mass).padStart(3, '0') : '---'
    if (this.last !== state + value) {
      this.last = state + value
      const c = (this.screen.image as HTMLCanvasElement).getContext('2d')!
      c.fillStyle = '#0a1c21'
      c.fillRect(0, 0, 384, 156)
      c.fillStyle = held ? '#ffbd49' : '#86fffa'
      c.font = 'bold 98px monospace'
      c.fillText(value, 12, 108)
      c.font = 'bold 48px monospace'
      c.fillText('KG', 201, 108)
      c.fillStyle = '#adcdcd'
      c.font = 'bold 36px monospace'
      c.fillText(state, 279, 104)
      for (let j = 0; j < 24; j++) {
        c.fillStyle = active && target && j < Math.ceil((target.mass / 250) * 24) ? '#ffb942' : '#265253'
        c.fillRect(17 + j * 14.6, 123, 11, 14)
      }
      this.screen.needsUpdate = true
    }
    this.open = T.MathUtils.damp(this.open, active ? 1 : 0, tuning.feedback.clawRate, dt)
    for (const j of this.jaws) j.rotation.x = -0.19 + 0.55 * this.open
    this.collar.rotation.z += dt * (held ? 3.2 : 0.22)
    this.light.intensity = (held ? 0.13 : 0.021) + kick * 0.01
    this.swing = T.MathUtils.damp(
      this.swing,
      g.grounded ? Math.min(1, g.velocity.length() / 5) : 0,
      10,
      dt,
    )
    const x = Math.min(1, this.camera.aspect / 1.6)
    this.rack.position.set(
      0.262 * x + Math.sin(g.steps) * this.swing * 0.012,
      -0.243 + Math.sin(time * 2) * 0.0025 + Math.cos(g.steps * 2) * this.swing * 0.006,
      -0.62 + kick * 0.009,
    )
    this.rack.rotation.set(
      0.142 + kick * 0.016,
      0.232 * x,
      -0.057 + Math.sin(g.steps) * this.swing * 0.023,
      'YXZ',
    )
  }
}
