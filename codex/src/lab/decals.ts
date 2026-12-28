import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three/webgpu'
import { attribute, int, texture } from 'three/tsl'
import { paint } from '../view/kit'
import { project, type Stamp } from './project'
import type { XYZ } from './layout'
type Art =
  | 'warning'
  | 'electric'
  | 'load'
  | 'danger'
  | 'canal'
  | 'crack'
  | 'leak'
  | 'stain'
  | 'impact'
  | 'tread'
  | 'clear'
  | 'arrow'
  | 'gauge'
function artwork(kind: Art) {
  let seed = 127
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  return paint(512, 512, (c) => {
    const rect = (color: string, x: number, y: number, w: number, h: number) => {
      c.fillStyle = color
      c.fillRect(x, y, w, h)
    }
    function text(str: string, y: number, px: number, color: string, max = 453) {
      c.fillStyle = color
      c.font = '1000 ' + px + 'px Arial'
      c.textAlign = 'center'
      c.fillText(str, 256, y, max)
    }
    function path(color: string, width: number, pts: number[][]) {
      c.beginPath()
      c.moveTo(pts[0][0], pts[0][1])
      for (const [x, y] of pts.slice(1)) c.lineTo(x, y)
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke()
    }
    const yellow = '#ffbc39',
      ink = '#172725',
      white = '#eee5c9',
      coral = '#c24c29',
      blue = '#245564'
    function wear(strength: number) {
      c.save()
      c.globalCompositeOperation = 'source-atop'
      for (let i = 0; i < 9400; i++) {
        const n = rand()
        rect(n > 0.32 ? '#37200e36' : '#fff6d63a', rand() * 512, rand() * 512, rand() * 3, rand() * 5)
      }
      for (let i = 0; i < 66; i++)
        rect('#4528160d', rand() * 512, rand() * 512, rand() * 8, rand() * 251)
      c.globalCompositeOperation = 'destination-out'
      for (let i = 0; i < strength; i++) {
        const x = rand() * 512,
          y = rand() * 512
        rect('#000a', x, y, rand() * 6, rand() * 5)
        rect('#000', x, rand() > 0.5 ? rand() * 6 : 508 - rand() * 8, rand() * 12, rand() * 10)
      }
      c.restore()
    }
    function circle(x: number, y: number, r: number, color: string) {
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fillStyle = color
      c.fill()
    }
    function waves(x: number, y: number, color: string, r: number, count: number) {
      c.beginPath()
      for (let j = 0; j < count; j++) {
        c.moveTo(x + j * 2 * r, y)
        c.quadraticCurveTo(x + j * 2 * r + r, y + r, x + j * 2 * r + 2 * r, y)
      }
      c.strokeStyle = color
      c.lineWidth = r * 0.32
      c.stroke()
    }
    if (kind === 'load' || kind === 'electric' || kind === 'danger') {
      rect(ink, 0, 0, 512, 512)
      rect(yellow, 10, 10, 492, 492)
      rect(ink, 22, 22, 468, 102)
      text(kind === 'load' ? 'CAUTION' : 'DANGER', 104, 88, yellow)
      if (kind === 'electric') {
        c.fillStyle = ink
        c.beginPath()
        for (const [x, y] of [
          [249, 143],
          [337, 143],
          [266, 216],
          [330, 216],
          [194, 339],
          [235, 251],
          [182, 251],
        ])
          c.lineTo(x, y)
        c.fill()
      } else if (kind === 'load') {
        path(ink, 14, [
          [256, 145],
          [256, 175],
          [276, 193],
          [276, 208],
          [256, 219],
          [236, 210],
          [232, 198],
        ])
        path(ink, 8, [
          [154, 274],
          [256, 221],
          [358, 274],
        ])
        rect(ink, 148, 270, 216, 57)
        for (let j = 0; j < 5; j++) rect(yellow, 172 + j * 38, 280, 7, 36)
      } else {
        circle(256, 241, 86, ink)
        circle(256, 241, 62, yellow)
        for (let j = 0; j < 4; j++) {
          c.save()
          c.translate(256, 241)
          c.rotate((j * Math.PI) / 2)
          rect(ink, -6, -112, 12, 72)
          c.restore()
        }
        circle(256, 241, 18, ink)
      }
      text(
        kind === 'electric' ? '480 VOLTS' : kind === 'load' ? 'MOVING LOAD' : 'LIVE FIRE',
        398,
        72,
        ink,
      )
      text(
        kind === 'electric' ? 'ISOLATE FIRST' : kind === 'load' ? 'KEEP CLEAR' : 'RESTRICTED',
        465,
        46,
        ink,
      )
      wear(1200)
    } else if (kind === 'warning') {
      rect(ink, 0, 0, 512, 512)
      rect(yellow, 9, 9, 494, 494)
      rect(ink, 22, 22, 468, 102)
      text('WARNING', 104, 88, yellow)
      path(ink, 15, [
        [256, 152],
        [139, 306],
        [373, 306],
        [256, 152],
      ])
      path(ink, 12, [
        [253, 210],
        [253, 267],
        [320, 267],
      ])
      waves(215, 255, ink, 16, 3)
      text('HIGH WATER', 398, 77, ink)
      text('STAY BACK', 463, 45, ink)
      for (const x of [13, 499]) for (const y of [13, 499]) circle(x, y, 5, '#654421')
      wear(940)
    } else if (kind === 'canal') {
      rect(white, 0, 0, 512, 512)
      rect(blue, 16, 16, 480, 354)
      circle(336, 159, 106, '#e77140')
      for (const [x, y, w] of [
        [71, 138, 44],
        [138, 64, 56],
        [210, 181, 35],
      ]) {
        rect(white, x, y, w, 253 - y)
        rect(ink, x + w * 0.72, y, w * 0.28, 253 - y)
        rect(white, x - 3, y - 4, w + 6, 13)
      }
      rect(ink, 42, 209, 240, 54)
      rect(ink, 158, 234, 301, 29)
      for (let i = 0; i < 7; i++) rect(yellow, 57 + i * 30, 220, 15, 17)
      for (const y of [276, 310, 342]) waves(38, y, white, 27, 8)
      text('KEEP OUR CANAL', 429, 58, ink)
      text('CLEAN', 490, 67, coral)
      wear(1250)
    } else if (kind === 'clear') {
      rect(coral, 0, 0, 512, 512)
      rect(white, 8, 16, 496, 480)
      rect(coral, 16, 29, 480, 454)
      text('KEEP CLEAR', 341, 250, white, 440)
      wear(1240)
    } else if (kind === 'gauge') {
      rect(white, 0, 0, 512, 512)
      for (let i = 0; i < 20; i++) {
        const color = i % 10 < 5 ? ink : coral
        rect(color, 0, i * 25.6, i % 5 === 0 ? 320 : 157, 12.8)
        if (i % 5 === 0) {
          c.font = 'bold 40px monospace'
          c.fillStyle = color
          c.fillText(String(20 - i), 340, i * 25.6 + 37, 156)
        }
      }
      wear(400)
    } else if (kind === 'arrow') {
      c.fillStyle = yellow
      c.beginPath()
      for (const [x, y] of [
        [32, 185],
        [285, 185],
        [285, 51],
        [490, 256],
        [285, 461],
        [285, 327],
        [32, 327],
      ])
        c.lineTo(x, y)
      c.fill()
      wear(4200)
    } else if (kind === 'tread') {
      c.globalAlpha = 0.57
      for (let y = 0; y < 510; y += 23)
        for (const s of [-1, 1]) {
          for (let j = 0; j < 3; j++)
            path('#211c14ae', 11, [
              [256 + s * (j * 71 + 3), y],
              [256 + s * (j * 71 + 64), y + 8],
            ])
        }
      wear(9700)
    } else if (kind === 'leak') {
      for (let i = 0; i < 1300; i++) {
        const x = rand() * 512,
          v = Math.sin((x * Math.PI) / 512)
        const length = (0.36 + 0.18 * Math.cos(x * 0.072) + 0.45 * rand() ** 4) * v * 512
        const g = c.createLinearGradient(0, 0, 0, length + 1)
        g.addColorStop(0, '#23191119')
        g.addColorStop(0.77, '#48301c0c')
        g.addColorStop(1, '#37241500')
        c.fillStyle = g
        c.fillRect(x, 0, rand() * 10, length)
      }
      for (let i = 0; i < 130; i++) {
        const x = rand() * 387 + 62,
          y = 28 + rand() ** 3 * 448
        rect(i % 3 === 0 ? '#75341636' : '#150d0b38', x, 0, rand() * 3, y)
      }
    } else {
      const impact = kind === 'impact',
        stain = kind === 'stain'
      function smudge(x: number, y: number, r: number, a: string) {
        const g = c.createRadialGradient(x, y, 0, x, y, r)
        g.addColorStop(0, a)
        g.addColorStop(1, '#29291c00')
        c.fillStyle = g
        c.fillRect(x - r, y - r, r * 2, r * 2)
      }
      if (stain || impact) {
        smudge(256, 256, 233, impact ? '#190e08ff' : '#14110acd')
        for (let i = 0; i < 400; i++) {
          const a = rand() * 6.283,
            r = rand() * 208,
            x = 256 + r * Math.cos(a),
            y = 256 + r * Math.sin(a)
          smudge(x, y, rand() * 31 + 3, '#1d130a70')
          if (impact) circle(x, y, rand() * 5, i % 3 ? '#1f170ebc' : '#dacdacbc')
        }
      }
      if (!stain) {
        if (impact) circle(256, 256, 31, '#1c1913')
        function fracture(x: number, y: number, dir: number, len: number, width: number) {
          const pts = [[x, y]]
          for (let j = 0; j < len; j++) {
            const a = dir + rand() * 1.7 - 0.85
            x += Math.cos(a) * 6
            y += Math.sin(a) * 6
            if (x < 4 || x > 507 || y < 5 || y > 506) break
            pts.push([x, y])
            if (width > 1.7 && rand() < 0.12)
              fracture(x, y, dir + (rand() < 0.5 ? 1 : -1), len * 0.38, width * 0.51)
          }
          path('#231c1838', width * 3, pts)
          path('#181914d6', width, pts)
        }
        for (let i = 0; i < (impact ? 11 : 4); i++)
          fracture(256, 256, i * 2.44, 11 + rand() * 38, impact ? 4 : 2.6)
      }
    }
  })
}
const floor: XYZ = [0, 1, 0],
  back: XYZ = [0, 0, 1],
  left: XYZ = [1, 0, 0],
  right: XYZ = [-1, 0, 0]
export class Decals {
  root = new T.Group()
  inks = new Map<Art, T.MeshBasicNodeMaterial>()
  live: T.Mesh[] = []
  enabled = true
  constructor(
    readonly atlas: T.DataArrayTexture,
    campaign = false,
  ) {
    const add = (id: Art, at: XYZ, normal: XYZ, w: number, h: number, angle = 0) =>
      this.stamp(id, { at, normal, w, h, angle })
    if (campaign) {
      for (const [near, far, x, y] of [
        [6, 28, 6, 0],
        [28, 50, 6, 2.2],
        [50, 71, 7, 3.1],
        [71, 97, 10, 3.1],
      ]) {
        for (const s of [-1, 1]) {
          for (let j = 0; j < 5; j++) {
            const z = -near - ((far - near) * (j + 0.5)) / 5
            const h = y + (z < -23 && z > -28 ? 2.2 : z < -42 && z > -50 ? 0.9 : 0)
            add('leak', [x * s, h + 2.6, z], s === 1 ? right : left, 2.3 + 0.14 * j, 4.9)
            add('stain', [(x - 0.75) * s, h, z], floor, 2.88, 2.26, 0.21 * j)
            add('crack', [(x - 2.5) * s, h, z - 0.3], floor, 2.36, 1.88, s * 1.31 * j)
          }
          add(
            far === 71 ? 'electric' : far === 28 ? 'load' : far === 97 ? 'danger' : 'warning',
            [far === 71 && s === 1 ? 2.72 : s * 3.72, (far === 28 ? 2.2 : 3.1) + 1.56, -far + 0.19],
            back,
            0.83,
            0.91,
          )
          for (const dz of [1.8, 7.6]) add('tread', [s * 1.02, y, -near - dz], floor, 0.31, 5.7, 0.053)
        }
      }
      for (const [x, y, z] of [
        [0, 0, -9.45],
        [0, 2.2, -31.16],
        [-3.3, 3.1, -54.16],
        [4.42, 3.1, -62.64],
        [0, 3.1, -74.4],
      ])
        add('arrow', [x, y, z], floor, 1.55, 0.86, Math.PI / 2)
      for (const x of [-4.1, 4.1]) add('gauge', [x, 1.7, -42], back, 0.3, 2.56)
    }
    // Rain run-off from window sills, beam seats and pipe collars.
    for (const [j, z] of [-4.42, -1.21, 2.07, 5.35].entries()) {
      add('leak', [-5, 1.18, z], left, 2.18 + j * 0.21, 1.44)
      add('stain', [-4.52, 0, z], floor, 1.16, 2.23, 0.08)
    }
    for (const z of [-4.1, -1.23, 2.73, 4.83]) add('leak', [5, 3.37, z], right, 1.6, 3.34)
    for (const x of [-4.28, -2.45, 0.52, 3.89]) add('leak', [x, 4.38, -6], back, 1.21, 2.58)
    if (!campaign) add('leak', [-1.94, 3.09, -5.82], back, 2.25, 0.85)
    if (!campaign) add('leak', [0.04, 2.89, -5.82], back, 0.65, 1.23)
    add('crack', [-4.07, 2.68, -6], back, 1.66, 1.6, 0.41)
    add('crack', [1.35, 0, 2], floor, 1.73, 1.83, -0.29)
    add('crack', [-0.68, 0, -1.85], floor, 2.89, 2.22, 0.81)
    add('crack', [-5, 1.03, -0.4], left, 1.72, 1.51)
    add('stain', [3.16, 0, -4.57], floor, 2.34, 2.35, -0.32)
    add('stain', [-3.29, 0, -4.79], floor, 1.72, 1.8, 0.41)
    add('stain', [0.87, 0, 4.79], floor, 2.68, 1.05, 0.27)
    if (!campaign) add('clear', [-1.35, 1.16, -5.82], back, 1.22, 0.284)
    add('canal', [-5, 1.29, 2.24], left, 0.73, 1.04, -0.062)
    add('warning', [5, 1.32, 2.97], right, 0.77, 0.75)
    add('arrow', [-5, 1.33, 4.77], left, 1.51, 0.64, campaign ? 0 : Math.PI)
    add('arrow', [0.34, 0, 3.36], floor, 1.22, 0.74, (campaign ? 1 : -1) * Math.PI * 0.5)
    if (!campaign)
      for (const [x, y] of [
        [0.08, 1.66],
        [-0.1, 1.56],
        [0.167, 1.47],
        [-2.66, 0.72],
      ])
        add('impact', [x, y, -5.82], back, 0.28, 0.29, x)
    for (const x of [-0.64, 1.23]) add('tread', [x, 0, 6.21], floor, 0.27, 3.04, 0.04)
    // Canal-side spalling, warnings, and a water-level scale.
    for (const z of [8.08, 9.74, 11.74]) {
      add('leak', [4.575, 2.15, z], right, 2.23, 2.27)
      add('stain', [4.48, 0.4, z], right, 2.51, 0.81, 0.026)
    }
    add('crack', [4.575, 1.79, 10.99], right, 2.12, 1.98, -0.17)
    add('canal', [4.575, 1.99, 9.26], right, 0.94, 1.37, -0.044)
    add('warning', [4.575, 2.04, 10.47], right, 1.02, 1)
    add('gauge', [4.48, 0.4, 10.5], right, 0.14, 0.74)
    add('clear', [-3.97, 1.81, 8.92], left, 1.13, 0.29)
    add('leak', [-3.97, 1.83, 8.92], left, 1.53, 1.1)
    for (const s of [-1, 1]) {
      add('leak', [3.5 * s, 2.31, 7.36], back, 2.35, 3.22)
      add('stain', [s * 3.09, 0.0, 14.32], floor, 2.18, 1.92)
    }
    add('arrow', [3.58, 1.96, 7.36], back, 1.8, 0.82, Math.PI)
    for (const z of [10.2, 12.7, 14.8]) add('leak', [-4.48, 0.46, z], left, 1.79, 0.62)
    // Static ink shares a shader and draw per artwork within each room.
    // Keep live impacts separate, since they can be recycled individually.
    const batches = new Map<string, T.Mesh[]>()
    for (const o of this.root.children) {
      const mesh = o as T.Mesh
      mesh.geometry.computeBoundingBox()
      const z = mesh.geometry.boundingBox!.max.z
      const key =
        (mesh.material as T.Material).uuid + '-' + [7, -6, -28, -50, -71].filter((c) => c > z).length
      const group = batches.get(key) ?? []
      group.push(mesh)
      batches.set(key, group)
    }
    for (const batch of batches.values()) {
      if (batch.length < 2) continue
      const merged = mergeGeometries(batch.map((m) => m.geometry))
      for (const mesh of batch) mesh.geometry.dispose()
      batch[0].geometry = merged
      this.root.remove(...batch.slice(1))
    }
  }
  stamp(kind: Art, stamp: Stamp) {
    const { positions, coords, charts, indices } = project(stamp)
    if (!indices.length) return
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
    geo.setAttribute('chart', new T.Float32BufferAttribute(charts, 2))
    geo.setIndex(indices)
    let mat = this.inks.get(kind)
    if (!mat) {
      mat = new T.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
      const ink = texture(artwork(kind)),
        uv = attribute('chart', 'vec2')
      const read = (k: number) => texture(this.atlas, uv).depth(int(k)).rgb
      mat.colorNode = ink.rgb.mul(read(1).add(read(2)).add(read(3)).div(3)).mul(0.72)
      mat.opacityNode = ink.a
      this.inks.set(kind, mat)
    }
    const m = new T.Mesh(geo, mat)
    m.renderOrder =
      kind === 'leak' || kind === 'stain' || kind === 'crack' ? 1 : kind === 'impact' ? 3 : 2
    this.root.add(m)
    return m
  }
  impact(at: XYZ, normal: XYZ, size: number) {
    const m = this.stamp('impact', {
      at,
      normal,
      w: size,
      h: size,
      angle: Math.random() * Math.PI,
      depth: 0.16,
    })
    if (!m) return
    this.live.push(m)
    if (this.live.length > 48) this.removeFirst()
  }
  removeFirst() {
    const m = this.live.shift()!
    this.root.remove(m)
    m.geometry.dispose()
  }
  reset() {
    while (this.live.length) this.removeFirst()
  }
}
