import { Vector3 as V } from 'three'
import { surfaces, width, height, unlit, type XYZ } from './layout.ts'
export type Stamp = { at: XYZ; normal: XYZ; w: number; h: number; angle?: number; depth?: number }
type Vertex = { p: V; u: number; v: number }
// Sutherland-Hodgman clipping in projector space. World points and chart UVs are
// retained, so a single decal can continue across adjacent baked brush faces.
function clip(vertices: Vertex[], axis: 'u' | 'v', boundary: number) {
  const result: Vertex[] = []
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i],
      b = vertices[(i + 1) % vertices.length]
    const da = boundary === 0 ? a[axis] : 1 - a[axis],
      db = boundary === 0 ? b[axis] : 1 - b[axis]
    if (da >= 0) result.push(a)
    if (da < 0 !== db < 0) {
      const r = da / (da - db)
      result.push({ p: a.p.clone().lerp(b.p, r), u: a.u + (b.u - a.u) * r, v: a.v + (b.v - a.v) * r })
    }
  }
  return result
}
export function project({ at, normal, w, h, angle = 0, depth = 0.04 }: Stamp) {
  const center = new V(...at),
    n = new V(...normal).normalize()
  const ref = Math.abs(n.y) > 0.84 ? new V(0, 0, -1) : new V(0, 1, 0)
  const t = ref.cross(n).normalize().applyAxisAngle(n, angle),
    b = new V().crossVectors(n, t)
  const positions: number[] = [],
    coords: number[] = [],
    charts: number[] = [],
    indices: number[] = []
  const d = new V()
  for (const s of surfaces) {
    if (unlit(s.mat) || s.n.dot(n) < 0.96) continue
    d.subVectors(center, s.c)
    if (
      Math.abs(s.n.dot(d)) > depth ||
      Math.abs(d.dot(s.t)) > (s.w + w + h) * 0.5 ||
      Math.abs(d.dot(s.b)) > (s.h + w + h) * 0.5
    )
      continue
    let vertices: Vertex[] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([i, j]) => {
      const p = s.c
        .clone()
        .addScaledVector(s.t, i * s.w * 0.5)
        .addScaledVector(s.b, j * s.h * 0.5)
      const delta = p.clone().sub(center)
      return { p, u: 0.5 + delta.dot(t) / w, v: 0.5 + delta.dot(b) / h }
    })
    for (const dim of ['u', 'v'] as const)
      for (const limit of [0, 1]) vertices = clip(vertices, dim, limit)
    if (vertices.length < 3) continue
    const start = positions.length / 3
    for (const { p, u, v } of vertices) {
      const q = p.clone().sub(s.c)
      charts.push(
        (s.x + (0.5 + q.dot(s.t) / s.w) * s.cols) / width,
        (s.y + (0.5 + q.dot(s.b) / s.h) * s.rows) / height,
      )
      positions.push(...p.addScaledVector(s.n, 0.0025).toArray())
      coords.push(u, v)
    }
    for (let i = 2; i < vertices.length; i++) indices.push(start, start + i - 1, start + i)
  }
  return { positions, coords, charts, indices }
}
