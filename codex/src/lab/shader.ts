import { groundLattice, gravelWeight } from './ground'
import * as T from 'three/webgpu'
import type Node from 'three/src/nodes/core/Node.js'
import {
  attribute,
  cameraPosition,
  cubeTexture,
  dot,
  float,
  int,
  mix,
  normalWorld,
  positionWorld,
  reflect,
  texture,
  uniform,
  uv,
  vec3,
} from 'three/tsl'
import { basis, finishes, unlit, width, height, point, type Face, type Finish } from './layout.ts'
import { makeFinish, side, scale } from './textures.ts'
import { paint, label } from '../view/kit'
export const mode = uniform(0)
// Keep direct sun within the display range of the untextured diagnostic.
export const diagnosticExposure = 0.38
export const names = [
  '',
  'Normal',
  'Lightmap only',
  'Normal map off',
  'Basis 0',
  'Basis 1',
  'Basis 2',
  'Probes',
  'Cubemaps',
  'Ground alpha',
]
const flat = vec3(0, 0, 1)
type RGB = Node<'vec3'>
export function rnm(n: RGB, a: RGB, b: RGB, c: RGB) {
  const w = vec3(
    ...(basis.slice(1).map((v) => dot(n, vec3(...v)).saturate()) as [
      Node<'float'>,
      Node<'float'>,
      Node<'float'>,
    ]),
  )
  const sq = w.mul(w)
  return a.mul(sq.x).add(b.mul(sq.y)).add(c.mul(sq.z)).div(sq.x.add(sq.y).add(sq.z).max(0.00001))
}
export function geometry(faces: Face[]) {
  const g = new T.BufferGeometry()
  const positions: number[] = [],
    t: number[] = [],
    b: number[] = [],
    n: number[] = [],
    uvs: number[] = [],
    charts: number[] = [],
    indices: number[] = []
  const colors: number[] = []
  for (const s of faces) {
    const i = positions.length / 3
    const tile =
      s.mat === 'mud'
        ? groundLattice(s.w, s.h)
        : {
            coords: [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ],
            indices: [0, 1, 2, 0, 2, 3],
          }
    for (const [u, v] of tile.coords) {
      const p = point(s, u, v)
      positions.push(...p.toArray())
      t.push(...s.t.toArray())
      b.push(...s.b.toArray())
      n.push(...s.n.toArray())
      if (['sign', 'number', 'glass'].includes(s.mat)) uvs.push(u, v)
      else uvs.push((p.dot(s.t) + (s.uOffset ?? 0)) / scale(s.mat), p.dot(s.b) / scale(s.mat))
      charts.push((s.x + s.cols * u) / width, (s.y + s.rows * v) / height)
      if (s.mat === 'mud') colors.push(1, 1, 1, gravelWeight(p.x, p.z))
    }
    for (const j of tile.indices) indices.push(i + j)
  }
  if (colors.length) g.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  for (const [name, data, size] of [
    ['position', positions, 3],
    ['normal', n, 3],
    ['axisU', t, 3],
    ['axisV', b, 3],
    ['uv', uvs, 2],
    ['chart', charts, 2],
  ] as const)
    g.setAttribute(name, new T.Float32BufferAttribute(data, size))
  g.setIndex(indices)
  return g
}
const maps = new Map<Finish, { albedo: T.Texture; normals: T.Texture }>()
const files = import.meta.glob<string>('./packed/*.png', {
  query: '?url&no-inline',
  import: 'default',
  eager: true,
})
async function packed(name: string, srgb: boolean) {
  const f = files['./packed/' + name + '.png']
  const response = await fetch(f)
  if (!response.ok) throw new Error('Missing material ' + name)
  const img = await createImageBitmap(await response.blob(), {
    premultiplyAlpha: 'none',
    imageOrientation: 'flipY',
    colorSpaceConversion: 'none',
  })
  const tex = new T.Texture(img)
  tex.flipY = false
  if (srgb) tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 16
  tex.needsUpdate = true
  return tex
}
let detail: T.DataTexture
export async function loadMaterials(campaign = false) {
  textures('number', campaign ? '01' : '02')
  await Promise.all(
    (['mud', 'gravel', 'stone', 'rust'] as const).map(async (m) => {
      const [albedo, normals] = await Promise.all([
        packed(m + '-base', true),
        packed(m + '-normal', false),
      ])
      maps.set(m, { albedo, normals })
    }),
  )
  const tile = new Uint8Array(256 * 256)
  let seed = 42
  for (let i = 0; i < tile.length; i++) {
    seed = (seed * 16807) % 2147483647
    tile[i] = Math.round(127.5 + (seed / 2147483647 - 0.5) * 38)
  }
  detail = new T.DataTexture(tile, 256, 256, T.RedFormat)
  detail.wrapS = detail.wrapT = T.RepeatWrapping
  detail.generateMipmaps = true
  detail.minFilter = T.LinearMipmapLinearFilter
  detail.magFilter = T.LinearFilter
  detail.anisotropy = 16
  detail.needsUpdate = true
}
function textures(m: Finish, bay = '02') {
  const found = maps.get(m)
  if (found) return found
  const src = makeFinish(m)
  const normals = new T.DataTexture(src.normal, side, side)
  let albedo: T.Texture = new T.DataTexture(src.base, side, side)
  if (m === 'number')
    albedo = paint(512, 512, (c) => {
      c.fillStyle = '#305756'
      c.fillRect(0, 0, 512, 512)
      c.fillStyle = '#f6f0d9'
      c.font = '900 380px Arial'
      c.textAlign = 'center'
      c.fillText(bay, 256, 371, 448)
      c.fillRect(48, 41, 416, 8)
      c.fillRect(48, 449, 416, 8)
      c.fillStyle = '#305756'
      c.fillRect(142, 80, 8, 300)
      c.fillRect(375, 80, 8, 300)
    })
  if (m === 'sign') albedo = label('PUMP SERVICE', '#f7ecd3', '#243634', 5)
  albedo.colorSpace = T.SRGBColorSpace
  for (const tex of [albedo, normals]) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.generateMipmaps = true
    tex.minFilter = T.LinearMipmapLinearFilter
    tex.magFilter = T.LinearFilter
    tex.anisotropy = 16
    tex.needsUpdate = true
  }
  const set = { albedo, normals }
  maps.set(m, set)
  return set
}
export function worldMaterial(
  mat: Finish,
  atlas: T.DataArrayTexture,
  cube?: T.CubeTexture,
  shade?: Node<'float'>,
) {
  const material = new T.MeshBasicNodeMaterial()
  if (unlit(mat)) {
    material.colorNode =
      mat === 'glass'
        ? mix(vec3(0.54, 0.68, 0.8), vec3(1.1, 1.23, 1.25), uv().y)
        : vec3(...new T.Color(finishes[mat]).toArray()).mul(1.46)
    return material
  }
  const maps = textures(mat)
  let albedo: RGB = texture(maps.albedo).rgb
  let data: Node<'vec4'> = texture(maps.normals)
  const weight = mat === 'mud' ? attribute('color', 'vec4').a : float(0)
  if (mat === 'mud') {
    const gravel = textures('gravel')
    albedo = mix(albedo, texture(gravel.albedo).rgb, weight)
    data = mix(data, texture(gravel.normals), weight)
  }
  if (!['number', 'sign'].includes(mat)) {
    albedo = albedo.mul(texture(detail, uv().mul(8)).r.mul(2))
  }
  const normal = mode.equal(3).select(flat, data.xyz.mul(2).sub(1).normalize())
  const coord = attribute('chart', 'vec2')
  const layer = (i: number) => texture(atlas, coord).depth(int(i)).rgb
  const [f, a, b, c] = [0, 1, 2, 3].map(layer)
  const diffuse = rnm(normal, a, b, c)
  let color = albedo.mul(diffuse)
  if (cube) {
    const N = attribute('axisU', 'vec3')
      .mul(normal.x)
      .add(attribute('axisV', 'vec3').mul(normal.y))
      .add(normalWorld.mul(normal.z))
      .normalize()
    const V = cameraPosition.sub(positionWorld).normalize()
    const reflection = cubeTexture(cube, reflect(V.negate(), N)).level(float(2.4)).rgb
    const metal = ['rust', 'zinc', 'iron', 'shutter', 'vent'].includes(mat)
    const fresnel = mix(float(metal ? 0.2 : 0.045), float(1), float(1).sub(dot(N, V).saturate()).pow(5))
    const tint = metal ? vec3(0.77, 0.78, 0.74) : vec3(0.42, 0.47, 0.49)
    color = color.add(reflection.mul(data.a).mul(tint).mul(fresnel))
  }
  const result = mode
    .equal(2)
    .select(
      f.mul(diagnosticExposure),
      mode.equal(4).select(a, mode.equal(5).select(b, mode.equal(6).select(c, color))),
    )
  const finalColor = shade ? result.mul(shade) : result
  material.colorNode = mat === 'mud' ? mode.equal(9).select(vec3(weight), finalColor) : finalColor
  return material
}
