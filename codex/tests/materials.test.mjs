import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { convert } from '../scripts/materials.mjs'
import { readFile } from 'node:fs/promises'

test('conversion applies AO, edge grime, desaturation and inverted roughness', () => {
  const size = 64,
    count = size * size,
    center = count / 2 + size / 2
  const diff = Buffer.alloc(count * 3),
    nor_gl = Buffer.alloc(count * 3)
  for (let i = 0; i < count; i++) {
    diff.set([175, 127, 100], 3 * i)
    nor_gl.set([128, 128, 255], 3 * i)
  }
  const ao = Buffer.alloc(count, 255),
    rough = Buffer.alloc(count, 70)
  ao[center + 1] = 0
  rough[center] = 193
  const { base, normal } = convert({ diff, nor_gl, ao, rough }, size)
  assert.ok(base[center * 3] < 175 && base[center * 3 + 2] > 100)
  assert.ok(base[center * 3] * 0.68 > base[(center + 1) * 3])
  assert.ok(base[0] < base[center * 3])
  assert.deepEqual(Array.from(normal.subarray(center * 4, center * 4 + 4)), [128, 128, 255, 62])
  assert.equal(normal[3], 185)
})
test('all converted sets have RGB base, unit OpenGL normals and a varying specular mask', async () => {
  const manifest = JSON.parse(await readFile('src/lab/packed/manifest.json', 'utf8'))
  for (const [slot, { size }] of Object.entries(manifest)) {
    const base = await sharp('src/lab/packed/' + slot + '-base.png').metadata()
    const { data, info } = await sharp('src/lab/packed/' + slot + '-normal.png')
      .raw()
      .toBuffer({ resolveWithObject: true })
    assert.ok(size === 512 || size === 1024)
    assert.deepEqual([base.width, base.height, base.channels, info.channels], [size, size, 3, 4])
    const alpha = new Set()
    for (let p = 0; p < data.length; p += 4 * 101) {
      assert.ok(
        Math.abs(Math.hypot(data[p] - 127.5, data[p + 1] - 127.5, data[p + 2] - 127.5) - 127.5) < 1,
      )
      alpha.add(data[p + 3])
    }
    assert.ok(alpha.size > 4)
  }
})
