/**
 * Offline light baker.
 * Usage: node tools/bake/bake.ts [room] [--fast]
 *
 * Writes public/baked/<room>.json and <room>.bin (gzip): four half-float lightmap layers (flat normal, then the three
 * basis vectors), followed by the ambient cube probes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { gzipSync } from 'node:zlib';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { DataUtils } from 'three';
import { ROOMS } from '../../src/level/rooms.ts';
import { buildFaces } from '../../src/shared/faces.ts';
import { LAYER_COUNT, type Vec3 } from '../../src/shared/rnm.ts';
import { roomHash } from '../../src/shared/room.ts';
import { makeRng, Tracer } from './tracer.ts';

const ROOT = new URL('../../public/', import.meta.url);
/** Extra diffuse bounces after direct light. The final gather adds one more. */
const BOUNCES = 5;

type Phase = 'direct' | 'bounce' | 'final' | 'probes';

interface Shared {
  room: string;
  fast: boolean;
  /** Next row to work on. */
  cursor: SharedArrayBuffer;
  /** Flat-normal light of the previous pass, RGB. */
  previous: SharedArrayBuffer;
  /** Results of the current pass: 4 layers of RGB per luxel. */
  result: SharedArrayBuffer;
  probes: SharedArrayBuffer;
}

function setup(roomName: string) {
  const room = ROOMS[roomName];
  if (!room) throw new Error(`Unknown room "${roomName}". Known: ${Object.keys(ROOMS).join(', ')}`);
  const layout = buildFaces(room);
  const albedo = JSON.parse(readFileSync(new URL('textures/average.json', ROOT), 'utf8')) as Record<string, Vec3>;
  const rows = layout.faces.flatMap((f, face) => Array.from({ length: f.nv }, (_, j) => ({ face, j })));
  const { min, max, step } = room.probes;
  const dims = [0, 1, 2].map((i) => Math.round((max[i] - min[i]) / step) + 1);
  const probeAt = (i: number): Vec3 => {
    const g = [i % dims[0], Math.floor(i / dims[0]) % dims[1], Math.floor(i / (dims[0] * dims[1]))];
    return [min[0] + g[0] * step, min[1] + g[1] * step, min[2] + g[2] * step];
  };
  return { room, layout, albedo, rows, dims, probeCount: dims[0] * dims[1] * dims[2], probeAt };
}

function work(): void {
  const shared = workerData as Shared;
  const { room, layout, albedo, rows, probeCount, probeAt } = setup(shared.room);
  const tracer = new Tracer(room, layout, albedo);
  const cursor = new Int32Array(shared.cursor);
  const previous = new Float32Array(shared.previous);
  const result = new Float32Array(shared.result);
  const probes = new Float32Array(shared.probes);
  const q = shared.fast ? 0.35 : 1;
  const luxel = new Float64Array(LAYER_COUNT * 3);
  const cube = new Float64Array(18);

  parentPort!.on('message', ({ phase, seed }: { phase: Phase; seed: number }) => {
    tracer.rays = 0;
    if (phase === 'probes') {
      for (let i = Atomics.add(cursor, 0, 1); i < probeCount; i = Atomics.add(cursor, 0, 1)) {
        const p = probeAt(i);
        const o = i * 19;
        probes[o] = tracer.hasRoom(p, 0.06) ? 1 : 0;
        if (!probes[o]) continue;
        tracer.probe(p, Math.round(64 * q), makeRng(seed + i), previous, cube);
        probes.set(cube, o + 1);
      }
    } else {
      for (let r = Atomics.add(cursor, 0, 1); r < rows.length; r = Atomics.add(cursor, 0, 1)) {
        const { face, j } = rows[r];
        const f = layout.faces[face];
        const rng = makeRng(seed * 7919 + r);
        for (let i = 0; i < f.nu; i++) {
          const o = ((f.y + j) * layout.width + f.x + i) * LAYER_COUNT * 3;
          if (!tracer.usable(f, i, j)) {
            // Marks covered luxels, which are filled from their neighbors
            result[o] = -1;
            continue;
          }
          if (phase === 'direct') tracer.direct(f, i, j, Math.round(12 * q), rng, luxel);
          else tracer.indirect(f, i, j, Math.round((phase === 'final' ? 32 : 16) * q), phase === 'final', rng, previous, luxel);
          result.set(luxel, o);
        }
      }
    }
    parentPort!.postMessage(tracer.rays);
  });
}

/** Fill covered luxels from their neighbors, then copy chart edges into the padding. */
function finish(data: Float32Array, stride: number, layout: ReturnType<typeof buildFaces>): void {
  const W = layout.width;
  for (const f of layout.faces) {
    for (let pass = 0; pass < f.nu + f.nv; pass++) {
      const fills: [number, number[]][] = [];
      let open = 0;
      for (let j = 0; j < f.nv; j++) {
        for (let i = 0; i < f.nu; i++) {
          const o = ((f.y + j) * W + f.x + i) * stride;
          if (data[o] >= 0) continue;
          open++;
          const sum = new Array<number>(stride).fill(0);
          let n = 0;
          for (let y = Math.max(0, j - 1); y <= Math.min(f.nv - 1, j + 1); y++) {
            for (let x = Math.max(0, i - 1); x <= Math.min(f.nu - 1, i + 1); x++) {
              const k = ((f.y + y) * W + f.x + x) * stride;
              if (data[k] < 0) continue;
              n++;
              for (let c = 0; c < stride; c++) sum[c] += data[k + c];
            }
          }
          if (n) fills.push([o, sum.map((s) => s / n)]);
        }
      }
      for (const [o, v] of fills) data.set(v, o);
      if (!open || !fills.length) break;
    }
    for (let y = f.y - 2; y < f.y + f.nv + 2; y++) {
      for (let x = f.x - 2; x < f.x + f.nu + 2; x++) {
        const cx = Math.min(Math.max(x, f.x), f.x + f.nu - 1);
        const cy = Math.min(Math.max(y, f.y), f.y + f.nv - 1);
        if (cx === x && cy === y) continue;
        const from = (cy * W + cx) * stride;
        data.copyWithin((y * W + x) * stride, from, from + stride);
      }
    }
  }
}

/** Light 3 x 3 blur inside each chart, for the noise left in the gathered light. */
function smooth(data: Float32Array, stride: number, layout: ReturnType<typeof buildFaces>): void {
  const src = data.slice();
  const W = layout.width;
  for (const f of layout.faces) {
    for (let j = 0; j < f.nv; j++) {
      for (let i = 0; i < f.nu; i++) {
        const o = ((f.y + j) * W + f.x + i) * stride;
        for (let c = 0; c < stride; c++) {
          let sum = 0;
          for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) sum += src[o + (y * W + x) * stride + c] * (x ? 1 : 2) * (y ? 1 : 2);
          data[o + c] = sum / 16;
        }
      }
    }
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const name = args.find((a) => !a.startsWith('--')) ?? 'lighting';
  const { room, layout, rows, dims, probeCount } = setup(name);
  const count = layout.width * layout.height;
  const LS = LAYER_COUNT * 3;
  const buffer = (floats: number) => new SharedArrayBuffer(floats * 4);
  const shared: Shared = {
    room: name, fast: args.includes('--fast'), cursor: new SharedArrayBuffer(4),
    previous: buffer(count * 3), result: buffer(count * LS), probes: buffer(probeCount * 19),
  };
  const cursor = new Int32Array(shared.cursor);
  const previous = new Float32Array(shared.previous);
  const result = new Float32Array(shared.result);
  const cores = availableParallelism();
  const workers = Array.from({ length: cores }, () => new Worker(new URL(import.meta.url), { workerData: shared }));
  const began = performance.now();
  let seed = 1;

  const run = async (phase: Phase) => {
    const t = performance.now();
    Atomics.store(cursor, 0, 0);
    if (phase !== 'probes') result.fill(0);
    seed++;
    const rays = await Promise.all(workers.map((w) => new Promise<number>((ok, bad) => {
      const done = (n: number) => (w.off('error', bad), ok(n));
      w.once('message', done);
      w.once('error', bad);
      w.postMessage({ phase, seed });
    })));
    const total = rays.reduce((a, b) => a + b, 0);
    console.log(`${phase.padEnd(7)} ${((performance.now() - t) / 1000).toFixed(2)} s  ${(total / 1e6).toFixed(1)} M rays`);
    if (phase !== 'probes') finish(result, LS, layout);
  };

  console.log(`${name}: ${layout.faces.length} faces, ${rows.length} rows, atlas ${layout.width} x ${layout.height}, ${probeCount} probes, ${cores} workers`);
  await run('direct');
  const direct = result.slice();
  const flat = (o: number, c: number) => result[o * LS + c];
  for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) previous[i * 3 + c] = flat(i, c);
  for (let b = 0; b < BOUNCES; b++) {
    await run('bounce');
    for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) previous[i * 3 + c] = direct[i * LS + c] + flat(i, c);
  }
  await run('final');
  smooth(result, LS, layout);
  finish(result, LS, layout);

  // The three basis lobes see less light than the flat normal does. Scale them so their average matches it,
  // which keeps a flat normal map at exactly the unbumped brightness.
  const half = new Uint16Array(count * 4 * LAYER_COUNT + probeCount * 18);
  for (let i = 0; i < count; i++) {
    const v = (k: number, c: number) => direct[i * LS + k * 3 + c] + result[i * LS + k * 3 + c];
    for (let c = 0; c < 3; c++) {
      const f = v(0, c);
      const mean = (v(1, c) + v(2, c) + v(3, c)) / 3;
      const k = mean > 1e-6 ? f / mean : 1;
      for (let l = 0; l < LAYER_COUNT; l++) half[(l * count + i) * 4 + c] = DataUtils.toHalfFloat(l ? v(l, c) * k : f);
      previous[i * 3 + c] = f;
    }
    for (let l = 0; l < LAYER_COUNT; l++) half[(l * count + i) * 4 + 3] = DataUtils.toHalfFloat(1);
  }

  await run('probes');
  const probes = new Float32Array(shared.probes);
  const valid: number[] = [];
  for (let i = 0; i < probeCount; i++) {
    valid.push(probes[i * 19]);
    for (let c = 0; c < 18; c++) half[count * 4 * LAYER_COUNT + i * 18 + c] = DataUtils.toHalfFloat(probes[i * 19 + 1 + c]);
  }
  await Promise.all(workers.map((w) => w.terminate()));

  const out = new URL('baked/', ROOT);
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL(`${name}.bin`, out), gzipSync(Buffer.from(half.buffer), { level: 9 }));
  writeFileSync(new URL(`${name}.json`, out), `${JSON.stringify({
    hash: roomHash(room), width: layout.width, height: layout.height, layers: LAYER_COUNT,
    probes: { min: room.probes.min, step: room.probes.step, dims, valid: valid.join('') },
  })}\n`);
  console.log(`done in ${((performance.now() - began) / 1000).toFixed(1)} s, ${(half.byteLength / 1e6).toFixed(1)} MB`);
}

if (isMainThread) await main();
else work();
