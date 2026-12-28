import * as T from 'three/webgpu'
import { positionWorld, texture, smoothstep } from 'three/tsl'
import { blocks, type Finish, type XYZ } from '../physics/room'
import { Kit, card, paint, label, shadeMap, TAU } from './kit'
const chalk = 0xd8d6bc,
  yellow = 0xe8a735,
  teal = 0x46615f,
  iron = 0x374445,
  steel = 0x637271
const colors: Record<Finish, number> = {
  slab: 0x898e88,
  wall: 0xbac0b7,
  beam: 0x737f7b,
  door: 0x50615e,
  step: 0x828c88,
  rail: yellow,
  deck: 0x777f79,
  bumper: 0x667776,
  panel: 0x485857,
}
const flat: XYZ = [-Math.PI / 2, 0, 0]
function floor(scene: T.Scene) {
  const tex = paint(512, 512, (c) => {
    c.fillStyle = '#979d97'
    c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 512; i += 128) {
      c.fillStyle = '#89928c'
      c.fillRect(0, i, 512, 1)
      c.fillRect(i, 0, 1, 512)
      for (let j = 0; j < 512; j += 128) {
        c.fillStyle = '#747e78'
        c.fillRect(i - 6, j, 13, 2)
        c.fillRect(i, j - 6, 2, 13)
      }
    }
    c.fillStyle = '#666e69'
    c.fillRect(0, 0, 512, 2)
    c.fillRect(0, 0, 2, 512)
    c.fillStyle = '#b2b6a9'
    c.fillRect(0, 2, 512, 1)
    c.fillRect(2, 0, 1, 512)
    let seed = 123
    const img = c.getImageData(0, 0, 512, 512)
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647
      const value = (seed / 2147483647) * 13 - 6.5
      for (let j = 0; j < 3; j++) img.data[i + j] += value
    }
    c.putImageData(img, 0, 0)
  })
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  const mat = new T.MeshLambertNodeMaterial()
  const side = smoothstep(4, 10, positionWorld.x.abs())
  const end = smoothstep(14, 18, positionWorld.z.add(3).abs())
  mat.colorNode = texture(tex, positionWorld.xz.div(4)).rgb.mul(side.max(end).mul(-0.49).add(1))
  const ground = new T.Mesh(new T.PlaneGeometry(20, 36), mat)
  ground.rotation.x = -Math.PI / 2
  ground.position.z = -3
  ground.receiveShadow = true
  scene.add(ground)
}
function target() {
  return paint(512, 512, (c) => {
    for (const [r, color] of [
      [240, '#293c3b'],
      [226, '#e5d9b9'],
      [188, '#c45728'],
      [134, '#f7eccb'],
      [86, '#c45728'],
      [36, '#fff4d4'],
    ] as const) {
      c.fillStyle = color
      c.beginPath()
      c.arc(256, 256, r, 0, TAU)
      c.fill()
    }
    c.fillStyle = '#233734'
    for (let i = 0; i < 4; i++) {
      c.fillRect(249, 15, 14, 88)
      c.translate(256, 256)
      c.rotate(TAU / 4)
      c.translate(-256, -256)
    }
  })
}
export function hall(scene: T.Scene) {
  const k = new Kit()
  floor(scene)
  const shadow = shadeMap()
  function shade(x: number, z: number, w: number, d: number) {
    card(scene, shadow, [x, 0.007, z], w, d, flat, false).material.opacity = 0.7
  }
  const bull = target(),
    bay = label('01', '#faf2d5', '', 1.12)
  const window = paint(128, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256)
    g.addColorStop(0, '#e2eeed')
    g.addColorStop(0.7, '#fcfdeb')
    g.addColorStop(1, '#bfcec5')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 256)
  })
  for (const { at, size, finish: f } of blocks) {
    const [x, y, z] = at
    if (f === 'slab' || f === 'rail' || y > 10) continue
    k.box(at, size, colors[f])
    if (f === 'step') k.box([x, y * 2 + 0.005, z + 0.162], [2.9, 0.014, 0.065], yellow)
    if (f === 'beam' && y === 5) {
      k.box([x, 1.6, z], [size[0] + 0.026, 3.2, size[2] + 0.028], teal)
      k.box([x, 3.18, z], [size[0] + 0.04, 0.12, size[2] + 0.04], yellow)
      k.box([x, 0.25, z], [size[0] + 0.08, 0.5, size[2] + 0.08], iron)
    }
    if (f === 'panel') {
      for (let j = 0; j < 12; j++)
        k.box([x - 1.25 + j * 0.225, 1.62, z + 0.24], [0.209, 2.63, 0.06], 0x7e877e)
      card(scene, bull, [x, 1.72, z + 0.28], 2.44, 2.44)
      for (const s of [-1, 1]) k.box([x + 1.34 * s, 1.64, z + 0.27], [0.085, 2.7, 0.08], yellow)
      shade(x, z, 5.6, 2.6)
    }
    if (f === 'bumper') {
      for (const dz of [-0.84, 0.84]) {
        const Z = z + dz
        k.cyl([7.77, 1.7, Z], 0.74, 0.25, iron, 'x', 32)
        k.cyl([7.62, 1.7, Z], 0.65, 0.13, steel, 'x', 32)
        k.cyl([7.54, 1.7, Z], 0.49, 0.1, 0x2e393a, 'x', 32)
        for (let i = -4; i <= 4; i++)
          k.box(
            [7.48, 1.7 + i * 0.1, Z],
            [0.053, 0.034, Math.sqrt(0.48 ** 2 - (i * 0.1) ** 2) * 2],
            steel,
          )
        k.cyl([8.8, 4, Z], 0.39, 1.7, 0x9f542e)
        for (const y of [3.47, 4.62]) k.cyl([8.8, y, Z], 0.46, 0.14, iron)
        k.cyl([8.8, 5, Z], 0.55, 0.8, steel)
        k.cyl([9.33, 5, Z], 0.36, 1.35, 0x9f542e, 'x')
      }
      k.box([8.9, 3.3, z], [2.27, 0.13, 3.88], iron)
      k.box([7.79, 0.4, z], [0.07, 0.1, 3.86], yellow)
      shade(7.83, z, 3.8, 7.6)
    }
  }
  for (const s of [-1, 1]) {
    for (const z of [-15, -7, 1, 9]) {
      k.box([s * 1.75, 0.006, z], [0.067, 0.011, 7.79], yellow)
      k.box([s * 1.89, 0.005, z], [0.022, 0.007, 7.79], chalk)
      for (let j = 0; j < 8; j++)
        k.box([s * 1.59, 0.006, z + j - 3.5], [j % 4 ? 0.12 : 0.23, 0.01, 0.04], chalk)
    }
    k.box([s * 4.95, 0.004, -1], [0.128, 0.008, 28], iron)
    for (let j = 0; j < 160; j++) k.box([s * 4.95, 0.01, 12.95 - j * 0.175], [0.11, 0.009, 0.017], steel)
    for (const z of [-10, 0, 10])
      for (let u = 0; u < 9; u++)
        k.box([s * (2.2 + u * 0.29), 0.005, z], [0.16, 0.01, 0.58], yellow, [0, s * 0.45, 0])
    for (const u of [-1, 1]) {
      k.box([s * 0.85, 0.006, 5.4 + u * 0.86], [0.46, 0.009, 0.072], chalk)
      k.box([s * 1.045, 0.006, 5.4 + u * 0.65], [0.074, 0.009, 0.47], chalk)
    }
    k.box([s * 9.966, 1.55, -3], [0.1, 3.1, 36], teal)
    k.box([s * 9.925, 3.18, -3], [0.1, 0.12, 36], yellow)
    for (const y of [3.55, 3.84, 8.9]) k.cyl([s * 9.31, y, -3], 0.102, 36, iron, 'z', 12)
    for (let z = -17; z <= 13; z += 6) {
      k.box([s * 9.91, 6.58, z], [0.18, 3.89, 5.26], iron)
      card(scene, window, [s * 9.81, 6.58, z], 5.05, 3.57, [0, (-s * Math.PI) / 2, 0], false)
      for (let j = -3; j <= 3; j++) k.box([s * 9.745, 6.58, z + j * 0.73], [0.13, 3.64, 0.063], iron)
      for (let j = -1; j <= 1; j++) k.box([s * 9.735, 6.58 + j * 0.93, z], [0.136, 0.066, 5.07], iron)
      k.box([s * 9.6, 4.7, z], [0.77, 0.12, 5.28], steel)
    }
    const back = -3 + s * 17.92
    k.box([0, 1.55, back], [20, 3.1, 0.16], teal)
    k.box([0, 3.18, back], [20, 0.12, 0.18], yellow)
    for (let j = 0; j < 22; j++)
      k.box([0, 0.13 + 0.204 * j, -3 + s * 17.49], [7.2, 0.045, 0.08], 0x384c4b)
    for (const u of [-1, 1]) {
      k.box([3.61 * u, 2.34, -3 + s * 17.44], [0.19, 4.68, 0.23], iron)
      k.box([3.62 * u, 1.16, -3 + s * 17.27], [0.22, 2.32, 0.22], yellow)
      k.box([3.6 * u, 4.86, -3 + s * 17.25], [0.17, 0.21, 0.14], 0xffce54, undefined, 0, true)
    }
    k.box([0, 4.7, -3 + s * 17.46], [7.52, 0.38, 0.45], iron)
    k.box([0, 6.88, -3 + s * 17.9], [7.2, 3.62, 0.25], teal)
    const rot: XYZ = [0, s === 1 ? Math.PI : 0, 0]
    card(scene, bay, [0, 6.87, -3 + s * 17.74], 3.8, 3.6, rot)
    card(scene, label('PUMP HALL', '#eee6ce', '#344847', 5.5), [0, 3.36, -3 + s * 17.41], 3, 0.55, rot)
    for (const x of [-6, 6]) card(scene, bull, [x, 5.94, -3 + s * 17.85], 2.63, 2.63, rot)
    shade(0, back, 18, 3)
  }
  for (let z = -20; z <= 0; z += 2) k.cyl([-6.12, 2.54, z], 0.043, 1.1, yellow)
  for (const y of [2.54, 3.06]) {
    k.rod([-6.12, y, -21], [-6.12, y, 0], 0.047, yellow)
    k.rod([-6.12, y, 0], [-6.12, y - 2, 4], 0.047, yellow)
  }
  for (const z of [1, 2, 3, 4]) k.cyl([-6.12, 2.54 - z * 0.5, z], 0.045, 1.12, yellow)
  k.box([-6.02, 1.89, -10.5], [0.08, 0.21, 21], yellow)
  const roof = new Kit()
  roof.box([0, 10.13, -3], [20, 0.26, 36], 0x576464)
  roof.bake(scene, false)
  for (let z = -20; z <= 15; z += 6) {
    for (const y of [8.5, 9.78]) k.box([0, y, z], [20, 0.18, 0.24], iron)
    for (let j = 0; j < 16; j++)
      k.box([-9.375 + 1.25 * j, 9.14, z], [1.78, 0.099, 0.1], iron, [0, 0, j % 2 ? 0.796 : -0.796])
    for (const s of [-1, 1]) {
      k.rod([9.48 * s, 6.33, z], [7.1 * s, 8.58, z], 0.128, iron)
      k.box([5.25 * s, 8.31, z], [3.2, 0.21, 0.5], iron)
      k.box([5.25 * s, 8.18, z], [2.98, 0.066, 0.41], 0xfff1c7, undefined, 0, true)
    }
  }
  for (const s of [-1, 1]) k.box([s * 8.09, 7.88, -3], [0.36, 0.4, 36], iron)
  k.box([0, 7.33, -5.8], [16.4, 0.86, 0.69], 0xc88125)
  for (const y of [6.91, 7.76]) k.box([0, y, -5.8], [16.6, 0.126, 0.93], yellow)
  for (let x = -8; x < 8; x += 0.42)
    k.box([x, 7.32, -5.447], [0.16, 0.72, 0.02], x < -6 || x > 6 ? iron : 0xdb9429, [0, 0, -0.38])
  k.box([-3.45, 6.8, -5.75], [1.7, 0.71, 1.22], iron)
  for (const x of [-3.62, -3.3]) k.cyl([x, 5.74, -5.75], 0.023, 2, iron)
  k.box([-3.46, 4.61, -5.75], [0.6, 0.55, 0.51], yellow)
  k.hose(
    [
      [-3.46, 4.5, -5.75],
      [-3.46, 4, -5.75],
      [-3.2, 3.92, -5.75],
      [-3.12, 4.12, -5.75],
    ],
    0.07,
    iron,
  )
  card(scene, label('SWL  5 T', '#fff4cf', '#293938', 4), [0, 7.32, -5.4], 2, 0.51)
  k.bake(scene)
  scene.background = new T.Color(0xa7b3ac)
  scene.fog = new T.FogExp2(0xa1b3ad, 0.018)
  scene.add(new T.HemisphereLight(0xe5f6f5, 0xa39f85, 1.41))
  const sun = new T.DirectionalLight(0xfff2d5, 2.45)
  sun.position.set(-10, 17, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 22, bottom: -22, near: 0.1, far: 60 })
  sun.shadow.normalBias = 0.025
  sun.shadow.bias = -0.00018
  sun.shadow.radius = 2
  scene.add(sun)
  for (const z of [-15, -3, 7]) {
    const warm = new T.PointLight(0xffcb81, 38, 12, 1.7)
    warm.position.set(-4.55, 5, z)
    scene.add(warm)
  }
}
