import { Decals } from './decals'
import { Skybox } from './skybox'
import type Node from 'three/src/nodes/core/Node.js'
import * as T from 'three/webgpu'
import {
  attribute,
  normalWorld,
  positionLocal,
  normalLocal,
  vec2,
  vec3,
  uniform,
  texture,
  dot,
  positionWorld,
  float,
  Fn,
  If,
  cubeTexture,
  reflect,
  cameraPosition,
} from 'three/tsl'
import {
  stationStart,
  width,
  height,
  probeCount,
  probePoint,
  surfaces,
  unlit,
  captures,
  type Face,
} from './layout'
import { makeFinish, releaseFields } from './textures'
import { sampleProbes, strongest, ambientCube, lightSlots } from './probes'
import { geometry, loadMaterials, mode, worldMaterial, diagnosticExposure } from './shader'
import url from './bay.bin?url&no-inline'
import type { Prop } from '../physics/room'
type V = T.Vector3
const vector = () => uniform(new T.Vector3())
let wear: T.DataTexture
function patina() {
  if (!wear) {
    wear = new T.DataTexture(makeFinish('stone').base, 512, 512)
    wear.wrapS = wear.wrapT = T.RepeatWrapping
    wear.magFilter = T.LinearFilter
    wear.generateMipmaps = true
    wear.minFilter = T.LinearMipmapLinearFilter
    wear.anisotropy = 16
    wear.needsUpdate = true
  }
  return wear
}
export class Carrier {
  ambient = Array.from({ length: 6 }, vector)
  power = Array.from({ length: 4 }, vector)
  dir = Array.from({ length: 4 }, vector)
  shadow = uniform(new T.Vector4())
  strength = uniform(0)
  first = true
  private sample = ambientCube()
  private lights = lightSlots()
  private at = new T.Vector3()
  private settled = 0
  private distance?: number
  // No relighting or floor trace for a sleeping body after the probe fade.
  cached(at: V) {
    return !this.first && this.settled > 1.3 && this.at.distanceToSquared(at) < 1e-10
  }
  hide() {
    this.strength.value = 0
    this.first = true
  }
  constructor(root: T.Group) {
    const n = normalWorld,
      axes = [n.x, n.y, n.z]
    let light: Node<'vec3'> = vec3(0)
    for (const [i, a] of axes.entries())
      light = light.add(
        a
          .greaterThan(0)
          .select(this.ambient[2 * i], this.ambient[2 * i + 1])
          .mul(a.mul(a)),
      )
    for (let i = 0; i < 4; i++)
      light = light.add(this.power[i].mul(dot(n, this.dir[i]).mul(0.5).add(0.5).pow(2)))
    root.traverse((o) => {
      if (!(o instanceof T.Mesh) || o.material instanceof T.MeshBasicNodeMaterial) return
      const map = o.material.map as T.Texture | undefined
      const m = new T.MeshBasicNodeMaterial()
      const normal = normalLocal.abs()
      const plane = normal.y
        .greaterThan(0.66)
        .select(positionLocal.xz, normal.x.greaterThan(0.68).select(positionLocal.zy, positionLocal.xy))
      const grain = texture(patina(), plane).r.sub(0.58)
      const streaks = texture(patina(), plane.mul(vec2(1.45, 0.23))).r.sub(0.58)
      const finish = attribute('color', 'vec3').mul(
        grain.mul(1.66).add(streaks.mul(1.15)).add(0.86).max(0.28),
      )
      const albedo = map ? texture(map).rgb : finish
      m.colorNode = mode.equal(2).select(light.mul(diagnosticExposure), light.mul(albedo).mul(0.78))
      if (map) {
        m.opacityNode = texture(map).a
        m.alphaTest = 0.48
      }
      o.material = m
      o.castShadow = o.receiveShadow = false
    })
  }
  update(probes: Float32Array, p: Pick<Prop, 'size'>, at: V, dt: number, distance?: number) {
    if (this.cached(at) && this.distance === distance) return
    const k = this.first ? 1 : 1 - Math.exp(-dt * 9)
    if (this.first || this.at.distanceToSquared(at) >= 1e-10) {
      this.at.copy(at)
      this.settled = this.first ? 2 : 0
      this.first = false
      sampleProbes(probes, at, this.sample)
      strongest(at, this.lights)
      for (let i = 0; i < 4; i++) {
        this.dir[i].value.copy(this.lights[i].dir)
        this.power[i].value.copy(this.lights[i].power)
      }
    } else this.settled += dt
    this.distance = distance
    for (let i = 0; i < 6; i++) this.ambient[i].value.lerp(this.sample[i], k)
    const lift = Math.max(0, (distance ?? 8) - p.size[1] / 2)
    const cast = Math.min(1, this.ambient[1].value.y) * p.size[1] * 0.39
    this.shadow.value.set(
      at.x + cast,
      at.y - (distance ?? 8),
      at.z - cast * 0.45,
      Math.max(p.size[0], p.size[2]) * 1.18 + lift * 0.2,
    )
    this.strength.value = 0.96 * Math.exp(-lift * 1.8)
  }
}
export class Lab {
  reflections: T.CubeTexture[] = []
  decals!: Decals
  skybox = new Skybox()
  probes = new Float32Array(0)
  samples = new T.Group()
  mirrors = new T.Group()
  carriers: Carrier[] = []
  shadows = Array.from({ length: 12 }, () => ({
    shadow: uniform(new T.Vector4(0, 0, 0, 1)),
    strength: uniform(0),
  }))
  private staticParts: { mesh: T.Mesh; farEdge: number }[] = []
  private lastLimit = Number.NEGATIVE_INFINITY
  private watch(mesh: T.Mesh) {
    mesh.geometry.computeBoundingBox()
    this.staticParts.push({ mesh, farEdge: mesh.geometry.boundingBox!.max.z })
  }
  // Z decreases along the route. Keep batches which straddle a bulkhead.
  // The shutters latch permanently and previously visited rooms stay open.
  limit(z: number) {
    if (this.lastLimit === z) return
    this.lastLimit = z
    for (const { mesh, farEdge } of this.staticParts) mesh.visible = farEdge >= z
  }
  constructor(readonly campaign = false) {}
  projectShadows(eye: V) {
    const active = this.carriers.filter((c) => c.strength.value > 0.001)
    const distance = (c: Carrier) => {
      const v = c.shadow.value
      return (eye.x - v.x) ** 2 + (eye.z - v.z) ** 2
    }
    active.sort((a, b) => distance(a) - distance(b))
    this.shadows.forEach((s, i) => {
      s.strength.value = active[i]?.strength.value ?? 0
      if (active[i]) {
        const v = s.shadow.value.copy(active[i].shadow.value)
        v.w = 1 / (v.w * v.w)
      }
    })
  }
  async init(renderer: T.WebGPURenderer, scene: T.Scene, models: T.Group[]) {
    const rawBake = fetch(url).then(async (response) => {
      if (!response.ok || !response.body) throw new Error('Could not load station lighting')
      const unpacked = response.body.pipeThrough(new DecompressionStream('gzip'))
      return new Uint16Array(await new Response(unpacked).arrayBuffer())
    })
    const [raw, sky] = await Promise.all([
      rawBake,
      this.skybox.init(renderer),
      loadMaterials(this.campaign),
    ])
    const end = width * height * 16
    if (raw.length !== end + probeCount * 18)
      throw new Error('Bake does not match layout. Run npm run bake.')
    this.probes = Float32Array.from(raw.subarray(end), T.DataUtils.fromHalfFloat)
    const atlas = new T.DataArrayTexture(raw.subarray(0, end), width, height, 4)
    atlas.type = T.HalfFloatType
    atlas.magFilter = atlas.minFilter = T.LinearFilter
    atlas.generateMipmaps = false
    atlas.needsUpdate = true
    const groups = new Map<string, Face[]>()
    for (const [i, s] of surfaces.entries()) {
      if (!this.campaign && i >= stationStart) break
      if (this.campaign && i < stationStart && (s.mat === 'shutter' || s.mat === 'sign')) continue
      const key = s.mat + '-' + s.cube
      const batch = groups.get(key) ?? []
      batch.push(s)
      groups.set(key, batch)
    }
    const room = new T.Scene()
    room.background = sky
    const batches = Array.from(groups.values(), (faces) => {
      const { mat, cube } = faces[0]
      const mesh = new T.Mesh(geometry(faces), worldMaterial(mat, atlas))
      room.add(mesh)
      return { mesh, mat, cube }
    })
    // Capture static diffuse radiance first, without binding the render targets as samplers.
    this.decals = new Decals(atlas, this.campaign)
    room.add(this.decals.root)
    const cubes = captures.map((p) => {
      const target = new T.CubeRenderTarget(128, {
        type: T.HalfFloatType,
        generateMipmaps: true,
        minFilter: T.LinearMipmapLinearFilter,
      })
      const camera = new T.CubeCamera(0.045, 32, target)
      camera.position.set(...p)
      camera.update(renderer, room)
      const m = new T.MeshBasicNodeMaterial()
      m.colorNode = cubeTexture(
        target.texture,
        reflect(positionWorld.sub(cameraPosition).normalize(), normalWorld),
      )
      const ball = new T.Mesh(new T.SphereGeometry(0.42, 40, 20), m)
      ball.position.set(...p)
      this.mirrors.add(ball)
      return target.texture
    })
    this.reflections = cubes
    // Evaluate the soft projections only in the static receiver shader. A carried
    // prop cannot paint a floor shadow across another moving object or a wall.
    this.carriers = models.map((model) => new Carrier(model))
    // Skip projection work on vertical surfaces and ceilings. Compute
    // the reciprocal footprint once per actor, outside the fragment shader.
    const shade = Fn(() => {
      const attenuation = float(1).toVar()
      If(normalWorld.y.greaterThan(0), () => {
        for (const actor of this.shadows) {
          const s = actor.shadow
          const v = positionWorld.sub(s.xyz)
          const radial = dot(v.xz, v.xz).mul(s.w)
          const d = float(1).sub(radial).saturate()
          const plane = float(1).sub(v.y.abs().mul(28)).saturate().mul(normalWorld.y)
          attenuation.mulAssign(float(1).sub(d.mul(d).mul(plane).mul(actor.strength)))
        }
      })
      return attenuation
    })()
    for (const { mesh, mat, cube } of batches) {
      if (!unlit(mat)) {
        mesh.material.dispose()
        mesh.material = worldMaterial(mat, atlas, cubes[cube], shade)
      }
      scene.add(mesh)
      if (this.campaign) this.watch(mesh)
    }
    if (this.campaign) for (const item of this.decals.root.children) this.watch(item as T.Mesh)
    scene.add(this.decals.root)
    scene.background = null
    releaseFields()
    scene.add(this.samples, this.mirrors)
    this.setMode(1)
  }
  private initDebugProbes() {
    const samples = new T.InstancedMesh(
      new T.SphereGeometry(0.052, 8, 6),
      new T.MeshBasicMaterial(),
      probeCount,
    )
    for (let i = 0; i < probeCount; i++) {
      samples.setMatrixAt(i, new T.Matrix4().makeTranslation(probePoint(i)))
      const c = new T.Color(0)
      for (let j = 0; j < 6; j++) c.add(new T.Color().fromArray(this.probes, 18 * i + 3 * j))
      samples.setColorAt(i, c.multiplyScalar(0.25))
    }
    this.samples.add(samples)
  }
  setMode(n: number) {
    mode.value = n
    this.decals.root.visible = this.decals.enabled && ![2, 4, 5, 6, 9].includes(n)
    if (n === 7 && this.samples.children.length === 0) this.initDebugProbes()
    this.samples.visible = n === 7
    this.mirrors.visible = n === 8
  }
}
