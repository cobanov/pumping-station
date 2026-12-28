import * as T from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { XYZ } from '../physics/room'
type Paint = number | string
export const TAU = Math.PI * 2
export class Kit {
  private parts: T.BufferGeometry[] = []
  private lights: T.BufferGeometry[] = []
  private add(geo: T.BufferGeometry, at: XYZ, color: Paint, rot: XYZ = [0, 0, 0], glow = false) {
    const g = geo.index ? geo.toNonIndexed() : geo
    const c = new T.Color(color)
    const values = new Float32Array(g.getAttribute('position').count * 3)
    for (let i = 0; i < values.length; i += 3) c.toArray(values, i)
    g.setAttribute('color', new T.BufferAttribute(values, 3))
    g.rotateX(rot[0])
    g.rotateY(rot[1])
    g.rotateZ(rot[2])
    g.translate(...at)
    ;(glow ? this.lights : this.parts).push(g)
  }
  box(at: XYZ, sz: XYZ, color: Paint, rot?: XYZ, r = 0, glow = false) {
    this.add(r ? new RoundedBoxGeometry(...sz, 1, r) : new T.BoxGeometry(...sz), at, color, rot, glow)
  }
  cyl(
    at: XYZ,
    r: number,
    h: number,
    color: Paint,
    axis: 'x' | 'y' | 'z' = 'y',
    n = 24,
    glow = false,
    top = r,
  ) {
    this.add(
      new T.CylinderGeometry(top, r, h, n),
      at,
      color,
      axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : undefined,
      glow,
    )
  }
  rod(a: XYZ, b: XYZ, r: number, color: Paint, n = 10, glow = false) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b)
    const g = new T.CylinderGeometry(r, r, start.distanceTo(end), n)
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), end.clone().sub(start).normalize()),
    )
    this.add(g, start.lerp(end, 0.5).toArray(), color, undefined, glow)
  }
  hose(points: XYZ[], r: number, color: Paint, glow = false) {
    this.add(
      new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 24, r, 8),
      [0, 0, 0],
      color,
      undefined,
      glow,
    )
  }
  bake(parent: T.Object3D, shadows = true) {
    for (const batch of [this.parts, this.lights]) {
      if (!batch.length) continue
      const lit = batch === this.parts
      const mesh = new T.Mesh(mergeGeometries(batch), lit ? mat : emissive)
      mesh.castShadow = lit && shadows
      mesh.receiveShadow = lit && shadows
      parent.add(mesh)
      batch.forEach((g) => g.dispose())
      batch.length = 0
    }
  }
}
const mat = new T.MeshLambertNodeMaterial({ vertexColors: true })
const emissive = new T.MeshBasicNodeMaterial({ vertexColors: true })
export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 16
  return map
}
export function card(
  parent: T.Object3D,
  tex: T.Texture,
  at: XYZ,
  w: number,
  h: number,
  rot: XYZ = [0, 0, 0],
  lit = true,
) {
  const config = { map: tex, transparent: true, depthWrite: false }
  const plane = new T.Mesh(
    new T.PlaneGeometry(w, h),
    lit ? new T.MeshLambertNodeMaterial(config) : new T.MeshBasicNodeMaterial(config),
  )
  plane.position.set(...at)
  plane.rotation.set(...rot)
  plane.receiveShadow = lit
  parent.add(plane)
  return plane
}
export function label(text: string, fg: string, bg = '', ratio = 4) {
  const w = 512,
    h = Math.round(512 / ratio)
  return paint(w, h, (c) => {
    if (bg) {
      c.fillStyle = bg
      c.fillRect(0, 0, w, h)
    }
    c.fillStyle = fg
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '900 ' + Math.round(h * 0.98) + 'px "Arial Black", Arial, sans-serif'
    c.fillText(text, w * 0.5, h * 0.54, w * 0.94)
  })
}
export function shadeMap() {
  return paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#09110fff')
    g.addColorStop(0.42, '#131917b0')
    g.addColorStop(1, '#0b141300')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
}
