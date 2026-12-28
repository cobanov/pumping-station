/**
 * Draws the decal textures in code.
 * Usage: node tools/textures/makeDecals.ts
 *
 * "Modulate" decals are linear and centered on 0.5, and multiply the wall by 2x their value.
 * "Lit" decals are sRGB color with coverage in alpha. Row 0 is the bottom.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { byte, clamp, fbm, hash, mix, step } from '../../src/shared/noise.ts';
import type { Vec3 } from '../../src/shared/rnm.ts';
import type { DecalId } from '../../src/shared/room.ts';
import { encodePng } from './png.ts';

const OUT = new URL('../../public/textures/decals/', import.meta.url);
const border = (u: number, v: number, w = 0.12) => step(0, w, Math.min(u, 1 - u, v, 1 - v));

/** Tint is what full strength multiplies the wall by. */
const modulate = (k: number, tint: Vec3): number[] => tint.map((t) => mix(0.5, t * 0.5, clamp(k)));

/** Distance to a wandering crack, built from midpoint displacement. */
function crackLines(seed: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const grow = (x: number, y: number, a: number, len: number, depth: number) => {
    for (let i = 0; i < len; i++) {
      a += (hash(i, depth, seed + out.length) - 0.5) * 1.3;
      const [nx, ny] = [x + Math.cos(a) * 0.035, y + Math.sin(a) * 0.035];
      out.push([x, y, nx, ny]);
      if (depth < 3 && hash(i, depth + 9, seed + out.length) > 0.84) grow(nx, ny, a + (hash(i, 5, seed) > 0.5 ? 0.9 : -0.9), len * 0.5, depth + 1);
      [x, y] = [nx, ny];
    }
  };
  for (const a of [0.3, 2.3, 4.3]) grow(0.5, 0.5, a, 13, 0);
  return out;
}
const LINES = crackLines(11);
function segment(px: number, py: number, [ax, ay, bx, by]: number[]): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

/** Strokes of a painted "2" in a 0 to 1 box: a bowl, a diagonal and a foot. */
const TWO: number[][] = [];
{
  const path: [number, number][] = Array.from({ length: 15 }, (_, i) => {
    const a = ((165 - i * 14.5) * Math.PI) / 180;
    return [0.5 + Math.cos(a) * 0.23, 0.7 + Math.sin(a) * 0.21];
  });
  path.push([0.27, 0.13], [0.75, 0.13]);
  for (let i = 1; i < path.length; i++) TWO.push([...path[i - 1], ...path[i]]);
}
/** Coverage of the stencil digit, with soft sprayed edges and a bridge cut through it. */
function digit(u: number, v: number): number {
  let d = 1;
  for (const l of TWO) d = Math.min(d, segment(u, v, l));
  return (1 - step(0.055, 0.075, d)) * step(0.018, 0.032, Math.abs(u - 0.5));
}

interface Decal { w: number; h: number; lit: boolean; draw: (u: number, v: number) => number[] }

const DECALS: Record<DecalId, Decal> = {
  leak: { w: 256, h: 512, lit: false, draw: (u, v) => {
    const lane = fbm(u, v, 14, 3, 1, 0.05) * 0.7 + fbm(u, v, 40, 2, 5, 0.06) * 0.3;
    const center = 1 - step(0.12, 0.5, Math.abs(u - 0.5 + (fbm(u, v, 3, 2, 8) - 0.5) * 0.2));
    const fall = step(0, 0.75, v) * (1 - step(0.93, 1, v));
    return modulate(step(0.3, 0.75, lane) * center * fall * 1.15, [0.42, 0.36, 0.28]);
  } },
  grime: { w: 512, h: 128, lit: false, draw: (u, v) => {
    const top = 0.35 + 0.6 * fbm(u, 0.3, 9, 4, 20);
    const k = (1 - step(top * 0.3, top, v)) * (0.6 + 0.6 * fbm(u, v, 24, 3, 24, 0.3));
    return modulate(k * step(0, 0.1, Math.min(u, 1 - u)), [0.38, 0.38, 0.3]);
  } },
  crack: { w: 512, h: 512, lit: false, draw: (u, v) => {
    const [x, y] = [u + (fbm(u, v, 30, 2, 30) - 0.5) * 0.02, v + (fbm(u, v, 30, 2, 33) - 0.5) * 0.02];
    let d = 1;
    for (const l of LINES) d = Math.min(d, segment(x, y, l));
    const wide = 0.0032 * (1 - step(0.05, 0.5, Math.hypot(u - 0.5, v - 0.5))) + 0.0014;
    const dark = 1 - step(wide * 0.5, wide * 1.6, d);
    const lip = step(wide * 1.3, wide * 2, d) * (1 - step(wide * 2, wide * 4, d));
    return modulate(dark, [0.14, 0.14, 0.13]).map((c) => c + lip * 0.09 * border(u, v));
  } },
  soot: { w: 256, h: 256, lit: false, draw: (u, v) => {
    const a = Math.atan2(v - 0.5, u - 0.5);
    const r = Math.hypot(u - 0.5, v - 0.5) * 2 + (noiseRing(a) - 0.5) * 0.35 + (fbm(u, v, 12, 4, 40) - 0.5) * 0.35;
    return modulate((1 - step(0.15, 0.85, r)) * border(u, v), [0.16, 0.155, 0.15]);
  } },
  moss: { w: 512, h: 256, lit: true, draw: (u, v) => {
    const n = fbm(u, v, 9, 5, 50, 0.5);
    const fine = fbm(u, v, 60, 3, 56, 0.5);
    const a = step(0.46, 0.62, n * 0.75 + fine * 0.25 - (1 - border(u, v, 0.3)) * 0.4);
    const c = 0.55 + fine * 0.75;
    return [0.24 * c, 0.27 * c, 0.13 * c, a * 0.88];
  } },
  stripes: { w: 512, h: 64, lit: true, draw: (u, v) => {
    const yellow = (((u * 14 + v * 0.8) % 1) + 1) % 1 < 0.5;
    const worn = step(0.4, 0.56, fbm(u, v, 40, 4, 60, 0.12) * 0.7 + fbm(u, v, 10, 3, 66, 0.2) * 0.3);
    const d = 0.85 + 0.3 * fbm(u, v, 60, 2, 70, 0.12);
    return [...(yellow ? [0.68 * d, 0.53 * d, 0.16 * d] : [0.13 * d, 0.13 * d, 0.12 * d]), (1 - worn) * 0.92];
  } },
  number: { w: 256, h: 256, lit: true, draw: (u, v) => {
    const k = digit(u, v);
    const worn = 1 - 0.85 * step(0.5, 0.62, fbm(u, v, 26, 4, 80));
    const mist = 0.1 * (1 - step(0.2, 0.62, Math.hypot(u - 0.5, v - 0.5)));
    return [0.76, 0.75, 0.68, Math.max(k * worn * 0.92, mist * worn)];
  } },
  gauge: { w: 64, h: 384, lit: true, draw: (u, v) => {
    const mark = v * 18;
    const major = Math.floor(mark) % 3 === 0;
    const on = mark % 1 < 0.42 && u > 0.12 && u < (major ? 0.88 : 0.5);
    const below = 1 - step(0.28, 0.4, v + (fbm(u, v, 6, 3, 90) - 0.5) * 0.1);
    const plate = mix(0.72, 0.36, below);
    const worn = 1 - 0.7 * step(0.52, 0.64, fbm(u, v, 14, 4, 95, 6));
    return [...(on ? [0.12, 0.13, 0.12] : [plate, plate * 0.99, plate * 0.86]), worn * 0.95];
  } },
};
function noiseRing(a: number): number {
  return fbm((a / (Math.PI * 2) + 1) % 1, 0.5, 9, 3, 44);
}

mkdirSync(OUT, { recursive: true });
for (const [id, d] of Object.entries(DECALS)) {
  const n = d.lit ? 4 : 3;
  const px = new Uint8Array(d.w * d.h * n);
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) px.set(d.draw((x + 0.5) / d.w, (y + 0.5) / d.h).map(byte), (y * d.w + x) * n);
  }
  writeFileSync(new URL(`${id}.png`, OUT), encodePng(d.w, d.h, n as 3 | 4, px));
}
console.log(Object.keys(DECALS).join(' '));
