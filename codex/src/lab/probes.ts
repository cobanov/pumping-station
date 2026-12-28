import { Vector3 as V } from 'three'
import { grid, lamps } from './layout.ts'

export const ambientCube = () => Array.from({ length: 6 }, () => new V())
export function sampleProbes(values: Float32Array, at: V, faces = ambientCube()) {
  for (const face of faces) face.setScalar(0)
  const [nx, ny] = grid.count
  const axis = (a: number, i: number) =>
    Math.min(grid.count[i] - 1.00001, Math.max(0, (a - grid.start[i]) / grid.step))
  const px = axis(at.x, 0),
    py = axis(at.y, 1),
    pz = axis(at.z, 2)
  const x = Math.floor(px),
    y = Math.floor(py),
    z = Math.floor(pz)
  const u = px - x,
    v = py - y,
    w = pz - z
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++)
      for (let k = 0; k < 2; k++) {
        let index = (x + i + nx * (y + j + ny * (z + k))) * 18
        const weight = (i ? u : 1 - u) * (j ? v : 1 - v) * (k ? w : 1 - w)
        for (const c of faces) {
          c.x += values[index++] * weight
          c.y += values[index++] * weight
          c.z += values[index++] * weight
        }
      }
  return faces
}
export const lightSlots = () =>
  Array.from({ length: 4 }, () => ({ dir: new V(), power: new V(), score: 0 }))
// Maintain a four-entry ordered list in place. Score candidates before computing
// normalized vectors, keeping a stable order when two fixtures have equal power.
export function strongest(at: V, slots = lightSlots()) {
  for (const slot of slots) slot.score = -1
  for (const l of lamps) {
    const x = l.at[0] - at.x,
      y = l.at[1] - at.y,
      z = l.at[2] - at.z
    const r2 = x * x + y * y + z * z
    const scale = (l.down ? Math.max(y, 0) / (Math.sqrt(r2) || 1) : 1) / (0.32 + r2)
    const score = (l.power[0] * 0.2126 + l.power[1] * 0.7152 + l.power[2] * 0.0722) * scale
    if (score <= slots[3].score) continue
    const current = slots[3]
    let j = 3
    while (j && score > slots[j - 1].score) {
      slots[j] = slots[j - 1]
      j--
    }
    slots[j] = current
    current.score = score
    current.dir.set(x, y, z).normalize()
    current.power.fromArray(l.power).multiplyScalar(scale)
  }
  return slots
}
