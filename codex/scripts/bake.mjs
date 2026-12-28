import { gzipSync } from 'node:zlib'
import { gravelWeight } from '../src/lab/ground.ts'
import { Worker, workerData, isMainThread, parentPort } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { readFile, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { DataUtils, Ray, Vector3 as V, BufferGeometry, Float32BufferAttribute, DoubleSide } from 'three'
import { MeshBVH, SAH } from 'three-mesh-bvh'
import {
  surfaces,
  width,
  height,
  luxels,
  point,
  padding,
  stitchFloor,
  sun,
  sky,
  lamps,
  worldBasis,
  axes,
  probeCount,
  probePoint,
  unlit,
  finishes,
} from '../src/lab/layout.ts'
import { makeFinish } from '../src/lab/textures.ts'
const rays = 256,
  bounces = 4
const shared = (n, Type = Float32Array) => new Type(new SharedArrayBuffer(n * Type.BYTES_PER_ELEMENT))
const unit = (a) => ((a * 1664525 + 1013904223) >>> 0) / 4294967296
const faces = surfaces.filter((s) => !unlit(s.mat))
const file = new URL('../src/lab/bay.bin', import.meta.url)
const at = (s, i, j) => s.first + i + s.cols * j
const clamp = (n, m) => Math.max(0, Math.min(m - 1, n))
if (isMainThread) {
  const n = availableParallelism()
  console.log(n, 'workers', luxels, 'luxels', width, height, probeCount, 'probes')
  const average = {}
  for (const key of Object.keys(finishes)) if (!unlit(key)) average[key] = makeFinish(key).average
  const manifest = JSON.parse(
    await readFile(new URL('../src/lab/packed/manifest.json', import.meta.url), 'utf8'),
  )
  for (const [name, asset] of Object.entries(manifest)) average[name] = asset.average
  const data = {
    average,
    total: shared(luxels * 12),
    outgoing: shared(luxels * 3),
    diffuse: shared(luxels * 12),
    hit: shared(luxels * rays, Int32Array),
    weights: shared(luxels * rays * 4),
    probes: shared(probeCount * 18),
    cursor: shared(1, Int32Array),
  }
  const pool = Array.from(
    { length: n },
    () => new Worker(new URL(import.meta.url), { workerData: data }),
  )
  async function stage(id) {
    console.time(id)
    Atomics.store(data.cursor, 0, 0)
    await Promise.all(
      pool.map((w) => {
        const done = once(w, 'message')
        w.postMessage(id)
        return done
      }),
    )
    console.timeEnd(id)
  }
  await stage('visibility')
  await stage('emission')
  for (let b = 1; b <= bounces; b++) {
    await stage('bounce ' + b)
    await stage('accumulate')
  }
  await stage('final')
  await stage('probes')
  await Promise.all(pool.map((w) => w.terminate()))
  const atlas = new Uint16Array(width * height * 16 + probeCount * 18)
  const half = (v) => {
    if (!Number.isFinite(v) || v < 0) throw Error('Invalid light value ' + v)
    return DataUtils.toHalfFloat(v)
  }
  for (const s of surfaces)
    for (let j = -padding; j < s.rows + padding; j++)
      for (let i = -padding; i < s.cols + padding; i++) {
        const src = at(s, clamp(i, s.cols), clamp(j, s.rows)) * 12
        for (let k = 0; k < 4; k++) {
          const p = 4 * ((k * height + s.y + j) * width + s.x + i)
          for (let c = 0; c < 3; c++) atlas[p + c] = half(data.total[src + 3 * k + c])
          atlas[p + 3] = half(1)
        }
      }
  stitchFloor(atlas)
  atlas.set(data.probes.map(half), width * height * 16)
  await writeFile(file, gzipSync(Buffer.from(atlas.buffer), { level: 4 }))
  console.log('Complete', atlas.byteLength, 'bytes')
} else {
  const { average, total, diffuse, outgoing, weights, hit, probes, cursor } = workerData
  const pos = [],
    idx = []
  for (const s of faces) {
    const first = pos.length / 3
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ])
      pos.push(...point(s, u, v).toArray())
    idx.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  const bvh = new MeshBVH(g, { strategy: SAH, maxLeafSize: 6 })
  const ray = new Ray(),
    delta = new V(),
    d = new V()
  function trace(p, dir, limit = 80) {
    ray.origin.copy(p)
    ray.direction.copy(dir)
    return bvh.raycastFirst(ray, DoubleSide, 0.003, limit)
  }
  function gather(h) {
    const s = faces[Math.floor(g.index.getX(h.faceIndex * 3) / 4)]
    if (s.n.dot(ray.direction) > 0) return -1
    delta.subVectors(h.point, s.c)
    const u = Math.floor((delta.dot(s.t) / s.w + 0.5) * s.cols),
      v = Math.floor((delta.dot(s.b) / s.h + 0.5) * s.rows)
    return at(s, clamp(u, s.cols), clamp(v, s.rows))
  }
  function inject(buf, off, basis, dir, color, factor) {
    for (let k = 0; k < basis.length; k++) {
      const l = Math.max(0, basis[k].dot(dir)) * factor
      for (let c = 0; c < 3; c++) buf[off + 3 * k + c] += color[c] * l
    }
  }
  const golden = Math.PI * (3 - Math.sqrt(5))
  function visibility(s, basis, id, p) {
    p.addScaledVector(s.n, 0.012)
    const base = id * 12,
      phase = unit(Math.imul(id, 2246822519)) * 6.283185
    if (sun.dir.dot(s.n) > 0) {
      for (let j = 0; j < 8; j++) {
        const angle = j * golden + phase,
          radius = 0.013 * Math.sqrt((j + 0.5) / 8)
        d.copy(sun.dir)
        d.y += Math.cos(angle) * radius
        d.z += Math.sin(angle) * radius
        d.normalize()
        if (!trace(p, d)) inject(total, base, basis, d, sun.color, 1 / 8)
      }
    }
    for (const l of lamps) {
      const samples = l.span ? 12 : 1
      for (let i = 0; i < samples; i++) {
        d.set(...l.at).sub(p)
        if (l.span) {
          d.x += ((i + 0.5) / samples - 0.5) * l.span[0]
          d.z += (unit(Math.imul(i + id, 91429)) - 0.5) * l.span[2]
        }
        if (d.dot(s.n) <= 0) continue
        const distance = d.length()
        d.normalize()
        const cos = l.down ? Math.max(0, d.y) : 1
        if (cos > 0 && !trace(p, d, distance - 0.015))
          inject(total, base, basis, d, l.power, cos / (samples * (0.32 + distance ** 2)))
      }
    }
    // Store form factors only once. Uniform hemisphere weight is 2 cos / N.
    for (let j = 0; j < rays; j++) {
      const z = (j + 0.5) / rays,
        r = Math.sqrt(1 - z * z),
        phi = phase + j * golden
      d.copy(s.n)
        .multiplyScalar(z)
        .addScaledVector(s.t, r * Math.cos(phi))
        .addScaledVector(s.b, r * Math.sin(phi))
      const h = trace(p, d),
        index = id * rays + j
      hit[index] = h ? gather(h) : -1
      if (!h) inject(total, base, basis, d, sky, 2 / rays)
      if (hit[index] >= 0)
        for (let k = 0; k < 4; k++) weights[index * 4 + k] = (2 * Math.max(0, d.dot(basis[k]))) / rays
    }
  }
  function bounce(id) {
    const base = 12 * id
    diffuse.fill(0, base, base + 12)
    for (let i = id * rays; i < (id + 1) * rays; i++) {
      const src = hit[i] * 3
      if (src < 0) continue
      for (let k = 0; k < 4; k++) {
        const w = weights[4 * i + k]
        for (let c = 0; c < 3; c++) diffuse[base + 3 * k + c] += w * outgoing[src + c]
      }
    }
  }
  // Filter stochastic indirect energy only, never across chart boundaries.
  function reflectance(s, id, c) {
    if (s.mat !== 'mud') return average[s.mat][c]
    const p = point(
      s,
      (((id - s.first) % s.cols) + 0.5) / s.cols,
      (Math.floor((id - s.first) / s.cols) + 0.5) / s.rows,
    )
    const alpha = gravelWeight(p.x, p.z)
    return (1 - alpha) * average.mud[c] + alpha * average.gravel[c]
  }
  function accumulate(s, id, i, j) {
    for (let k = 0; k < 12; k++) {
      let v = 0
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) {
          const p = at(s, clamp(i + x, s.cols), clamp(j + y, s.rows))
          v += (diffuse[p * 12 + k] * (x ? 1 : 2) * (y ? 1 : 2)) / 16
        }
      total[id * 12 + k] += v
      if (k < 3) outgoing[id * 3 + k] = v * reflectance(s, id, k)
    }
  }
  const dirs = axes.map((a) => new V(...a))
  function probe(id) {
    const p = probePoint(id),
      base = id * 18,
      N = 256
    for (let j = 0; j < N; j++) {
      const y = ((j + 0.5) / N) * 2 - 1,
        r = Math.sqrt(1 - y * y),
        a = golden * j
      d.set(Math.cos(a) * r, y, Math.sin(a) * r)
      const h = trace(p, d),
        idx = h ? gather(h) : -1
      if (!h) inject(probes, base, dirs, d, sky, 4 / N)
      else if (idx >= 0) inject(probes, base, dirs, d, outgoing.subarray(3 * idx, 3 * idx + 3), 4 / N)
    }
    if (!trace(p, sun.dir)) inject(probes, base, dirs, sun.dir, sun.color, 1)
  }
  parentPort.on('message', (stage) => {
    if (stage === 'probes') {
      for (let id; (id = Atomics.add(cursor, 0, 1)) < probeCount;) probe(id)
    } else {
      // Use small batches so large floor charts can run on all cores.
      const chunk = 128
      let face = 0
      for (let start; (start = Atomics.add(cursor, 0, chunk)) < luxels;) {
        for (let id = start; id < Math.min(start + chunk, luxels); id++) {
          while (face + 1 < surfaces.length && surfaces[face + 1].first <= id) face++
          const s = surfaces[face]
          if (unlit(s.mat)) continue
          const i = (id - s.first) % s.cols,
            j = Math.floor((id - s.first) / s.cols)
          if (stage === 'visibility')
            visibility(s, worldBasis(s), id, point(s, (i + 0.5) / s.cols, (j + 0.5) / s.rows))
          else if (stage.startsWith('bounce')) bounce(id)
          else if (stage === 'accumulate') accumulate(s, id, i, j)
          else
            for (let c = 0; c < 3; c++) outgoing[id * 3 + c] = total[id * 12 + c] * reflectance(s, id, c)
        }
      }
    }
    parentPort.postMessage(stage)
  })
}
