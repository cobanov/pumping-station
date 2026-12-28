import * as T from 'three/webgpu'
import {
  cameraPosition,
  positionWorld,
  float,
  texture,
  vec2,
  vec3,
  mix,
  uniform,
  cubeTexture,
} from 'three/tsl'
import { Carrier, type Lab } from '../lab/lighting'
import { Kit, card, label, paint, TAU, shadeMap } from '../view/kit'
import { caution } from '../view/props'
import { boards, gates, pivot, waterline, socket } from './plan'
import type { Mission, Fx } from './mission'
import type { XYZ } from '../physics/room'
const iron = 0x283437,
  painted = 0xc78325,
  zinc = 0x818888,
  white = 0xe3dec2
const target = paint(512, 512, (c) => {
  for (let i = 6; i > 0; --i) {
    c.fillStyle = i % 2 ? '#a44018' : '#e6d7b1'
    c.beginPath()
    c.arc(256, 256, 41 * i, 0, TAU)
    c.fill()
  }
  c.fillStyle = '#201a15'
  for (const dx of [-1, 1]) {
    c.fillRect(254, 256 + dx * 173 - 37, 5, 74)
    c.fillRect(256 + dx * 173 - 37, 254, 74, 5)
  }
  for (let i = 0; i < 3200; i++) c.clearRect((i * 812.86) % 512, (i * 33.286) % 512, 0.7 + (i % 6), 1.4)
})
function placard(id: string, text: string, subtitle: string) {
  return paint(1024, 240, (c) => {
    c.fillStyle = '#182e30'
    c.fillRect(0, 0, 1024, 240)
    c.fillStyle = '#e6ac43'
    c.fillRect(0, 0, 220, 240)
    c.fillStyle = '#172525'
    c.textBaseline = 'middle'
    c.textAlign = 'center'
    c.font = '900 159px Arial'
    c.fillText(id, 110, 128, 202)
    c.textAlign = 'left'
    c.fillStyle = '#ebe8cc'
    c.font = '900 89px Arial'
    c.fillText(text, 263, 90, 717)
    c.fillStyle = '#b7c7b7'
    c.font = 'bold 42px Arial'
    c.fillText(subtitle, 268, 176, 718)
    c.strokeStyle = '#ebe8cca8'
    c.lineWidth = 4
    c.strokeRect(10, 10, 1004, 220)
    for (let i = 0; i < 2000; i++) {
      c.fillStyle = i % 2 ? '#36342d43' : '#f5edcb26'
      c.fillRect((i * 577.78) % 1024, (i * i * 0.3) % 240, 3 + (i % 8), 1.8)
    }
  })
}
const box = (size: XYZ, color: number) => {
  const mesh = new T.Mesh(new T.BoxGeometry(...size), new T.MeshBasicNodeMaterial({ color }))
  return mesh
}
function platform(k: Kit, length: number, width: number, wood = false) {
  k.box([0, -0.037, 0], [width, 0.185, length], iron)
  for (const s of [-1, 1]) {
    k.box([s * (width / 2 - 0.1), 0, 0], [0.19, 0.25, length], painted)
    k.box([s * (width / 2 - 0.26), 0.11, 0], [0.06, 0.05, length], white)
  }
  const count = Math.ceil(length / 0.31)
  for (let i = 0; i < count; i++) {
    const z = ((i + 0.5) * length) / count - length / 2
    k.box(
      [0, 0.09, z],
      [width - 0.37, 0.08, length / count - 0.014],
      wood ? [0x977b56, 0x90734d, 0x826b4d][i % 3] : i % 2 ? 0x627372 : 0x586767,
    )
    for (const s of [-1, 1]) k.cyl([s * (width / 2 - 0.09), 0.128, z], 0.035, 0.018, iron, 'y', 6)
  }
}
function droneBody(k: Kit) {
  k.box([0, 0, 0], [0.66, 0.43, 0.65], iron, undefined, 0.083)
  k.box([0, 0.15, -0.026], [0.53, 0.26, 0.65], painted, undefined, 0.059)
  k.box([0, -0.19, 0.07], [0.57, 0.12, 0.49], zinc)
  k.cyl([0, 0, 0.305], 0.193, 0.18, iron, 'z')
  k.cyl([0, 0, 0.407], 0.148, 0.039, 0x951d12, 'z', 24, true)
  k.cyl([0, 0, 0.434], 0.094, 0.031, 0xff6322, 'z', 24, true)
  k.cyl([0, 0, 0.45], 0.056, 0.015, 0xfff4ab, 'z', 16, true)
  k.cyl([0, -0.3, 0.235], 0.061, 0.42, iron, 'z', 12)
  for (const s of [-1, 1]) {
    const x = s * 0.592
    k.rod([s * 0.22, 0.1, 0], [x, 0.06, 0], 0.102, iron)
    k.cyl([x, 0.065, 0], 0.32, 0.176, iron)
    k.cyl([x, 0.072, 0], 0.326, 0.063, painted)
    for (const f of [-1, 1]) {
      k.cyl([x, 0.065 + f * 0.097, 0], 0.28, 0.024, 0x141a1c)
      for (let j = 0; j < 6; j++)
        k.box([x, 0.065 + f * 0.112, 0], [0.56, 0.02, 0.034], zinc, [0, (j * Math.PI) / 6, 0])
      k.cyl([x, 0.065 + f * 0.123, 0], 0.105, 0.038, zinc)
    }
    k.rod([0.21 * s, -0.17, 0], [0.34 * s, -0.42, -0.15], 0.036, zinc)
    k.rod([0.34 * s, -0.42, -0.15], [0.34 * s, -0.42, 0.21], 0.022, iron)
    k.box([s * 0.254, 0.233, 0.313], [0.11, 0.043, 0.034], 0xffc370, undefined, 0, true)
    k.rod([s * 0.19, 0.24, -0.16], [s * 0.32, 0.6, -0.23], 0.011, iron)
  }
}
// Small collars, cast iron spokes and a dial distinguish the valve bodies
// from the riser behind them. Each assembly is a single probe-lit mesh.
function valve(k: Kit) {
  const red = 0xb63f24
  k.cyl([0, 0, 0.27], 0.248, 0.32, iron, 'z')
  k.cyl([0, 0, 0.455], 0.32, 0.094, zinc, 'z')
  k.cyl([0, 0, 0.55], 0.126, 0.2, iron, 'z')
  k.cyl([0, 0, 0.685], 0.092, 0.106, red, 'z')
  k.cyl([0, 0, 0.753], 0.048, 0.035, zinc, 'z', 6)
  for (let i = 0; i < 24; i++) {
    const a = (i * TAU) / 24,
      b = ((i + 1) * TAU) / 24
    k.rod(
      [0.338 * Math.cos(a), 0.338 * Math.sin(a), 0.71],
      [0.338 * Math.cos(b), 0.338 * Math.sin(b), 0.71],
      0.032,
      red,
      7,
    )
    if (i % 4 === 0) {
      k.rod([0, 0, 0.686], [0.338 * Math.cos(a), 0.338 * Math.sin(a), 0.71], 0.021, red, 6)
      k.cyl([0.266 * Math.cos(b), 0.266 * Math.sin(b), 0.517], 0.027, 0.043, iron, 'z', 6)
    }
  }
  k.rod([0, 0.2, 0.374], [0, 0.66, 0.374], 0.025, zinc)
  k.cyl([0, 0.665, 0.393], 0.134, 0.104, iron, 'z')
  k.cyl([0, 0.665, 0.449], 0.105, 0.012, white, 'z')
  k.rod([0, 0.665, 0.46], [0.059, 0.713, 0.46], 0.009, red)
}
function beam() {
  const line = box([1, 1, 1], 0xff491b)
  line.material.transparent = true
  return line
}
const time = uniform(0)
function pool(reflection: T.CubeTexture) {
  const water = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, opacity: 0.89 })
  const pixels = new Uint8Array(128 * 128 * 4)
  let r = 197
  for (let i = 0; i < pixels.length; i++)
    pixels[i] = (r = (Math.imul(1664525, r) + 1013904223) | 0) >>> 24
  const noise = new T.DataTexture(pixels, 128, 128)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.magFilter = noise.minFilter = T.LinearFilter
  noise.needsUpdate = true
  const dir = positionWorld.sub(cameraPosition).normalize()
  const wave = texture(
    noise,
    positionWorld.xz.mul(vec2(0.081, 0.37)).add(vec2(time.mul(0.016), time.mul(0.028))),
  )
    .rg.sub(0.5)
    .add(
      texture(noise, positionWorld.xz.mul(vec2(0.038, 0.13)).sub(vec2(0, time.mul(0.035)))).rg.sub(0.5),
    )
  const n = vec3(dir.x.add(wave.x.mul(0.068)), dir.y.negate().add(wave.y.mul(0.22)), dir.z)
  const reflect = cubeTexture(reflection, n).level(float(1.5)).rgb
  water.colorNode = mix(
    vec3(0.026, 0.081, 0.078),
    reflect,
    dir.y.abs().oneMinus().pow(3).mul(0.57).add(0.17),
  )
  const plane = new T.Mesh(new T.PlaneGeometry(12, 7), water)
  plane.rotation.x = -Math.PI / 2
  plane.position.set(0, waterline, -38.5)
  return plane
}
export class Scenery {
  units: { root: T.Group; carrier: Carrier; size: XYZ }[] = []
  doors: T.Group[] = []
  indicators: ReturnType<typeof box>[] = []
  private fixed: { node: T.Object3D; edge: number }[] = []
  ramp: T.Group
  lift: T.Group
  bridge: T.Group
  socketLights: ReturnType<typeof box>[] = []
  drumLights: ReturnType<typeof box>[] = []
  drones: {
    root: T.Group
    laser: ReturnType<typeof beam>
    armor: ReturnType<typeof box>
    shadow: ReturnType<typeof card>
  }[] = []
  private plumes: T.Sprite[] = []
  private warmEffects = true
  mist = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicNodeMaterial(), 320)
  constructor(scene: T.Scene, lab: Lab) {
    const start = scene.children.length
    const make = (at: XYZ, draw: (k: Kit, g: T.Group) => void, size: XYZ = [1, 1, 1]) => {
      const root = new T.Group(),
        k = new Kit()
      draw(k, root)
      k.bake(root)
      root.position.set(...at)
      scene.add(root)
      this.units.push({ root, carrier: new Carrier(root), size })
      return root
    }
    const plates = [
      ['INDUCTION', 'IMPACT RELEASE'],
      ['BALLAST', '96 KG   /   NEAR END'],
      ['FLOAT LIFT', '3 DRUMS   /   INTAKE'],
      ['SWITCHGEAR', 'CELL   /   480 V'],
      ['SPILLWAY', 'OUTLET   /   05'],
    ]
    for (const [i, [x, y, z]] of gates.entries()) {
      const at: XYZ = [x, y + 1.76, z]
      const door = make(at, (k, g) => {
        k.box([0, 0, 0], [3.52, 3.51, 0.17], iron)
        for (let j = 0; j < 23; j++) k.box([0, -1.68 + j * 0.151, 0.088], [3.49, 0.145, 0.059], 0x77807a)
        for (const s of [-1, 1]) k.box([s * 1.65, 0, 0.13], [0.104, 3.52, 0.065], zinc)
        k.box([0, -1.64, 0.13], [3.48, 0.19, 0.066], iron)
        card(g, caution, [0, -1.64, 0.166], 3.36, 0.135)
        if (!i) card(g, target, [0, 0, 0.146], 2.17, 2.17)
        else {
          for (const s of [-1, 1])
            k.box([s * 0.365, 0, 0.155], [0.94, 0.108, 0.048], white, [0, 0, -s * 0.65])
          card(g, label('0' + (i + 1), '#efe8ca'), [0, 0.74, 0.157], 2.36, 0.66)
        }
      })
      this.doors.push(door)
      const light = box([2.43, 0.074, 0.12], 0xf65c21)
      light.position.set(x, y + 3.56, z + 0.41)
      this.indicators.push(light)
      scene.add(light)
      if (i) {
        // Mount the first two panels on the forward flange of the crossbeam.
        const pos: XYZ =
          i === 1 ? [0, 7.81, -25.38] : i === 2 ? [0, 8.25, -47.38] : [x, y + 5.3, z + 0.205]
        card(scene, placard('0' + (i + 1), plates[i][0], plates[i][1]), pos, 5.5, 1.29, [0, 0, 0], false)
        if (i <= 2) {
          const back = box([5.54, 1.31, 0.084], iron)
          back.position.set(pos[0], pos[1], pos[2] - 0.046)
          scene.add(back)
        }
      } else
        card(
          scene,
          placard('01', plates[0][0], plates[0][1]),
          [x, 4.64, z + 0.02],
          3.94,
          0.924,
          [0, 0, 0],
          false,
        )
    }
    for (const [x, y, z] of [
      [4.22, 1.57, -5.02],
      [4.26, 1.67, 1.95],
      [-5.16, 1.53, -10.4],
      [5.16, 1.53, -10.4],
      [-5.16, 3.56, -32.4],
      [5.16, 3.56, -32.4],
      [6.16, 4.62, -54.2],
      [-6.16, 4.62, -66.8],
    ]) {
      const wheel = make([x, y, z], valve)
      wheel.rotation.y = -Math.sign(x) * 0.69
    }
    // The trunnions and paired hydraulic lines mark the fixed axle.
    for (const s of [-1, 1]) {
      make([2 * s, 0, -18], (k) => {
        k.box([0, 0.096, 0], [0.88, 0.192, 1.66], zinc)
        k.cyl([s * 0.25, 0.96, 0], 0.435, 0.19, painted, 'x', 12)
        k.cyl([s * 0.33, 0.96, 0], 0.34, 0.112, zinc, 'x', 12)
        for (let j = 0; j < 8; j++)
          k.cyl(
            [s * 0.412, 0.96 + 0.28 * Math.cos((j * TAU) / 8), 0.28 * Math.sin((j * TAU) / 8)],
            0.035,
            0.079,
            iron,
            'x',
            6,
          )
        for (const dz of [-0.28, 0.28])
          k.hose(
            [
              [s * 0.36, 0.86, dz],
              [s * 0.57, 0.81, dz],
              [s * 0.64, 0.21, dz],
              [s * 0.66, 0.01, dz],
            ],
            0.043,
            iron,
          )
      })
      make([s * 4.81, 0, -22.73], (k) => {
        for (let i = 0; i < 3; i++) {
          const x = -s * i * 0.34
          k.cyl([x, 1.08, 0], 0.108, 2.16, i === 0 ? painted : iron)
          for (const y of [0.33, 1.34, 1.98]) k.cyl([x, y, 0], 0.144, 0.097, zinc)
        }
      })
    }
    this.ramp = make(pivot, (k, g) => {
      platform(k, 10.24, 3.4, true)
      k.cyl([0, -0.06, 0], 0.234, 4.55, iron, 'x')
      for (const s of [-1, 1]) k.cyl([s * 2.27, -0.06, 0], 0.176, 0.095, painted, 'x', 12)
      k.box([0, 0.174, 5.07], [3.38, 0.08, 0.1], painted)
      for (const dz of [2.48, 4.94]) card(g, caution, [0, 0.147, dz], 2.98, 0.19, [-Math.PI / 2, 0, 0])
      card(g, label('96 KG', '#ffe4a7', '#303531', 4), [0, 0.15, 3.65], 1.69, 0.61, [-Math.PI / 2, 0, 0])
      card(g, caution, [0, 0, 5.126], 3.35, 0.255)
      for (let j = 0; j < 3; j++) {
        k.box([0, 0.139, -0.3 - j * 1.6], [0.068, 0.019, 0.9], painted)
        for (const s of [-1, 1])
          k.box([s * 0.161, 0.139, -0.58 - j * 1.6], [0.07, 0.019, 0.478], painted, [0, s * 0.745, 0])
      }
    })
    this.lift = make([0, 1.86, -39.52], (k, g) => {
      platform(k, 4.9, 4.42)
      for (const s of [-1, 1]) {
        const x = s * 2.14
        for (const dz of [-2.21, 0, 2.21]) k.box([x, 0.72, dz], [0.08, 1.18, 0.08], painted)
        for (const y of [0.73, 1.27]) k.cyl([x, y, 0], 0.042, 4.66, painted, 'z', 10)
        k.box([x, 0.29, 0], [0.11, 0.36, 4.89], iron)
      }
      card(g, caution, [0, 0.14, 2.25], 3.98, 0.25, [-Math.PI / 2, 0, 0])
    })
    this.bridge = make([0, 0, -36.08], (k) => platform(k, 2.24, 3.72))
    scene.add(pool(lab.reflections[5]))
    for (const i of [-1, 0, 1]) {
      const lamp = box([0.98, 0.105, 0.08], 0x493822)
      lamp.position.set(i * 1.17, 2.69, -41.94)
      this.drumLights.push(lamp)
      scene.add(lamp)
    }
    for (let i = -1; i <= 1; i++) {
      const x = i * 1.36
      card(scene, caution, [x, 2.209, -34.78], 1.25, 0.27, [-Math.PI / 2, 0, 0], false)
    }
    make(socket, (k, g) => {
      k.box([0, 0, -0.15], [1.42, 1.72, 0.19], iron)
      for (const s of [-1, 1]) {
        k.box([s * 0.513, 0, 0.01], [0.21, 1.42, 0.32], painted)
        k.box([0, 0.627 * s, 0.03], [0.99, 0.17, 0.39], zinc)
        k.box([s * 0.48, 0.72, 0.04], [0.085, 0.54, 0.092], white)
      }
      for (const s of [-1, 1]) k.cyl([s * 0.151, -0.01, -0.025], 0.116, 0.09, zinc, 'z')
      card(g, caution, [0, -0.87, 0], 1.3, 0.16)
    })
    card(
      scene,
      placard('A', 'POWER IN', '480 V   /   LOCK'),
      [4.35, 6.16, -70.74],
      2.72,
      0.64,
      [0, 0, 0],
      false,
    )
    card(scene, placard('A', 'CELL', '480 V'), [4.5, 3.52, -52.777], 1.28, 0.3, [0, 0, 0], false)
    card(
      scene,
      placard('A', 'CELL', '480 V'),
      [3.74, 3.52, -53.5],
      1.18,
      0.29,
      [0, -Math.PI / 2, 0],
      false,
    )
    for (const dz of [-0.6, 0, 0.6]) {
      const bulb = box([0.46, 0.116, 0.092], 0xffb02e)
      bulb.position.set(4.35 + dz, 5.53, -70.31)
      scene.add(bulb)
      this.socketLights.push(bulb)
    }
    for (const [x, y, z] of [
      [-2.3, 5.4, -57.23],
      [2.3, 5.4, -64.23],
    ]) {
      card(scene, label(x < 0 ? '◀' : '▶', '#efbe58'), [x, y, z], 1.69, 0.76, [0, 0, 0], false)
    }
    for (const at of boards)
      make(at, (k, g) => {
        for (let j = 0; j < 11; j++)
          k.box(
            [(j - 5) * 0.313, 0, 0],
            [0.304, 2.96, 0.23],
            [0x926742, 0xab794c, 0xb28c58, 0x98764c][j % 4],
          )
        for (const s of [-1, 1]) {
          k.box([0, 1.17 * s, 0], [3.47, 0.19, 0.29], 0x775536)
          k.box([1.59 * s, 0, -0.18], [0.16, 2.96, 0.16], iron)
          for (const b of [-1, 1]) k.cyl([s * 1.58, b * 1.17, 0.151], 0.04, 0.018, iron, 'z', 8)
        }
        card(g, target, [0, 0, 0.129], 1.54, 1.54)
      })
    // A faded armoured shutter number stays legible above the low blast walls.
    for (const s of [-1, 1]) {
      card(
        scene,
        label('05', '#ded9c2', '', 1.35),
        [s * 9.965, 7.22, -86.7],
        3.6,
        2.58,
        [0, (-s * Math.PI) / 2, 0],
        false,
      )
    }
    const map = shadeMap()
    for (let i = 0; i < 3; i++) {
      const root = make([0, 0, 0], droneBody)
      const laser = beam(),
        armor = box([0.51, 0.089, 0.15], 0xced5c4)
      armor.position.set(0, 0.326, 0.04)
      root.add(armor)
      scene.add(laser)
      const shadow = card(scene, map, [0, 0, 0], 2.52, 1.72, [-Math.PI / 2, 0, 0], false)
      shadow.material.opacity = 0.49
      this.drones.push({ root, laser, armor, shadow })
    }
    this.mist.frustumCulled = false
    // Only tag decorations whose Z extents never change. Doors and drone
    // effects control their own visibility independently.
    const moving = new Set<T.Object3D>([
      ...this.doors,
      ...this.drones.flatMap((d) => [d.root, d.laser, d.shadow]),
      this.bridge,
    ])
    for (const node of scene.children.slice(start)) {
      if (moving.has(node)) continue
      this.fixed.push({ node, edge: new T.Box3().setFromObject(node).max.z })
    }
    scene.add(this.mist)
    // Shared soft-edge plume, drawn only for a blast or ruptured drone.
    const cloud = paint(128, 128, (c) => {
      for (let i = 0; i < 62; i++) {
        const a = i * 2.39996,
          r = 35 * Math.sqrt(i / 62)
        const x = 64 + r * Math.cos(a),
          y = 64 + r * Math.sin(a),
          size = 16 + 11 * Math.cos(i * 1.72)
        const g = c.createRadialGradient(x, y, 0, x, y, size)
        g.addColorStop(0, '#ffffffea')
        g.addColorStop(0.46, '#ffffff8b')
        g.addColorStop(1, '#ffffff00')
        c.fillStyle = g
        c.fillRect(x - size, y - size, size * 2, size * 2)
      }
    })
    for (let i = 0; i < 20; i++) {
      const plume = new T.Sprite(
        new T.SpriteMaterial({ map: cloud, transparent: true, depthWrite: false }),
      )
      this.plumes.push(plume)
      plume.visible = false
      scene.add(plume)
    }
  }
  private sparks(list: Fx[]) {
    this.mist.visible = !!list.length
    for (const plume of this.plumes) plume.visible = false
    // Submit both particle pipelines under the loading screen. Zero-area
    // primitives let the backend prepare the texture and instance colors
    // before the first impact, without drawing over the start camera.
    if (this.warmEffects) {
      this.warmEffects = false
      if (!list.length) {
        this.mist.setMatrixAt(0, new T.Matrix4().makeScale(0, 0, 0))
        this.mist.setColorAt(0, new T.Color())
        this.mist.count = 1
        this.mist.visible = true
        for (const plume of this.plumes) {
          plume.frustumCulled = false
          plume.visible = true
          plume.scale.setScalar(0)
        }
        return
      }
    }
    if (!list.length) return
    let j = 0,
      used = 0
    const m = new T.Matrix4(),
      q = new T.Quaternion(),
      axis = new T.Vector3(0.31, 0.91, 0.27).normalize()
    for (const e of list) {
      const big = e.name === 'blast',
        splash = e.name === 'splash',
        t = e.life
      if (big || e.name === 'break') {
        const scale = big ? 1 : 0.55
        for (let i = 0; i < 7 && used < this.plumes.length; i++) {
          const puff = this.plumes[used++],
            a = i * 2.39996
          const f = Math.min(1, t / (0.6 + i * 0.069))
          const offset = i === 0 ? 0 : scale * (0.16 + f * 1.5)
          puff.position.set(
            e.at.x + Math.cos(a) * offset,
            e.at.y + scale * (f * (1.4 + (i % 3)) + 0.17 * Math.sin(a)),
            e.at.z + Math.sin(a) * offset,
          )
          puff.frustumCulled = true
          puff.scale.setScalar(scale * (0.63 + 2.88 * Math.sqrt(f)) * (1 + (i % 3) * 0.21))
          puff.material.rotation = a + f
          puff.material.color
            .setHex(i === 0 ? 0xffea92 : i % 2 ? 0xff6716 : 0xffb436)
            .lerp(new T.Color(0x403f3b), T.MathUtils.smoothstep(f, 0.16, 0.62))
          puff.material.opacity = (1 - f * f) * (i === 0 ? 1 : 0.86)
          puff.visible = f < 1
        }
      }
      const n = big ? 96 : splash ? 30 : 42
      for (let i = 0; i < n && j < 320; i++) {
        const duration = 0.19 + ((i * 0.0127) % 0.54) + (big ? 0.28 : 0)
        if (t > duration) continue
        const f = t / duration,
          angle = i * 2.39996
        const r = (big ? 4 : 1.62) * t * (0.42 + (i % 7) / 3.6)
        const y = t * (1 + (i % 5) * 1.15) - 7.62 * t * t
        const size = (big ? 0.064 : 0.038) * (1 - f) * (0.54 + (i % 3))
        const smoke = big && i % 3 === 0
        const p = e.at
          .clone()
          .add(new T.Vector3(r * Math.sin(angle), smoke ? t * 3 : y, r * Math.cos(angle)))
        m.compose(
          p,
          q.setFromAxisAngle(axis, angle + 7 * t),
          new T.Vector3(size, smoke ? size : size * 2.42, size),
        )
        this.mist.setMatrixAt(j, m)
        this.mist.setColorAt(
          j,
          new T.Color(
            splash ? 0xadd1cc : smoke ? 0x4a463c : f < 0.31 ? 0xfff1b4 : f < 0.6 ? 0xffa025 : 0xd64813,
          ),
        )
        j++
      }
    }
    this.mist.count = j
    if (j) {
      this.mist.instanceMatrix.needsUpdate = true
      this.mist.instanceColor!.needsUpdate = true
    }
  }
  update(m: Mission, lab: Lab, dt: number, limit: number) {
    for (const part of this.fixed) part.node.visible = part.edge >= limit
    time.value = m.elapsed
    this.doors.forEach((g, i) => {
      g.position.y = gates[i][1] + 1.76 + 3.68 * m.travel[i]
      g.visible = m.travel[i] < 1 && g.position.z >= limit
      this.indicators[i].material.color.set(m.travel[i] > 0 ? 0x80f6bc : 0xff521b)
    })
    this.ramp.rotation.x = m.angle
    this.lift.position.y = m.deck - 0.13
    this.bridge.visible = m.bridge.isEnabled()
    this.bridge.position.copy(m.bridge.translation())
    this.bridge.quaternion.copy(m.bridge.rotation())
    this.drumLights.forEach((light, i) =>
      light.material.color.set(i < m.raised ? 0x7effc0 : i < m.channels.size ? 0xffb32e : 0x71533c),
    )
    for (const o of this.socketLights) o.material.color.set(m.cell.sealed ? 0x70fba9 : 0xffa021)
    this.drones.forEach(({ root, laser, armor, shadow }, i) => {
      const d = m.arena.drones[i]
      root.visible = shadow.visible = !!d?.hp
      laser.visible = false
      if (!d?.hp) return
      root.position.copy(d.at)
      root.lookAt(m.game.eye)
      root.rotation.z = 0.11 * Math.sin(m.elapsed * 4.5 + i)
      armor.visible = d.hp > 1
      if (d.flash > 0) root.rotation.x += 0.17 * Math.sin(d.flash * 36)
      // Widen the sight slightly just before a drone fires.

      shadow.position.set(d.at.x, 3.116, d.at.z)
      laser.visible = d.cooldown < 0.92 || d.shot > 0
      if (laser.visible) {
        laser.position.lerpVectors(d.at, d.aim, 0.5)
        laser.lookAt(d.aim)
        const w = d.shot ? 0.059 : 0.009 + 0.012 * (1 - d.cooldown / 0.92)
        laser.scale.set(w, w, d.at.distanceTo(d.aim))
        laser.material.opacity = d.shot ? 1 : 0.54
        laser.material.color.set(d.shot ? 0xffdd89 : 0xff311c)
      }
    })
    this.sparks(m.effects)
    for (const a of this.units) {
      if (a.root.visible) a.carrier.update(lab.probes, a, a.root.position, dt)
    }
  }
}
