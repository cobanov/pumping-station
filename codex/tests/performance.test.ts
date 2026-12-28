import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 as V } from 'three'
import { strongest, lightSlots, sampleProbes, ambientCube } from '../src/lab/probes'
import { lamps, probeCount } from '../src/lab/layout'
import { makeFinish, releaseFields } from '../src/lab/textures'

test('reuse of four light slots agrees with a full distance and luminance sort throughout the level', () => {
  const slots = lightSlots()
  for (let i = 0; i < 120; i++) {
    const at = new V(5 * Math.sin(i * 0.63), 2 + 2 * Math.cos(i / 3), 15 - i)
    const reference = lamps
      .map((l) => {
        const dir = new V(...l.at).sub(at)
        const power = new V(...l.power).divideScalar(0.32 + dir.lengthSq())
        dir.normalize()
        if (l.down) power.multiplyScalar(Math.max(0, dir.y))
        return { dir, power, score: power.dot(new V(0.2126, 0.7152, 0.0722)) }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
    assert.equal(strongest(at, slots), slots)
    for (let j = 0; j < 4; j++) {
      assert.ok(slots[j].dir.distanceTo(reference[j].dir) < 1e-8)
      assert.ok(slots[j].power.distanceTo(reference[j].power) < 1e-8)
    }
  }
})
test('reusing a probe target never adds light from an earlier position', () => {
  const data = new Float32Array(probeCount * 18)
  const reuse = ambientCube()
  data.fill(2)
  sampleProbes(data, new V(-1, 2, -40), reuse)
  data.fill(0)
  assert.equal(sampleProbes(data, new V(8, 4, -71), reuse), reuse)
  assert.ok(reuse.every((face) => face.lengthSq() === 0))
})
test('rebuilding procedural scratch fields produces identical map bytes', () => {
  const a = makeFinish('tide')
  makeFinish('zinc')
  releaseFields()
  const b = makeFinish('tide')
  assert.deepEqual(a.base, b.base)
  assert.deepEqual(a.normal, b.normal)
  releaseFields()
})
