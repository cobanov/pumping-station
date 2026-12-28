import { finishes, type Finish } from './layout.ts'
export const side = 512
export const scale = (mat: Finish) => (mat === 'stripe' ? 0.6 : 3.25)
const fract = (n: number) => n - Math.floor(n)
const clamp = (v: number) => Math.max(0, Math.min(1, v))
function hash(x: number, y: number) {
  let n = Math.imul(x, 198491317) ^ Math.imul(y, 6542989)
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
function noise(x: number, y: number, period: number) {
  const a = Math.floor(x / period),
    b = Math.floor(y / period),
    mask = 512 / period - 1
  const u = fract(x / period),
    v = fract(y / period)
  const f = u * u * (3 - 2 * u),
    g = v * v * (3 - 2 * v)
  return (
    (hash(a & mask, b & mask) * (1 - f) + hash((a + 1) & mask, b & mask) * f) * (1 - g) +
    (hash(a & mask, (b + 1) & mask) * (1 - f) + hash((a + 1) & mask, (b + 1) & mask) * f) * g
  )
}
// Each finish uses the same noise octaves. Evaluate them once while
// constructing the textures and release the scratch arrays afterwards.
let octaves: Float64Array | undefined
function fields() {
  if (octaves) return octaves
  octaves = new Float64Array(side * side * 4)
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const p = 4 * (x + side * y)
      const fine = hash(x, y) - 0.5,
        scratch = noise(x, y, 2) - 0.5
      const mid = noise(x, y, 8) - 0.5,
        low = noise(x, y, 32) - 0.5,
        cloud = noise(x, y, 128) - 0.5
      octaves[p] = fine
      octaves[p + 1] = mid * 0.24 + low * 0.36 + cloud * 0.32 + scratch * 0.25 + fine * 0.2
      octaves[p + 2] = mid * 1.22 + low * 2.23 + scratch * 0.24 + fine * 0.08
      octaves[p + 3] = (scratch + mid) * 1.8
    }
  return octaves
}
export function releaseFields() {
  octaves = undefined
}
// Original, tileable height fields. The alpha channel is a specular mask, never opacity.
export function makeFinish(mat: Finish) {
  const base = new Uint8Array(side * side * 4),
    normal = new Uint8Array(base.length)
  const field = new Float32Array(side * side),
    shared = fields()
  const value = finishes[mat],
    rgb = [value >> 16, (value >> 8) & 255, value & 255]
  const sum = [0, 0, 0]
  const masonry = mat === 'paving' || mat === 'blocks' || mat === 'tide'
  const metal = ['shutter', 'zinc', 'rust', 'iron', 'stripe', 'ochre', 'vent'].includes(mat)
  const tint = mat === 'rust' ? 0.88 : metal ? 0.73 : mat === 'tide' ? 0.51 : 0.3
  const linear = Array.from({ length: 256 }, (_, i) =>
    i < 11 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
  )
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      const i = x + 512 * y,
        p = i * 4
      const fine = shared[p],
        age = shared[p + 1]
      let m = 1 + age * 0.52 + fine * 0.09,
        mask = tint * (0.84 + age),
        h = shared[p + 2]
      let r = rgb[0],
        g = rgb[1],
        b = rgb[2]
      if (masonry) {
        const floor = mat === 'paving',
          bh = floor ? 128 : 32,
          bw = 128
        const row = Math.floor(y / bh),
          xx = x + (floor ? 0 : (row % 2) * bw * 0.5)
        const dx = xx % bw,
          dy = y % bh
        const q = hash(Math.floor(xx / bw) % 4, row)
        const edge = Math.min(dx, bw - dx, dy, bh - dy) + shared[p + 3]
        const cut = clamp((edge - 0.28) / (floor ? 3 : 1.96))
        h += cut * (floor ? 3.25 : 2.15) + q
        const pit = clamp((-age - 0.17) * 9)
        h -= pit * 0.51
        m *= (0.6 + 0.4 * cut) * (0.86 + q * 0.25) * (1 - pit * 0.19)
        mask *= cut * (1 - pit)
        if (mat === 'tide' && age < -0.145) {
          r += 30
          g += 4
          b -= 6
        }
      } else if (metal) {
        h *= 0.31
        const grit = clamp((age - 0.122) * 11)
        h -= grit * 0.28
        mask *= 1 - 0.7 * grit
        m += 0.08 * grit
        if (mat !== 'rust') {
          r += grit * 18
          g += grit * 4
          b -= grit * 14
        }
        if (mat === 'shutter') {
          const dy = y % 32
          const flute = clamp(Math.min(dy, 32 - dy) / 5)
          h += flute * 3.6
          m *= 0.55 + 0.45 * flute
          mask *= flute
        }
        if (mat === 'stripe' && fract(((x - y) * 2) / side) < 0.45) {
          r = 34
          g = 38
          b = 36
        }
      }
      field[i] = h
      for (let j = 0; j < 3; j++) {
        const a = Math.round(255 * clamp(((j === 0 ? r : j === 1 ? g : b) * m) / 255))
        base[p + j] = a
        sum[j] += linear[a]
      }
      base[p + 3] = 255
      normal[p + 3] = Math.round(255 * clamp(mask))
    }
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      const i = x + y * 512
      const dx = (field[((x + 511) & 511) + 512 * y] - field[((x + 1) & 511) + 512 * y]) * 0.46
      const dy = (field[x + 512 * ((y + 511) & 511)] - field[x + 512 * ((y + 1) & 511)]) * 0.46
      const s = 127.5 / Math.hypot(dx, dy, 1)
      normal[4 * i] = Math.round(127.5 + dx * s)
      normal[4 * i + 1] = Math.round(127.5 + dy * s)
      normal[4 * i + 2] = Math.round(127.5 + s)
    }
  return { base, normal, average: sum.map((v) => v / field.length) }
}
