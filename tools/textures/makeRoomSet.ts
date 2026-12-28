/**
 * Draws the milestone 2 textures in code: base color, normal map with a specular mask in alpha, and one detail map.
 * Usage: node tools/textures/makeRoomSet.ts
 *
 * Row 0 of every image is v = 0, to match src/shared/rnm.ts.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Vec3 } from '../../src/shared/rnm.ts';
import type { WorldMaterialId } from '../../src/shared/room.ts';
import { encodePng } from './png.ts';

const SIZE = 512;
const TILE = 3.25;
const PX = TILE / SIZE;
/** Overall brightness of the set, in sRGB. */
const LIFT = 1.14;
const OUT = new URL('../../public/textures/', import.meta.url);

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise that repeats every `nx` by `ny` cells across the tile. u and v run 0 to 1. */
function noise(u: number, v: number, nx: number, ny: number, seed: number): number {
  const x = u * nx;
  const y = v * ny;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const at = (i: number, j: number) => hash(((i % nx) + nx) % nx, ((j % ny) + ny) % ny, seed);
  return mix(mix(at(x0, y0), at(x0 + 1, y0), sx), mix(at(x0, y0 + 1), at(x0 + 1, y0 + 1), sx), sy);
}

function fbm(u: number, v: number, cells: number, octaves: number, seed: number, stretch = 1): number {
  let sum = 0;
  let amp = 0.5;
  let n = cells;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(u, v, n, Math.max(1, Math.round(n * stretch)), seed + i);
    amp *= 0.5;
    n *= 2;
  }
  return sum / (1 - 0.5 ** octaves);
}

interface Texel {
  /** sRGB, 0 to 1. */
  color: Vec3;
  /** Meters. */
  height: number;
  mask: number;
}

const MATERIALS: Record<WorldMaterialId, (u: number, v: number) => Texel> = {
  brick(u, v) {
    const rows = 40;
    const cols = 13;
    const wob = (fbm(u, v, 24, 2, 5) - 0.5) * 0.08;
    const y = v * rows + wob;
    const row = Math.floor(y);
    const x = u * cols + (row % 2 ? 0.5 : 0) + wob * 0.4;
    const col = Math.floor(x);
    const fx = Math.min(x - col, 1 - (x - col)) * (TILE / cols);
    const fy = Math.min(y - row, 1 - (y - row)) * (TILE / rows);
    const edge = step(0.004, 0.011, Math.min(fx, fy));
    const id = hash(((col % cols) + cols) % cols, ((row % rows) + rows) % rows, 3);
    const grain = fbm(u, v, 48, 4, 9);
    const grime = step(0.42, 0.75, fbm(u, v, 5, 5, 20));
    const chip = step(0.66, 0.74, fbm(u, v, 40, 3, 31)) * edge;
    const clay = scale(mix3([0.5, 0.33, 0.27], [0.42, 0.35, 0.3], id), 0.82 + hash(col, row, 8) * 0.3);
    const mortar: Vec3 = [0.5, 0.49, 0.45];
    let color = mix3(scale(mortar, 0.75 + grain * 0.35), scale(clay, 0.8 + grain * 0.4), edge);
    color = mix3(color, [0.24, 0.25, 0.22], grime * 0.5);
    return {
      color,
      height: edge * 0.007 + (id - 0.5) * 0.003 * edge + grain * 0.0035 - chip * 0.004,
      mask: 0.05 + 0.16 * edge * (1 - grime) * grain,
    };
  },

  plaster(u, v) {
    const peelNoise = fbm(u, v, 6, 5, 40);
    const peel = step(0.575, 0.59, peelNoise);
    const rim = step(0.55, 0.575, peelNoise) * (1 - peel);
    const grain = fbm(u, v, 64, 3, 44);
    const stain = fbm(u, v, 4, 5, 50);
    const streak = fbm(u, v, 26, 3, 53, 0.12);
    let paint = mix3([0.55, 0.57, 0.5], [0.47, 0.51, 0.45], stain);
    paint = mix3(paint, [0.35, 0.33, 0.26], step(0.55, 0.85, streak) * 0.5);
    const bare: Vec3 = scale([0.5, 0.48, 0.43], 0.75 + grain * 0.4);
    return {
      color: mix3(scale(paint, 0.92 + grain * 0.12 + rim * 0.08), bare, peel),
      height: (1 - peel) * 0.0022 + rim * 0.0022 + grain * mix(0.0012, 0.0035, peel) + fbm(u, v, 14, 2, 47) * 0.004,
      mask: mix(0.24 - streak * 0.1, 0.03, peel),
    };
  },

  floor(u, v) {
    const slabs = 2;
    const joint = (t: number) => Math.min(t * slabs - Math.floor(t * slabs), 1 - (t * slabs - Math.floor(t * slabs))) * (TILE / slabs);
    const j = step(0.003, 0.012, Math.min(joint(u), joint(v)));
    const grain = fbm(u, v, 90, 3, 60);
    const big = fbm(u, v, 5, 5, 64);
    const crackField = Math.abs(fbm(u, v, 7, 5, 70) - 0.5);
    const damp = step(0.5, 0.62, fbm(u, v, 3, 5, 77));
    // Standing water fills the cracks
    const crack = (1 - step(0.0015, 0.007, crackField)) * (1 - damp);
    const wear = scale([0.5, 0.5, 0.46], 0.72 + big * 0.35 + grain * 0.14);
    let color = mix3(wear, scale(wear, 0.55), damp * 0.85);
    color = mix3(scale(color, 0.45), color, Math.min(j, 1 - crack * 0.7));
    return {
      color,
      height: j * 0.006 - crack * 0.004 + (grain * 0.0035 + big * 0.012) * mix(1, 0.06, damp),
      mask: clamp(mix(0.06 + grain * 0.06, 0.78, damp) * Math.min(step(0.012, 0.03, Math.min(joint(u), joint(v))), 1 - crack)),
    };
  },

  ceiling(u, v) {
    const boards = 13;
    const y = v * boards;
    const row = Math.floor(y);
    const e = Math.min(y - row, 1 - (y - row)) * (TILE / boards);
    const line = step(0.001, 0.006, e);
    const grain = fbm(u, v, 80, 3, 80);
    const wood = fbm(u, v, 6, 5, 84, 14);
    const stain = step(0.5, 0.8, fbm(u, v, 4, 5, 88));
    const color = scale([0.48, 0.48, 0.44], 0.78 + hash(0, row, 82) * 0.12 + grain * 0.18 + wood * 0.08);
    return {
      color: mix3(scale(color, 0.7 + line * 0.3), [0.3, 0.29, 0.24], stain * 0.5),
      height: line * 0.004 + hash(1, row, 83) * 0.003 + grain * 0.0028 + wood * 0.0022,
      mask: 0.05,
    };
  },

  plate(u, v) {
    // Tread plate: alternating diagonal lugs
    const n = 52;
    const x = u * n;
    const y = v * n;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const px = x - cx - 0.5;
    const py = y - cy - 0.5;
    const s = (cx + cy) % 2 ? 1 : -1;
    const along = (px + s * py) * Math.SQRT1_2;
    const across = (px - s * py) * Math.SQRT1_2;
    const lug = 1 - step(0.75, 1.05, Math.hypot(along / 0.5, across / 0.15));
    const rust = step(0.5, 0.68, fbm(u, v, 6, 5, 90));
    const grain = fbm(u, v, 90, 3, 94);
    const steel = scale([0.42, 0.44, 0.43], 0.8 + grain * 0.25 + lug * 0.14);
    return {
      color: mix3(steel, scale([0.4, 0.27, 0.18], 0.7 + grain * 0.6), rust * 0.85),
      height: lug * 0.0045 + grain * mix(0.0006, 0.0025, rust),
      mask: mix(0.6 + lug * 0.25, 0.08, rust),
    };
  },

  planks(u, v) {
    const n = 20;
    const y = v * n;
    const row = Math.floor(y);
    const e = Math.min(y - row, 1 - (y - row)) * (TILE / n);
    const gap = step(0.002, 0.008, e);
    const shift = hash(row, 1, 100);
    const grain = fbm(u + shift, v, 5, 5, 104, 28);
    const fine = fbm(u + shift, v, 20, 3, 108, 10);
    const tone = 0.75 + hash(row, 2, 101) * 0.35;
    const wet = step(0.5, 0.75, fbm(u, v, 4, 4, 112));
    const color = scale(mix3([0.5, 0.41, 0.31], [0.36, 0.29, 0.22], grain), tone * (0.88 + fine * 0.24));
    return {
      color: mix3(scale(color, 0.3), scale(color, 1 - wet * 0.3), gap),
      height: gap * 0.007 + grain * 0.004 + fine * 0.002 + hash(row, 3, 102) * 0.002,
      mask: (0.07 + wet * 0.2) * gap,
    };
  },

  trim(u, v) {
    const chips = step(0.6, 0.63, fbm(u, v, 22, 4, 120));
    const grain = fbm(u, v, 70, 3, 124);
    const dirt = fbm(u, v, 8, 4, 128);
    const paint = scale([0.27, 0.33, 0.29], 0.8 + dirt * 0.4);
    return {
      color: mix3(paint, scale([0.38, 0.27, 0.19], 0.7 + grain * 0.6), chips),
      height: (1 - chips) * 0.0012 + grain * 0.0012,
      mask: mix(0.42 - dirt * 0.15, 0.08, chips),
    };
  },
};

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const byte = (x: number) => Math.round(clamp(x) * 255);

mkdirSync(OUT, { recursive: true });
const average: Record<string, Vec3> = {};
for (const [name, draw] of Object.entries(MATERIALS)) {
  const n = SIZE * SIZE;
  const height = new Float32Array(n);
  const mask = new Float32Array(n);
  const base = new Uint8Array(n * 3);
  const sum: Vec3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = draw(((i % SIZE) + 0.5) / SIZE, (Math.floor(i / SIZE) + 0.5) / SIZE);
    height[i] = t.height;
    mask[i] = t.mask;
    for (let c = 0; c < 3; c++) {
      base[i * 3 + c] = byte(t.color[c] * LIFT);
      sum[c] += toLinear(base[i * 3 + c] / 255);
    }
  }
  const normal = new Uint8Array(n * 4);
  const h = (x: number, y: number) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) / (2 * PX);
      const dy = (h(x, y + 1) - h(x, y - 1)) / (2 * PX);
      const inv = 1 / Math.hypot(dx, dy, 1);
      const o = (y * SIZE + x) * 4;
      normal.set([byte(-dx * inv * 0.5 + 0.5), byte(-dy * inv * 0.5 + 0.5), byte(inv * 0.5 + 0.5), byte(mask[y * SIZE + x])], o);
    }
  }
  average[name] = sum.map((s) => +(s / n).toFixed(4)) as Vec3;
  writeFileSync(new URL(`${name}_base.png`, OUT), encodePng(SIZE, SIZE, 3, base));
  writeFileSync(new URL(`${name}_normal.png`, OUT), encodePng(SIZE, SIZE, 4, normal));
}

// Detail map, averaging 0.5 so that base * detail * 2 keeps the base brightness
const D = 256;
const detail = new Float32Array(D * D);
for (let i = 0; i < detail.length; i++) {
  const u = ((i % D) + 0.5) / D;
  const v = (Math.floor(i / D) + 0.5) / D;
  detail[i] = fbm(u, v, 64, 3, 200) * 0.6 + hash(i % D, Math.floor(i / D), 201) * 0.4;
}
const mean = detail.reduce((a, b) => a + b, 0) / detail.length;
const px = new Uint8Array(D * D * 3);
detail.forEach((d, i) => px.fill(byte(0.5 + (d - mean) * 0.5), i * 3, i * 3 + 3));
writeFileSync(new URL('detail.png', OUT), encodePng(D, D, 3, px));

writeFileSync(new URL('average.json', OUT), `${JSON.stringify(average, null, 2)}\n`);
console.log('average linear color', average);
