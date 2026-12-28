import { gates } from '../station/plan'
import { Scenery } from '../station/scenery'
import { Lab } from '../lab/lighting'
import * as T from 'three/webgpu'
import R from '@dimforge/rapier3d-compat'
import { hall } from './hall'
import { card, shadeMap } from './kit'
import { Tool } from './tool'
import { propModel } from './props'
import { type Game } from '../physics/game'
import { RAD } from '../tuning'
export class View {
  private floorRay = new R.Ray(new T.Vector3(), { x: 0, y: -1, z: 0 })
  private rotation = new T.Quaternion()
  station?: Scenery
  lab?: Lab
  clean = false
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(72, 1, 0.035, 85)
  tool = new Tool()
  colliderView = false
  targetView = false
  lines = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicNodeMaterial({
      vertexColors: true,
      depthTest: false,
      transparent: true,
      opacity: 0.75,
    }),
  )
  mark = new T.Mesh(
    new T.SphereGeometry(0.055),
    new T.MeshBasicNodeMaterial({ color: 0xff4588, depthTest: false, transparent: true }),
  )
  models: T.Group[] = []
  spots: ReturnType<typeof card>[] = []
  constructor(
    readonly renderer: T.WebGPURenderer,
    g: Game,
  ) {
    renderer.shadowMap.enabled = !g.lab
    renderer.shadowMap.type = T.PCFShadowMap
    renderer.toneMapping = T.NoToneMapping
    if (g.lab) {
      this.lab = new Lab(!!g.mission)
      this.camera.fov = 61
    } else hall(this.scene)
    const shadow = shadeMap()
    for (const p of g.props.values()) {
      this.models.push(propModel(p, this.scene))
      if (!g.lab)
        this.spots.push(
          card(
            this.scene,
            shadow,
            [0, 0, 0],
            p.size[0] * 2.1,
            p.size[2] * 2.1,
            [-Math.PI / 2, 0, 0],
            false,
          ),
        )
    }
    this.lines.frustumCulled = false
    this.mark.renderOrder = 5
    this.scene.add(this.lines, this.mark)
    this.resize()
  }
  resize() {
    this.renderer.setPixelRatio(Math.min(1.5, devicePixelRatio))
    this.renderer.setSize(innerWidth, innerHeight, false)
    for (const cam of [this.camera, this.tool.camera]) {
      cam.aspect = innerWidth / innerHeight
      cam.updateProjectionMatrix()
    }
  }
  draw(g: Game, alpha: number, dt: number, kick: number, time: number) {
    this.camera.position.lerpVectors(g.prev, g.eye, alpha)
    this.camera.rotation.set(g.pitch + kick * RAD, g.yaw, 0, 'YXZ')
    for (const hit of g.marks.splice(0))
      this.lab?.decals.impact(hit.at.toArray(), hit.normal.toArray(), hit.size)
    // Keep an apron on each side of the last closed shutter for its frame
    // and trim. New rooms become visible on the first frame of door travel.
    const closed = g.mission?.travel.findIndex((t) => t === 0) ?? -1
    const limit = closed < 0 ? -Infinity : gates[closed][2] - 0.92
    this.lab?.limit(limit)
    let j = 0
    for (const p of g.props.values()) {
      const m = this.models[j],
        spot = this.spots[j++]
      const carrier = this.lab?.carriers[j - 1]
      m.visible = p.body.isEnabled() && Math.max(p.prev.z, p.body.translation().z) + 1.6 >= limit
      if (!m.visible) {
        carrier?.hide()
        continue
      }
      m.position.lerpVectors(p.prev, p.body.translation(), alpha)
      m.quaternion.copy(p.rot).slerp(this.rotation.copy(p.body.rotation()), alpha)
      if (carrier?.cached(m.position)) continue
      this.floorRay.origin = m.position
      const hit = g.world.castRay(this.floorRay, 4, true, R.QueryFilterFlags.ONLY_FIXED)
      if (this.lab) {
        this.lab.carriers[j - 1].update(this.lab.probes, p, m.position, dt, hit?.timeOfImpact)
        continue
      }
      spot.visible = !!hit
      if (hit) {
        spot.position.copy(m.position)
        spot.position.y += 0.018 - hit.timeOfImpact
        spot.material.opacity = 0.76 * Math.exp(-Math.max(0, hit.timeOfImpact - p.size[1] / 2) * 1.8)
      }
    }
    if (this.lab) {
      this.lab.projectShadows(this.camera.position)
      if (g.mission) {
        this.station ??= new Scenery(this.scene, this.lab)
        this.station.update(g.mission, this.lab, dt, limit)
      }
    }
    this.lines.visible = this.colliderView
    if (this.colliderView) {
      const buffers = g.world.debugRender()
      this.lines.geometry.dispose()
      this.lines.geometry = new T.BufferGeometry()
      this.lines.geometry.setAttribute('position', new T.BufferAttribute(buffers.vertices, 3))
      this.lines.geometry.setAttribute('color', new T.BufferAttribute(buffers.colors, 4))
    }
    this.mark.visible = this.targetView && !!(g.gun.held || g.gun.focus)
    if (this.mark.visible) this.mark.position.copy(g.gun.held ? g.gun.target : g.gun.focus!.point)
    this.tool.update(g, dt, kick, time)
    const r = this.renderer
    r.autoClear = true
    this.lab?.skybox.draw(r, this.camera)
    r.render(this.scene, this.camera)
    if (this.clean) return
    r.autoClear = false
    r.clearDepth()
    r.render(this.tool.scene, this.tool.camera)
  }
}
