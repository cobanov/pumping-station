import { station } from '../station/brushes.ts'
import { Vector3 as V } from 'three'
export type XYZ = [number, number, number]
export const basis = [
  [0, 0, 1],
  [0.8165, 0, 0.5774],
  [-0.4082, 0.7071, 0.5774],
  [-0.4082, -0.7071, 0.5774],
] as XYZ[]
export const axes = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
] as XYZ[]
export const captures = [
  [-3.25, 1.8, -2.6],
  [3.35, 1.95, -2.25],
  [0, 1.8, 3.4],
  [0, 1.7, 12.7],
  [-1, 2.91, -15.5],
  [0, 4.55, -36.6],
  [0, 5.37, -60.8],
  [0, 5.64, -83.4],
] as XYZ[]
export const grid = { start: [-9.6, 0.2, -100.2] as XYZ, step: 0.8, count: [25, 11, 146] as XYZ }
export const sun = { dir: new V(-1, 0.84, 0.55).normalize(), color: [3.08, 2.88, 2.42] as XYZ }
export const sky: XYZ = [1.04, 1.37, 1.76]
export type Lamp = { at: XYZ; power: XYZ; span?: XYZ; down?: boolean }
export const lamps: Lamp[] = [
  { at: [-1.35, 3.91, -5.45], power: [5.6, 3.04, 1.22], span: [2.1, 0, 0.23], down: true },
  { at: [4.5, 2.7, -2.23], power: [4.6, 2.16, 0.64] },
  { at: [4.5, 2.72, 3.6], power: [3.6, 1.46, 0.43] },
  { at: [0.58, 4.62, 2.3], power: [4.3, 4.58, 4.26], span: [2.2, 0, 0.35], down: true },
  { at: [-4.4, 1.65, 5.7], power: [2.7, 1.6, 0.61] },
]
export const finishes = {
  mud: 0x563f33,
  gravel: 0x898278,
  paving: 0x87847b,
  blocks: 0xb4b3a8,
  tide: 0x45706d,
  stone: 0x96978c,
  zinc: 0x636e6c,
  iron: 0x343d3c,
  rust: 0xb4562b,
  ochre: 0xe6a32e,
  ivory: 0xe3ddbf,
  shutter: 0x667575,
  vent: 0x202a28,
  number: 0x2f5655,
  sign: 0x193331,
  stripe: 0xd39028,
  bulb: 0xffe4ac,
  cool: 0xe6ffff,
  glass: 0xcfe5ee,
}
export type Finish = keyof typeof finishes
export type Face = {
  c: V
  t: V
  b: V
  n: V
  w: number
  h: number
  mat: Finish
  spacing: number
  first: number
  cols: number
  rows: number
  x: number
  y: number
  uOffset?: number
  cube: number
}
export const unlit = (m: Finish) => m === 'glass' || m === 'bulb' || m === 'cool'
export const surfaces: Face[] = []
export const solids: { at: XYZ; size: XYZ }[] = []
const X: XYZ = [1, 0, 0],
  Y: XYZ = [0, 1, 0],
  Z: XYZ = [0, 0, 1],
  NX: XYZ = [-1, 0, 0],
  NZ: XYZ = [0, 0, -1]
const solid = (at: XYZ, size: XYZ) => solids.push({ at, size })
function quad(mat: Finish, c: XYZ, t: XYZ, b: XYZ, w: number, h: number, spacing = 0.2) {
  const center = new V(...c),
    tx = new V(...t),
    bit = new V(...b)
  const distances = captures.map((p) => center.distanceToSquared(new V(...p)))
  surfaces.push({
    mat,
    c: center,
    t: tx,
    b: bit,
    n: new V().crossVectors(tx, bit),
    w,
    h,
    spacing,
    first: 0,
    cols: 0,
    rows: 0,
    x: 0,
    y: 0,
    cube: distances.indexOf(Math.min(...distances)),
  })
}
function box(mat: Finish, at: XYZ, size: XYZ, collide = false, spacing = 0.2) {
  if (collide) solid(at, size)
  const [x, y, z] = at,
    [w, h, d] = size
  quad(mat, [x, y, z + d / 2], X, Y, w, h, spacing)
  quad(mat, [x, y, z - d / 2], NX, Y, w, h, spacing)
  quad(mat, [x + w / 2, y, z], NZ, Y, d, h, spacing)
  quad(mat, [x - w / 2, y, z], Z, Y, d, h, spacing)
  quad(mat, [x, y + h / 2, z], X, NZ, w, d, spacing)
  quad(mat, [x, y - h / 2, z], X, Z, w, d, spacing)
}
// Closed at changes of diameter by overlapping sleeves. The pipe runs terminate in masonry.
function pipe(mat: Finish, c: XYZ, r: number, len: number, axis: 'y' | 'z', sides = 16) {
  const a = Math.PI / sides
  for (let i = 0; i < sides; i++) {
    const d = 2 * a * i,
      s = Math.sin(d),
      co = Math.cos(d),
      k = r * Math.cos(a)
    const center: XYZ =
      axis === 'y' ? [c[0] + s * k, c[1], c[2] + co * k] : [c[0] + s * k, c[1] + co * k, c[2]]
    const t: XYZ = axis === 'y' ? [co, 0, -s] : [-co, s, 0]
    quad(mat, center, t, axis === 'y' ? Y : Z, 2 * r * Math.sin(a), len, 0.2)
    const sideFace = surfaces[surfaces.length - 1]
    sideFace.uOffset = (axis === 'y' ? i : -i) * sideFace.w - sideFace.c.dot(sideFace.t) + c[0]
  }
}
solid([0, -0.2, 0.5], [10, 0.4, 13])
solid([0, 6, 0.5], [10, 0.4, 13])
solid([-4.0625, 1.76, -6.2], [1.875, 3.52, 0.4])
solid([2.7125, 1.76, -6.2], [4.575, 3.52, 0.4])
solid([0, 4.66, -6.2], [10, 2.28, 0.4])
// A short playable canal apron outside the existing bay, ending at the handrail.
box('stone', [0, 4.89, 7.18], [10, 1.82, 0.36], true, 0.1)
for (const s of [-1, 1]) {
  box('stone', [3.65 * s, 1.99, 7.18], [2.7, 3.98, 0.36], true, 0.1)
  box('tide', [3.65 * s, 0.56, 7.19], [2.7, 1.12, 0.4])
  box('iron', [2.31 * s, 2, 7.11], [0.18, 4, 0.6], true)
  quad('stripe', [2.31 * s, 1.16, 6.797], NX, Y, 0.178, 2.32)
  quad('stripe', [2.31 * s, 1.16, 7.422], X, Y, 0.178, 2.32)
  box('iron', [s * 4.73, 0.39, 11.7], [0.5, 0.78, 8.66], true)
  box('stone', [s * 4.73, 0.78, 11.7], [0.54, 0.132, 8.66], true)
  box('stone', [s * 4.73, 0, 11.54], [0.56, 0.08, 7.4])
}
box('zinc', [0, 4.02, 7.15], [4.87, 0.25, 0.64], true)
solid([0, -0.23, 11.5], [10, 0.46, 9])
quad('stone', [0, 0, 7.4], X, NZ, 10, 0.8, 0.1)
quad('mud', [0, 0, 11.5], X, NZ, 9, 7.4, 0.1)
quad('stone', [0, 0, 15.6], X, NZ, 10, 0.8, 0.1)
box('iron', [0, 0.011, 7.7], [9, 0.022, 0.14])
box('stone', [0, -1.07, 16], [10, 2.14, 0.1])
for (const s of [-1, 1]) box('stone', [s * 4.92, -1.07, 11.5], [0.15, 2.14, 9])
// Short retaining walls to catch low, directional light.
box('stone', [4.8, 1.98, 9.83], [0.45, 2.65, 5.06], true, 0.1)
box('iron', [4.8, 3.34, 9.83], [0.58, 0.15, 5.21], true)
box('stone', [-4.8, 1.71, 8.86], [0.45, 1.96, 3.02], true, 0.1)
box('iron', [-4.8, 2.69, 8.86], [0.58, 0.15, 3.17], true)
for (const z of [8.16, 11.67]) {
  pipe('rust', [4.295, 1.73, z], 0.146, 3.46, 'y')
  solid([4.3, 1.73, z], [0.3, 3.46, 0.3])
  for (const y of [0.7, 2.35, 3.25]) pipe('zinc', [4.295, y, z], 0.18, 0.1, 'y')
  box('iron', [4.295, 3.45, z], [0.285, 0.055, 0.285])
}
box('iron', [-4.36, 1.32, 8.92], [0.62, 2.52, 1.62], true, 0.1)
box('zinc', [-4.02, 1.4, 8.92], [0.1, 1.88, 1.47], true, 0.1)
for (let i = 0; i < 9; i++) box('iron', [-3.95, 0.62 + i * 0.063, 8.92], [0.07, 0.027, 1.15])
// Dock edge, kick plate and posts.
solid([0, 0.58, 15.84], [9.5, 1.16, 0.14])
for (let i = 0; i < 7; i++) {
  const x = (i - 3) * 1.52
  box('iron', [x, 0.086, 15.79], [0.265, 0.172, 0.314])
  box('ochre', [x, 0.593, 15.79], [0.087, 1.186, 0.087])
  box('iron', [x, 1.19, 15.79], [0.109, 0.068, 0.104])
}
for (const y of [0.56, 1.13]) box('ochre', [0, y, 15.79], [9.2, 0.068, 0.079])
box('iron', [0, 0.069, 15.845], [9.56, 0.138, 0.046])
for (const x of [-3.1, 3.1]) {
  box('stone', [x, 0.126, 14.25], [0.74, 0.252, 0.76], true, 0.1)
  pipe('iron', [x, 0.49, 14.25], 0.163, 0.58, 'y')
  box('zinc', [x, 0.75, 14.25], [0.49, 0.098, 0.38], true)
  solid([x, 0.5, 14.25], [0.34, 0.48, 0.34])
}
// Across-door cables and mast base.
box('zinc', [-4.1, 0.4, 13.41], [0.66, 0.8, 0.66], true)
pipe('iron', [-4.1, 2.98, 13.41], 0.09, 5.96, 'y', 12)
solid([-4.1, 2.95, 13.41], [0.19, 5.9, 0.19])
box('iron', [-3.54, 5.87, 13.41], [1.2, 0.076, 0.071])
box('zinc', [-3.09, 5.753, 13.41], [0.73, 0.214, 0.46])
box('bulb', [-3.09, 5.625, 13.41], [0.633, 0.071, 0.39])

// Split at architectural joints for per-surface cubemap selection.
for (let i = 0; i < 2; i++)
  for (let j = 0; j < 2; j++) {
    quad('paving', [-2.5 + 5 * i, 0, -2.75 + 6.5 * j], X, NZ, 5, 6.5, 0.1)
  }
quad('stone', [0, 5.8, 0.5], X, Z, 10, 13)
for (const s of [-1, 1]) {
  const z = s < 0 ? -6 : 7,
    t = s < 0 ? X : NX
  if (s === -1) {
    for (const [x, w] of [
      [-4.0625, 1.875],
      [2.7125, 4.575],
    ]) {
      quad('tide', [x, 1, z], t, Y, w, 2, 0.1)
      quad('blocks', [x, 2.76, z], t, Y, w, 1.52, 0.1)
      box('ivory', [x, 2, z + 0.014], [w, 0.075, 0.03])
      box('iron', [x, 0.12, z + 0.04], [w, 0.24, 0.08])
    }
    quad('blocks', [0, 4.66, z], t, Y, 10, 2.28, 0.1)
    for (const [x, w] of [
      [-4.5625, 2.875],
      [3.2125, 5.575],
    ])
      box('blocks', [x, 1.76, -6.26], [w, 3.52, 0.28], true)
    box('blocks', [0, 6.01, -6.26], [12, 4.98, 0.28], true)
  }
  solid([5.2 * s, 2.9, 0.5], [0.4, 5.8, 13])
  quad('tide', [5 * s, 1, 0.5], s < 0 ? NZ : Z, Y, 13, 2, 0.1)
  box('iron', [4.96 * s, 0.105, 0.5], [0.08, 0.21, 13])
  box('ivory', [4.986 * s, 1.96, 0.5], [0.03, 0.08, 13])
}
quad('blocks', [5, 3.9, 0.5], Z, Y, 13, 3.8, 0.1)
quad('blocks', [-5, 5.45, 0.5], NZ, Y, 13, 0.7)
// The original window opening now looks into the 3D skyline.
box('stone', [-4.92, 2.07, 0.5], [0.34, 0.14, 13], true)
for (let i = 0; i <= 16; i++) {
  const z = -6 + (13 * i) / 16
  box('iron', [-4.974, 3.6, z], [0.132, 3.04, i % 4 ? 0.052 : 0.134])
}
for (const y of [2.21, 3.12, 4.13, 5.06]) box('iron', [-4.96, y, 0.5], [0.14, 0.064, 13])
for (const z of [-5.86, -2.75, 0.5, 3.75, 6.86]) {
  for (const s of [-1, 1]) {
    box('stone', [s * 4.87, 2.89, z], [0.32, 5.78, 0.32], true, 0.1)
    box('tide', [s * 4.85, 1, z], [0.37, 2, 0.372])
    box('ivory', [s * 4.85, 2, z], [0.39, 0.082, 0.39])
    box('iron', [s * 4.75, 4.98, z], [0.5, 0.4, 0.42])
  }
  box('iron', [0, 5.38, z], [10, 0.43, 0.16], true)
  for (const y of [5.15, 5.62]) box('zinc', [0, y, z], [10, 0.066, 0.33])
}
for (const x of [-3.8, -3.29, 3.68]) {
  const r = x === -3.29 ? 0.105 : 0.185
  pipe(x < 0 ? 'rust' : 'zinc', [x, 4.81, 0.5], r, 13, 'z')
  solid([x, 4.81, 0.5], [2 * r, 2 * r, 13])
  for (const z of [-4.8, -1.65, 1.45, 4.76]) {
    pipe('iron', [x, 4.81, z], r + 0.042, 0.114, 'z', 12)
    box('iron', [x, 5.21, z], [0.052, 0.78, 0.056])
  }
}
// Recessed rolling door and the number panel share the far wall.
box('shutter', [-1.35, 1.76, -5.91], [3.55, 3.52, 0.18], false, 0.1)
for (const x of [-3.24, 0.54]) {
  box('iron', [x, 1.86, -5.83], [0.24, 3.72, 0.34], true, 0.1)
  quad('stripe', [x, 1.1, -5.654], X, Y, 0.225, 2.16)
  box('zinc', [x, 0.15, -5.8], [0.32, 0.3, 0.45], true)
}
box('zinc', [-1.35, 3.67, -5.79], [4.07, 0.31, 0.4], true)
box('iron', [-1.35, 0.065, -5.77], [3.55, 0.13, 0.14], true)
quad('number', [1.59, 2.88, -5.985], X, Y, 1.72, 1.72, 0.1)
quad('sign', [-1.35, 2.33, -5.801], X, Y, 2.46, 0.47, 0.1)
for (const x of [-3.74, 1.04]) {
  pipe('ochre', [x, 0.5, -5.03], 0.096, 1, 'y', 12)
  box('iron', [x, 1, -5.03], [0.176, 0.1, 0.176])
  box('iron', [x, 0.074, -5.03], [0.315, 0.148, 0.315])
  solid([x, 0.5, -5.03], [0.21, 1, 0.21])
}
// Right-hand pump risers, flanges and a slotted intake.
for (const [x, z, r] of [
  [4.22, -5.02, 0.34],
  [3.48, -5.03, 0.2],
  [4.42, -4.24, 0.19],
  [4.26, 1.95, 0.27],
  [4.36, 1.27, 0.15],
]) {
  pipe('rust', [x, 2.9, z], r, 5.8, 'y', 24)
  solid([x, 2.9, z], [r * 2, 5.8, r * 2])
  for (const y of [0.36, 1.14, 3.34, 4.86]) {
    pipe('iron', [x, y, z], r + 0.054, 0.135, 'y')
    pipe('zinc', [x, y - 0.04, z], r + 0.063, 0.023, 'y')
  }
  box('stone', [x, 0.14, z], [2 * r + 0.22, 0.28, 2 * r + 0.22], true, 0.1)
}
for (const x of [2.78, 2.975, 3.17]) pipe('iron', [x, 2.9, -5.845], 0.059, 5.8, 'y', 8)
box('zinc', [4.82, 1.17, -1.16], [0.38, 1.92, 2.26], true, 0.1)
quad('vent', [4.627, 1.17, -1.16], Z, Y, 2.08, 1.75, 0.1)
for (let i = 0; i < 12; i++) box('zinc', [4.588, 0.39 + i * 0.142, -1.16], [0.11, 0.043, 2.04])
for (const z of [-2.15, -0.17]) box('iron', [4.555, 1.17, z], [0.15, 1.77, 0.071])
// Ceiling and wall fixtures. Emissive lenses remain out of the shadow BVH.
for (const [i, l] of lamps.entries()) {
  const [x, y, z] = l.at
  if (l.span) {
    box('iron', [x, y + 0.21, z], [l.span[0] + 0.2, 0.164, 0.39], true)
    box(i ? 'cool' : 'bulb', [x, y + 0.109, z], [l.span[0], 0.068, 0.25])
    for (const s of [-1, 1]) box('iron', [x + s * 0.82, y + 0.64, z], [0.032, 0.87, 0.032])
  } else {
    const s = Math.sign(x)
    box('iron', [4.865 * s, y, z], [0.27, 0.82, 0.39], true)
    box('bulb', [4.7 * s, y, z], [0.108, 0.626, 0.23])
    for (const dy of [-0.28, 0, 0.28]) box('iron', [4.69 * s, y + dy, z], [0.164, 0.027, 0.288])
  }
}
for (const x of [-2.75, 2.75]) {
  quad('ochre', [x, 0.005, 0.5], X, NZ, 0.077, 12.5, 0.1)
  quad('ivory', [x + 0.11, 0.005, 0.5], X, NZ, 0.028, 12.5, 0.1)
}
quad('vent', [0.03, 0.006, -4.48], X, NZ, 9.24, 0.29, 0.1)
for (let j = 0; j < 68; j++) quad('zinc', [-4.52 + j * 0.135, 0.009, -4.48], X, NZ, 0.049, 0.292, 0.1)

export const stationStart = surfaces.length
station({ box, quad, pipe, solid, lamps })
export const padding = 2,
  width = 1024
let offset = 0,
  x = 0,
  y = 0,
  row = 0
for (const s of surfaces) {
  s.cols = Math.max(1, Math.ceil(s.w / s.spacing))
  s.rows = Math.max(1, Math.ceil(s.h / s.spacing))
  s.first = offset
  offset += s.cols * s.rows
}
for (const s of surfaces.slice().sort((a, b) => b.rows - a.rows)) {
  if (x + s.cols + 2 * padding > width) {
    x = 0
    y += row
    row = 0
  }
  s.x = x + padding
  s.y = y + padding
  x += s.cols + 2 * padding
  row = Math.max(row, s.rows + 2 * padding)
}
export const height = y + row,
  luxels = offset
export const point = (s: Face, u: number, v: number) =>
  s.c
    .clone()
    .addScaledVector(s.t, (u - 0.5) * s.w)
    .addScaledVector(s.b, (v - 0.5) * s.h)
export const worldBasis = (s: Face) =>
  basis.map(([x, y, z]) => s.t.clone().multiplyScalar(x).addScaledVector(s.b, y).addScaledVector(s.n, z))
export const probePoint = (i: number) => {
  const [nx, ny] = grid.count
  return new V(i % nx, Math.floor(i / nx) % ny, Math.floor(i / (nx * ny)))
    .multiplyScalar(grid.step)
    .add(new V(...grid.start))
}
export const probeCount = grid.count.reduce((a, b) => a * b)

// Keep bilinear footprints continuous where one planar receiver spans reflection zones.
// The four floor charts share a texel lattice. Their outside borders stay clamped.
export function stitchFloor(atlas: Uint16Array) {
  const floor = surfaces.filter((s) => s.mat === 'paving')
  for (const s of floor) {
    for (let j = -padding; j < s.rows + padding; j++)
      for (let i = -padding; i < s.cols + padding; i++) {
        if (i >= 0 && i < s.cols && j >= 0 && j < s.rows) continue
        const p = point(s, (i + 0.5) / s.cols, (j + 0.5) / s.rows)
        const other = floor.find(
          (f) => Math.abs(f.c.x - p.x) < f.w / 2 && Math.abs(f.c.z - p.z) < f.h / 2,
        )
        if (!other) continue
        const offset = p.sub(other.c)
        const col = Math.floor((offset.dot(other.t) / other.w + 0.5) * other.cols)
        const row = Math.floor((offset.dot(other.b) / other.h + 0.5) * other.rows)
        for (let layer = 0; layer < 4; layer++) {
          const from = 4 * ((layer * height + other.y + row) * width + other.x + col)
          const to = 4 * ((layer * height + s.y + j) * width + s.x + i)
          atlas.copyWithin(to, from, from + 4)
        }
      }
  }
}
