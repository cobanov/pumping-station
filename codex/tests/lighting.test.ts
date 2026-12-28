import { gunzipSync } from 'node:zlib'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3 as V, DataUtils } from 'three'
import {
  surfaces,
  width,
  height,
  luxels,
  point,
  padding,
  probePoint,
  probeCount,
  worldBasis,
  basis,
  grid,
  captures,
} from '../src/lab/layout'
import { sampleProbes, strongest } from '../src/lab/probes'
const binary = gunzipSync(readFileSync(new URL('../src/lab/bay.bin', import.meta.url)))
const data = new Uint16Array(binary.buffer, binary.byteOffset, binary.byteLength / 2)
test('shared tangent frame and UV winding agree for every brush face', () => {
  for (const s of surfaces) {
    const p = point(s, 0, 0)
    const t = point(s, 1, 0).sub(p).normalize()
    const b = point(s, 0, 1).sub(p).normalize()
    assert.ok(new V().crossVectors(t, b).distanceTo(s.n) < 1e-6)
    worldBasis(s).forEach((a, i) => {
      const tangent = new V(a.dot(t), a.dot(b), a.dot(s.n))
      assert.ok(tangent.distanceTo(new V(...basis[i])) < 1e-6)
    })
    assert.ok(
      captures.every((c) => s.c.distanceTo(new V(...c)) >= s.c.distanceTo(new V(...captures[s.cube]))),
    )
  }
})
test('four complete RGBA16F layers and six RGB axes per probe are finite', () => {
  assert.equal(data.length, width * height * 16 + probeCount * 18)
  assert.ok(data.every((v) => v < 0x7c00))
  const sums = [0, 0, 0, 0]
  for (const s of surfaces)
    for (let k = 0; k < 4; k++) {
      for (let v = 0; v < s.rows; v++)
        for (let u = 0; u < s.cols; u++) {
          const start = ((k * height + s.y + v) * width + s.x + u) * 4
          sums[k] += DataUtils.fromHalfFloat(data[start + 1])
        }
    }
  assert.ok(sums.every((total) => total > luxels * 0.01))
  assert.equal(new Set(sums).size, 4)
})
test('charts never overlap and isolated gutters replicate edge luxels for all four layers', () => {
  const used = new Uint8Array(width * height)
  for (const s of surfaces)
    for (let j = -padding; j < s.rows + padding; j++)
      for (let i = -padding; i < s.cols + padding; i++) {
        const p = (j + s.y) * width + i + s.x
        assert.equal(used[p], 0)
        used[p] = 1
        if (i >= 0 && j >= 0 && i < s.cols && j < s.rows) continue
        if (s.mat === 'paving') continue
        const edge =
          (s.y + Math.min(s.rows - 1, Math.max(0, j))) * width +
          s.x +
          Math.min(s.cols - 1, Math.max(0, i))
        for (let k = 0; k < 4; k++)
          for (let c = 0; c < 4; c++) {
            const start = 4 * k * width * height + c
            assert.equal(data[start + 4 * p], data[start + 4 * edge])
          }
      }
})
test('probe lookup interpolates eight neighbors on all six axes', () => {
  const field = new Float32Array(probeCount * 18)
  for (let i = 0; i < probeCount; i++)
    for (let j = 0; j < 6; j++)
      probePoint(i)
        .addScalar(j)
        .toArray(field, i * 18 + j * 3)
  const p = probePoint(0).addScalar(grid.step * 0.5)
  sampleProbes(field, p).forEach((value, j) =>
    assert.ok(value.distanceTo(p.clone().addScalar(j)) < 0.00001),
  )
  const sorted = strongest(p)
  assert.equal(sorted.length, 4)
  assert.ok(sorted.every((l, i) => i === 0 || l.score <= sorted[i - 1].score))
})
test('carrying out of the window light reduces the baked ambient term', () => {
  const probes = Float32Array.from(data.subarray(width * height * 16), DataUtils.fromHalfFloat)
  const sky = (x: number) => sampleProbes(probes, new V(x, 1, 0.16))[2].y
  assert.ok(sky(-1.05) > sky(3) * 1.6)
})

test('contiguous floor charts share the same bilinear samples on both sides of every join', () => {
  const floor = surfaces.filter((s) => s.mat === 'paving')
  const index = (s: (typeof floor)[number], i: number, j: number) => 4 * ((s.y + j) * width + s.x + i)
  const compare = (a: number, b: number) => {
    for (let l = 0; l < 4; l++)
      for (let c = 0; c < 3; c++) {
        const k = 4 * width * height * l + c
        assert.equal(data[k + a], data[k + b])
      }
  }
  for (const s of floor)
    for (const t of floor) {
      if (t.c.z === s.c.z && t.c.x > s.c.x)
        for (let i = -padding; i < padding; i++)
          for (let j = 0; j < s.rows; j++) compare(index(s, s.cols + i, j), index(t, i, j))
      if (t.c.x === s.c.x && t.c.z < s.c.z)
        for (let j = -padding; j < padding; j++)
          for (let i = 0; i < s.cols; i++) compare(index(s, i, s.rows + j), index(t, i, j))
    }
})
