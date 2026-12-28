import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

// RGB gain is applied in sRGB before desaturation. Leave room for bright window light.
const sets = {
  gravel: ['gravelly_sand', [0.82, 0.94, 1.19]],
  mud: ['mud_forest', [1.15, 1.33, 1.64]],
  stone: ['concrete_wall_004', [1.32, 1.34, 1.48]],
  rust: ['rusty_metal_02', [1.04, 0.66, 0.48]],
}
const fields = ['diff', 'ao', 'nor_gl', 'rough']
const byte = (x) => Math.round(Math.min(255, Math.max(0, x)))
const linear = (v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4)
export function convert(maps, size, gain = [1, 1, 1]) {
  const base = Buffer.alloc(size * size * 3),
    normal = Buffer.alloc(size * size * 4)
  const avg = [0, 0, 0]
  for (let i = 0; i < size * size; i++) {
    const p = i * 3,
      q = i * 4
    const x = i % size,
      y = Math.floor(i / size)
    const dist = Math.min(x, y, size - 1 - x, size - 1 - y) / size
    const ao = maps.ao[i] / 255
    const edge = Math.exp(-dist * 27) * (0.05 + 0.2 * (1 - ao))
    const dark = (0.6 + 0.4 * ao) * (1 - edge)
    const rgb = [0, 1, 2].map((c) => maps.diff[p + c] * gain[c])
    const grey = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
    const n = [0, 1, 2].map((c) => maps.nor_gl[p + c] / 127.5 - 1)
    const length = Math.hypot(...n) || 1
    for (let c = 0; c < 3; c++) {
      base[p + c] = byte((rgb[c] * 0.8 + grey * 0.2) * dark)
      avg[c] += linear(base[p + c])
      normal[q + c] = byte(127.5 + (127.5 * n[c]) / length)
    }
    normal[q + 3] = 255 - maps.rough[i]
  }
  return { base, normal, average: avg.map((c) => +(c / (size * size)).toFixed(8)) }
}
export async function compile(id, slot, gain, dir, out, size, download = false) {
  if (!/^[a-z_0-9-]+$/i.test(id)) throw Error('Use a material ID without path components')
  const input = {},
    hashes = {}
  for (const field of fields) {
    const name = id + '_' + field + '_1k.jpg'
    const path = join(dir, name)
    if (download) {
      const response = await fetch(
        'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/' + id + '/' + name,
      )
      if (!response.ok) throw Error(name + ' ' + response.status)
      await writeFile(path, Buffer.from(await response.arrayBuffer()))
    }
    const source = await readFile(path)
    hashes[name] = createHash('sha256').update(source).digest('hex')
    const im = sharp(source).resize(size, size, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha()
    if (field === 'rough' || field === 'ao') im.greyscale()
    else im.toColourspace('srgb')
    input[field] = await im.raw().toBuffer()
  }
  const { base, normal, average } = convert(input, size, gain)
  async function encode(name, data, channels) {
    await sharp(data, { raw: { width: size, height: size, channels } })
      .png({ compressionLevel: 9 })
      .toFile(join(out, slot + '-' + name + '.png'))
  }
  await Promise.all([encode('base', base, 3), encode('normal', normal, 4)])
  return { id, size, average, gain, hashes }
}
async function main() {
  const { values } = parseArgs({
    options: {
      input: { type: 'string', default: '.sources' },
      output: { type: 'string' },
      size: { type: 'string', default: '512' },
      set: { type: 'string' },
      download: { type: 'boolean' },
    },
  })
  const size = Number(values.size)
  if (![512, 1024].includes(size)) throw Error('Use --size 512 or 1024')
  const out = resolve(values.output ?? (values.set ? 'converted' : 'src/lab/packed'))
  const src = resolve(values.input)
  await mkdir(out, { recursive: true })
  await mkdir(src, { recursive: true })
  const list = values.set ? { [values.set]: [values.set, [1, 1, 1]] } : sets
  const manifest = {}
  for (const [slot, [id, gain]] of Object.entries(list)) {
    manifest[slot] = await compile(id, slot, gain, src, out, size, values.download)
    console.log(slot, size, manifest[slot].average)
  }
  await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main()
