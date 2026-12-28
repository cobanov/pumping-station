import * as T from 'three/webgpu'
import {
  cameraPosition,
  cubeTexture,
  equirectUV,
  positionWorld,
  normalWorld,
  texture,
  vec2,
  vec3,
  mix,
  dot,
  float,
} from 'three/tsl'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import hdr from './kloofendal_overcast_puresky_2k.hdr?url&no-inline'
import { Kit } from '../view/kit'
import type { XYZ } from './layout'

export const skyScale = 1 / 16
const rail = 0x353e3b,
  light = 0xbcb7a4,
  oxide = 0x964521
function randomSequence() {
  let state = 918
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}
// Dimensions are authored at full scale. The complete miniature and its camera are
// scaled together, so a camera displacement of 16 m moves one sky unit.
function works(root: T.Object3D) {
  const k = new Kit(),
    rnd = randomSequence()
  function wire(a: XYZ, b: XYZ, sag: number, r = 0.038) {
    k.hose([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag, (a[2] + b[2]) / 2], b], r, 0x202a2b)
  }
  function tower(x: number, z: number, h: number, r: number) {
    const n = 12
    k.cyl([x, h / 2, z], r * 1.42, h, 0x88432e, 'y', n, false, r)
    for (let j = 0; j < 5; j++) {
      const y = h - j * r * 2.15 - r * 0.99
      k.cyl([x, y, z], r * (1.058 + 0.42 * (1 - y / h)), 2.15 * r, j % 2 ? 0xd1c0a7 : oxide, 'y', n)
    }
    k.cyl([x, h, z], r * 1.13, 0.5, rail, 'y', 16)
    for (const y of [h * 0.51, h * 0.76, h - 0.72]) {
      k.cyl([x, y, z], r * 1.57, 0.16, rail, 'y', n)
      for (let j = 0; j < n; j++) {
        const a = (j * Math.PI * 2) / n,
          b = ((j + 1) * Math.PI * 2) / n,
          R = r * 1.54
        const v: XYZ = [x + R * Math.cos(a), y + 0.98, z + R * Math.sin(a)]
        k.rod(v, [v[0], y, v[2]], 0.035, rail, 5)
        k.rod(v, [x + R * Math.cos(b), y + 0.98, z + R * Math.sin(b)], 0.035, rail, 5)
      }
    }
    for (const d of [-0.27, 0.27])
      k.rod([x + d, 0, z - r * 1.47], [x + d, h, z - r * 1.09], 0.061, rail, 5)
    k.cyl([x, h + 0.32, z], 0.14, 0.33, 0xff5731, 'y', 6, true)
  }
  function factory(x: number, z: number, w: number, h: number, d: number, base: number) {
    k.box([x, h / 2 - 1, z], [w, h + 2, d], base)
    k.box([x, h + 0.15, z], [w + 0.36, 0.38, d + 0.45], rail)
    const front = z - d * 0.5 - 0.04
    const bays = Math.max(1, Math.round(w / 3.6))
    for (let j = 0; j < bays; j++) {
      const u = x - w / 2 + ((j + 0.5) * w) / bays
      k.box([u - (w / bays) * 0.47, h / 2, front], [0.18, h, 0.17], 0x716d60)
      for (let y = 2.8; y < h - 0.7; y += 3.15) {
        const size = (w / bays) * 0.75
        k.box([u, y, front - 0.1], [size, 1.83, 0.18], rail)
        for (const dx of [-0.246, 0.246]) {
          k.box(
            [u + size * dx, y, front - 0.21],
            [size * 0.46, 1.59, 0.05],
            rnd() < 0.085 ? 0xe3ac60 : rnd() < 0.52 ? 0x586666 : 0x2d3737,
          )
        }
        k.box([u, y + 0.23, front - 0.255], [size, 0.084, 0.032], rail)
        k.box([u, y - 0.92, front - 0.26], [size + 0.2, 0.125, 0.31], 0x817969)
        for (const dx of [-0.241, 0.241])
          k.box([u + size * dx, y, front - 0.253], [0.059, 1.62, 0.047], rail)
      }
      if (rnd() < 0.4) {
        k.cyl([u, h + 1, z], 0.31, 2.2, rail, 'y', 8)
        k.cyl([u, h + 2.04, z], 0.47, 0.27, rail, 'y', 8)
      }
    }
    for (const y of [1.37, h - 0.18]) k.box([x, y, front - 0.22], [w, 0.17, 0.26], 0x4b4841)
    for (const s of [-1, 1]) {
      const a = x + s * 0.439 * w
      k.cyl([a, h / 2, front - 0.36], 0.108, h, 0x4f5d56, 'y', 8)
      k.box([x + s * 0.369 * w, h + 2.05, z], [0.086, 5, 0.071], rail)
      for (const y of [h + 2, h + 3, h + 4]) k.box([x + s * 0.369 * w, y, z], [2, 0.064, 0.058], rail)
    }
    k.box([x, h + 0.79, z + 0.5], [w * 0.61, 1.39, d * 0.54], 0x555f5b)
  }
  function crane(x: number, z: number, scale: number, side: number) {
    const p = (dx: number, dy: number, dz = 0): XYZ => [
      x + side * dx * scale,
      dy * scale,
      z + dz * scale,
    ]
    const bar = (a: XYZ, b: XYZ, r: number, c = rail) => k.rod(a, b, r * scale, c, 6)
    const body = (a: XYZ, s: XYZ, c: number) => k.box(a, [s[0] * scale, s[1] * scale, s[2] * scale], c)
    for (const j of [-1, 1]) {
      for (const t of [-1, 1]) {
        bar(p(j * 4, 0, 3 * t), p(j * 0.9, 9, 1.4 * t), 0.56)
        bar(p(j * 3.2, 2, 3 * t), p(-j * 1.5, 7, 1.55 * t), 0.16)
      }
      bar(p(j * 2.8, 4, -2.6), p(j * 2.8, 4, 2.6), 0.16)
    }
    k.cyl(p(0, 9.2), 2.6 * scale, 1.63 * scale, rail, 'y', 14)
    body(p(2.2, 11.2), [10, 2.9, 4.8], 0xa94d25)
    body(p(6.9, 11.45), [2.3, 3.4, 5.05], rail)
    body(p(-2, 12.93, -1.7), [3.36, 3.9, 2.53], 0xb16a39)
    for (let j = 0; j < 3; j++) body(p(-3 + j, 13.47, -3.01), [0.83, 1.62, 0.11], 0x1a2b2c)
    body(p(-2, 15.02, -1.74), [3.7, 0.25, 2.9], rail)
    for (const j of [-1, 1]) {
      bar(p(5.3, 12, j * 1.8), p(2.1, 21.7, j * 0.43), 0.25, oxide)
      bar(p(-0.53, 12, j * 1.8), p(2.1, 21.7, j * 0.43), 0.25, oxide)
      bar(p(2.1, 21.7, j * 0.43), p(-22.2, 26, j * 0.53), 0.055)
      const boom = (f: number, u: number, t: number) =>
        p(-1 - 22 * f, 12 + 14 * f + u * (2.55 - 1.4 * f), t * (1.55 - f))
      for (let n = 0; n < 13; n++) {
        const a = n / 13,
          b = (n + 1) / 13
        for (const v of [0, 1]) bar(boom(a, v, j), boom(b, v, j), 0.14, oxide)
        bar(boom(a, n % 2, j), boom(b, 1 - (n % 2), j), 0.081, oxide)
        bar(boom(a, 1, j), boom(a, 1, -j), 0.077, rail)
      }
      bar(p(-23, 26, j * 0.32), p(-23, 9), 0.047)
    }
    body(p(-23, 8.63), [0.63, 1.2, 0.71], 0x423934)
    k.hose([p(-23, 8.4), p(-23, 7.5), p(-23.44, 7.44), p(-23.65, 7.78)], 0.105 * scale, rail)
  }
  // The waterline, layered warehouse facades and industrial silhouettes.
  k.box([0, -2.6, 57], [280, 5.3, 12], 0x4f5047)
  k.box([0, 0.27, 51], [260, 0.46, 1.4], 0x888271)
  for (let i = -20; i < 21; i++) k.box([6 * i, -0.9, 50.82], [0.54, 3.18, 0.6], rail)
  for (let i = -11; i <= 11; i++) {
    const h = 14 + rnd() * 29
    k.box([i * 15, h * 0.5, 135 + rnd() * 70], [14 + rnd() * 17, h, 21], 0x667677)
    if (i % 3 === 0) k.cyl([i * 15, h, 143], 1.21, 27, rail)
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const h = 4 + rnd() * 8
      k.box([s * (63 + rnd() * 33), h * 0.5, -76 + i * 14], [22, h, 13], i % 2 ? 0x8c8975 : 0x725744)
      k.box([s * 27, -2, -64 + i * 12], [16, 4, 12], 0x666454)
    }
    k.box([0, 1, -56], [160, 10, 12], 0x657063)
  }
  factory(-14, 70, 23, 12, 19, 0x986551)
  factory(11, 91, 30, 17, 15, 0x858274)
  factory(-35, 69, 17, 8.8, 21, 0xb8a684)
  factory(36, 67, 14, 14, 18, 0x9c674f)
  tower(-22, 79, 37, 1.73)
  tower(-14, 83, 30, 1.3)
  tower(61, 115, 36, 2.14)
  tower(-36, -4, 37, 1.92)
  for (let j = 0; j < 4; j++) {
    const x = -3 + 4.4 * j,
      h = 8 + (j % 2) * 1.5
    k.cyl([x, h / 2, 65], 2.11, h, 0x9a9c8e, 'y', 18)
    for (const y of [0.8, h - 0.52]) k.cyl([x, y, 65], 2.17, 0.28, rail, 'y', 18)
    k.cyl([x, h + 0.45, 65], 2.16, 0.97, 0x636758, 'y', 18, false, 0.63)
  }
  crane(17, 54, 1, 1)
  crane(-63, 95, 0.78, -1)
  for (let i = -3; i <= 3; i++) {
    k.box([i * 15, 3.35, 52], [0.19, 7, 0.21], rail)
    k.box([i * 15, 6.23, 52], [0.22, 0.2, 2.8], rail)
    for (const d of [-1, 1]) wire([i * 15, 6.3, 52 + d], [(i + 1) * 15, 6.3, 52 + d], 1.17)
  }
  // Moored work barge.
  k.box([-6, -1.1, 40], [15.8, 1.04, 3.66], 0x283533)
  k.box([-6, -0.48, 40], [15, 0.3, 3.45], 0x8a492e)
  k.box([-11.5, 0.48, 40], [3.1, 2, 3.1], 0xd5c29c)
  k.box([-11.5, 1.58, 40], [3.43, 0.19, 3.3], rail)
  for (const x of [-12.4, -11.5, -10.6]) k.box([x, 0.95, 38.4], [0.72, 0.72, 0.09], rail)
  k.cyl([-10.9, 2.35, 40.4], 0.065, 3.81, rail)
  for (let i = 0; i < 4; i++)
    k.box([-7 + i * 2.07, 0.12, 40], [1.89, 1.14, 2.76], i % 2 ? 0x586b64 : 0x77402b)
  // Window mullions, rooftop tanks and a pipe bridge tie the two banks together.
  for (let j = 0; j < 2; j++) {
    const z = 56 + j * 1.21
    k.cyl([-3, 5 + j * 0.31, z], 0.24, 27, j ? 0x6c7876 : 0x8a5435, 'x', 12)
    for (let x = -15; x < 11; x += 3) {
      k.cyl([x, 5 + j * 0.31, z], 0.32, 0.13, 0x533b31, 'x', 12)
      k.box([x, 4.46, z], [2.97, 0.1, 0.12], rail)
      k.box([x, 5.87, z], [2.97, 0.1, 0.12], rail)
      k.rod([x - 1.5, 4.49, z], [x, 5.89, z], 0.076, rail)
      k.rod([x + 1.5, 4.49, z], [x, 5.89, z], 0.076, rail)
    }
  }
  for (const x of [-14, -3, 8]) k.box([x, 2.21, 56.42], [0.51, 4.63, 1.53], rail)
  for (const x of [6, 31]) {
    const z = x === 6 ? 87 : 70
    const y = x === 6 ? 18 : x === 31 ? 15 : 13
    for (const j of [-1, 1]) k.rod([x + j * 1.9, y - 1, z], [x + j * 1.66, y + 3, z], 0.17, rail)
    k.cyl([x, y + 4.7, z], 2.41, 3.7, 0x5e6661, 'y', 16)
    k.cyl([x, y + 6.97, z], 2.67, 1.08, rail, 'y', 16, false, 0.25)
    k.cyl([x, y + 7.89, z], 0.12, 1.12, rail, 'y', 8)
  }
  for (let j = 0; j < 21; j++) {
    const z = 6 + j * 2.25
    for (const s of [-1, 1]) {
      k.box([s * 19, -0.77, z], [0.44, 2.9, 0.31], 0x443b31)
      k.box([s * 19, 1.04, z], [0.27, 1.64, 0.13], rail)
      k.box([s * 19, 1.8, z], [0.18, 0.113, 2.27], 0xa97c35)
      k.box([s * 19, 0.41, z], [0.93, 0.42, 2.25], 0x9f9884)
    }
  }
  for (let j = 0; j < 8; j++) {
    const x = -12.9 + j * 1.92
    const ring: XYZ[] = Array.from({ length: 13 }, (_, n) => [
      x + 0.31 * Math.cos((n * Math.PI) / 6),
      -0.89 + 0.31 * Math.sin((n * Math.PI) / 6),
      38.06,
    ])
    k.hose(ring, 0.103, 0x111a19)
    k.box([x, -0.42, 38.33], [0.08, 0.09, 0.45], rail)
  }
  k.box([-6, -1.45, 38.14], [15.79, 0.17, 0.08], 0x984633)
  for (let j = 0; j < 3; j++) {
    const y = -0.32 + j * 0.29
    k.box([-4.57, y, 38.235], [11.69, 0.05, 0.09], 0x222522)
  }
  for (let x = -10; x < 1; x += 0.92) k.cyl([x, -0.19, 38.24], 0.035, 0.98, rail, 'y', 6)
  k.cyl([-11, 0.94, 40], 0.83, 0.12, rail, 'y', 16)
  k.box([-10.9, 3.5, 40.4], [1.72, 0.1, 0.14], rail)
  k.box([-10.9, 2.99, 40.4], [0.82, 0.063, 0.075], rail)
  k.bake(root, false)
}
export class Skybox {
  scene = new T.Scene()
  root = new T.Group()
  camera = new T.PerspectiveCamera(61, 1, 0.002, 36)
  async init(renderer: T.WebGPURenderer) {
    const skyReady = new HDRLoader().loadAsync(hdr)
    this.root.scale.setScalar(skyScale)
    this.scene.add(this.root)
    const sky = await skyReady
    sky.wrapS = T.RepeatWrapping
    const dome = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false })
    const dir = positionWorld.sub(cameraPosition).normalize()
    const c = texture(sky, equirectUV(dir).add(vec2(-0.245, 0.042))).rgb
    const grey = dot(c, vec3(0.23, 0.64, 0.13))
    const greySky = mix(c, vec3(grey), 0.52).mul(vec3(0.393, 0.426, 0.43))
    dome.colorNode = mix(vec3(0.61, 0.65, 0.6), greySky, dir.y.mul(4.6).saturate())
    const sphere = new T.Mesh(new T.SphereGeometry(420, 36, 20), dome)
    sphere.renderOrder = -5
    this.root.add(sphere)
    this.scene.fog = new T.FogExp2(0xb1bdb5, 0.0083 / skyScale)
    const sun = new T.DirectionalLight(0xffe7c1, 1.85)
    sun.position.set(-10, 8.4, 5.5)
    this.scene.add(sun, new T.HemisphereLight(0xe2f2fc, 0xb4aaa0, 1.54))
    works(this.root)
    // The same distant scene feeds static room reflections and the canal.
    const randomSequenceValue = randomSequence()
    const grain = new T.DataTexture(
      new Uint8Array(128 * 128).map(() => Math.round(randomSequenceValue() * 255)),
      128,
      128,
      T.RedFormat,
    )
    grain.generateMipmaps = true
    grain.minFilter = T.LinearMipmapLinearFilter
    grain.magFilter = T.LinearFilter
    grain.wrapS = grain.wrapT = T.RepeatWrapping
    grain.needsUpdate = true
    const building = this.root.children.find(
      (o) => o instanceof T.Mesh && o.material.isMeshLambertNodeMaterial,
    ) as T.Mesh
    const facade = new T.MeshLambertNodeMaterial({ vertexColors: true })
    const plane = normalWorld.x.abs().greaterThan(0.58).select(positionWorld.zy, positionWorld.xy)
    const corrosion = texture(grain, plane.mul(vec2(0.57, 0.063))).r
    const dirt = texture(grain, plane.mul(0.137)).r
    const fine = texture(grain, plane.mul(2.61)).r
    facade.colorNode = vec3(corrosion.mul(0.57).add(dirt.mul(0.52)).add(fine.mul(0.42)).add(0.13))
    building.material = facade
    const target = new T.CubeRenderTarget(512, {
      type: T.HalfFloatType,
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
    })
    const capture = new T.CubeCamera(0.01, 36, target)
    capture.position.set(0, 1.3 * skyScale, 13.3 * skyScale)
    capture.update(renderer, this.scene)
    const surface = new T.MeshBasicNodeMaterial({ fog: false })
    const random = randomSequence(),
      data = new Uint8Array(256 * 256 * 4)
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.floor(random() * 256)
      data[i + 1] = Math.floor(random() * 256)
      data[i + 2] = 128
      data[i + 3] = 255
    }
    const noise = new T.DataTexture(data, 256, 256)
    noise.generateMipmaps = true
    noise.magFilter = T.LinearFilter
    noise.minFilter = T.LinearMipmapLinearFilter
    noise.wrapS = noise.wrapT = T.RepeatWrapping
    noise.needsUpdate = true
    const wave = texture(noise, positionWorld.xz.mul(vec2(0.22, 1.33)))
      .rg.sub(0.5)
      .add(
        texture(noise, positionWorld.xz.mul(vec2(0.75, 4.2)))
          .rg.sub(0.5)
          .mul(0.61),
      )
    const reflected = vec3(dir.x.add(wave.x.mul(0.025)), dir.y.negate().add(wave.y.mul(0.145)), dir.z)
    const bank = cubeTexture(target.texture, reflected).level(float(1.75)).rgb
    surface.colorNode = mix(vec3(0.055, 0.1, 0.095), bank, dir.y.abs().oneMinus().pow(4).mul(0.74))
    const water = new T.Mesh(new T.PlaneGeometry(510, 510), surface)
    water.rotation.x = -Math.PI / 2
    water.position.y = -1.65
    this.root.add(water)
    return target.texture
  }
  draw(renderer: T.WebGPURenderer, eye: T.PerspectiveCamera) {
    const c = this.camera
    c.position.copy(eye.position).multiplyScalar(skyScale)
    c.quaternion.copy(eye.quaternion)
    c.aspect = eye.aspect
    c.fov = eye.fov
    c.updateProjectionMatrix()
    renderer.render(this.scene, c)
    renderer.autoClear = false
    renderer.clearDepth()
  }
}
