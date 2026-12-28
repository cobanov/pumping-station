/**
 * Turns CC0 PBR sets into the game's 2004-style textures.
 * Usage: node tools/textures/convert.ts [material...]
 *
 * Reads assets-src/<set>/{color,normal,rough,ao}.jpg and writes, per material, <id>_base.png (color with occlusion,
 * grime and stains baked in) and <id>_normal.png (normal in RGB, specular mask in alpha), plus detail.png and
 * average.json for the baker. Roughness only shapes the mask, and is not used at runtime.
 *
 * JPEG decoding and resizing go through ImageMagick (`magick`). Row 0 of every output is v = 0.
 */
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { isMainThread, Worker, workerData } from 'node:worker_threads';
import type { Vec3 } from '../../src/shared/rnm.ts';
import type { WorldMaterialId } from '../../src/shared/room.ts';
import { byte, clamp, fbm, hash, mix, step, toLinear } from '../../src/shared/noise.ts';
import { encodePng } from './png.ts';
import { RECIPES, type Layer, type Recipe } from './recipes.ts';

const SRC = new URL('../../assets-src/', import.meta.url);
const OUT = new URL('../../public/textures/', import.meta.url);
const run = promisify(execFile);

interface Maps {
  size: number;
  color: Uint8Array;
  normal: Uint8Array;
  rough: Uint8Array;
  ao: Uint8Array;
}

/** Load one source at the pixel size it has inside the tile, flipped so row 0 is the bottom. */
async function load(layer: Layer, tile: number): Promise<Maps> {
  const size = Math.round(tile / layer.repeat);
  const read = async (name: string, channels: number) => {
    const { stdout } = await run('magick', [
      fileURLToPath(new URL(`${layer.source}/${name}.jpg`, SRC)), '-flip', ...(layer.turn ? ['-rotate', '90'] : []),
      '-filter', 'Lanczos', '-resize', `${size}x${size}!`, '-colorspace', channels === 1 ? 'Gray' : 'sRGB', '-depth', '8',
      channels === 1 ? 'gray:-' : 'rgb:-',
    ], { encoding: 'buffer', maxBuffer: 1 << 26 });
    if (stdout.length !== size * size * channels) throw new Error(`${layer.source}/${name}: unexpected size ${stdout.length}`);
    return new Uint8Array(stdout);
  };
  const [color, normal, rough, ao] = await Promise.all([read('color', 3), read('normal', 3), read('rough', 1), read('ao', 1)]);
  return { size, color, normal, rough, ao };
}

interface Texel { color: Vec3; nx: number; ny: number; mask: number; ao: number }

function sample(m: Maps, l: Layer, x: number, y: number): Texel {
  const i = (y % m.size) * m.size + (x % m.size);
  const c = [0, 1, 2].map((k) => m.color[i * 3 + k] / 255) as Vec3;
  const grey = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  // OpenGL-style normals: green points up, which is +v here
  const [a, b, z] = [0, 1, 2].map((k) => m.normal[i * 3 + k] / 127.5 - 1);
  const slope = l.bump / Math.max(z, 0.2);
  return {
    color: c.map((v, k) => mix(v, grey, l.desaturate) * l.tint[k]) as Vec3,
    nx: l.turn ? b * slope : a * slope,
    ny: l.turn ? -a * slope : b * slope,
    mask: l.spec.scale * (1 - m.rough[i] / 255) ** l.spec.power,
    ao: m.ao[i] / 255,
  };
}

async function convert(id: WorldMaterialId, r: Recipe): Promise<Vec3> {
  const S = r.size;
  const [top, under] = await Promise.all([load(r.top, S), r.under && load(r.under, S)]);
  const base = new Uint8Array(S * S * 3);
  const normal = new Uint8Array(S * S * 4);
  const reveal = new Float32Array(S * S);
  if (r.reveal) for (let i = 0; i < S * S; i++) reveal[i] = r.reveal((i % S + 0.5) / S, (Math.floor(i / S) + 0.5) / S);
  const at = (x: number, y: number) => reveal[((y + S) % S) * S + ((x + S) % S)];
  const sum: Vec3 = [0, 0, 0];

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S;
      const v = (y + 0.5) / S;
      const t = sample(top, r.top, x, y);
      let edge = 0;
      if (under && r.under) {
        const k = at(x, y);
        const b = sample(under, r.under, x, y);
        t.color = t.color.map((c, i) => mix(c, b.color[i], k)) as Vec3;
        const lip = S / 512;
        const dx = at(x + 1, y) - at(x - 1, y);
        const dy = at(x, y + 1) - at(x, y - 1);
        t.nx = mix(t.nx, b.nx, k) + dx * 0.6 * lip;
        t.ny = mix(t.ny, b.ny, k) + dy * 0.6 * lip;
        t.mask = mix(t.mask, b.mask, k);
        t.ao = mix(t.ao, b.ao, k);
        edge = clamp(4 * k * (1 - k));
      }
      const w = r.weather?.(u, v) ?? { shade: 1, wet: 0 };
      // Dirt settles in recesses and along the edges of flakes, unevenly
      const patchy = 0.45 + 0.9 * step(0.3, 0.7, fbm(u, v, 5, 5, 500));
      const dirt = clamp(r.grime.amount * patchy * clamp((1 - t.ao) * 2.2 + edge * 0.7 + 0.12));
      const shade = mix(1, t.ao, r.ao) * w.shade;
      const flat = 1 - clamp(w.wet * 1.1);
      const mask = clamp((t.mask + w.wet * (0.35 + 0.65 * t.ao)) * (1 - dirt * 0.8));
      const o = y * S + x;
      for (let c = 0; c < 3; c++) {
        base[o * 3 + c] = byte(mix(t.color[c], r.grime.color[c], dirt) * shade);
        sum[c] += toLinear(base[o * 3 + c] / 255);
      }
      const nx = t.nx * flat;
      const ny = t.ny * flat;
      const inv = 1 / Math.hypot(nx, ny, 1);
      normal.set([byte(nx * inv * 0.5 + 0.5), byte(ny * inv * 0.5 + 0.5), byte(inv * 0.5 + 0.5), byte(mask)], o * 4);
    }
  }
  writeFileSync(new URL(`${id}_base.png`, OUT), encodePng(S, S, 3, base));
  writeFileSync(new URL(`${id}_normal.png`, OUT), encodePng(S, S, 4, normal));
  return sum.map((s) => +(s / (S * S)).toFixed(4)) as Vec3;
}

/** Fine grain averaging 0.5, so base * detail * 2 keeps the base brightness. */
function detailMap(): void {
  const D = 256;
  const d = Float32Array.from({ length: D * D }, (_, i) =>
    fbm((i % D + 0.5) / D, (Math.floor(i / D) + 0.5) / D, 64, 3, 200) * 0.6 + hash(i % D, Math.floor(i / D), 201) * 0.4);
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  const px = new Uint8Array(D * D * 3);
  d.forEach((x, i) => px.fill(byte(0.5 + (x - mean) * 0.5), i * 3, i * 3 + 3));
  writeFileSync(new URL('detail.png', OUT), encodePng(D, D, 3, px));
}

if (isMainThread) {
  mkdirSync(OUT, { recursive: true });
  const all = Object.keys(RECIPES) as WorldMaterialId[];
  const args = process.argv.slice(2) as WorldMaterialId[];
  const queue = args.length ? args : [...all];
  for (const id of queue) if (!RECIPES[id]) throw new Error(`Unknown material "${id}". Known: ${all.join(', ')}`);
  const file = new URL('average.json', OUT);
  let average: Record<string, Vec3> = {};
  try { average = JSON.parse(readFileSync(file, 'utf8')); } catch { /* first run */ }
  detailMap();
  const next = async (): Promise<void> => {
    const id = queue.shift();
    if (!id) return;
    average[id] = await new Promise<Vec3>((ok, bad) => {
      const w = new Worker(new URL(import.meta.url), { workerData: id });
      w.once('message', ok);
      w.once('error', bad);
    });
    return next();
  };
  await Promise.all(Array.from({ length: Math.min(6, availableParallelism()) }, next));
  writeFileSync(file, `${JSON.stringify(Object.fromEntries(all.filter((id) => average[id]).map((id) => [id, average[id]])), null, 2)}\n`);
  console.log(all.map((id) => `${id} ${average[id]}`).join('\n'));
} else {
  const { parentPort } = await import('node:worker_threads');
  parentPort!.postMessage(await convert(workerData, RECIPES[workerData as WorldMaterialId]));
}
