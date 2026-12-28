/** Small math and tileable noise helpers, used by the texture tools, the baker and the sky. */
export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const step = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise that repeats every `nx` by `ny` cells across the tile. u and v run 0 to 1. */
export function noise(u: number, v: number, nx: number, ny: number, seed: number): number {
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

/** Fractal noise, 0 to 1, still tileable. `stretch` scales the cell count along v. */
export function fbm(u: number, v: number, cells: number, octaves: number, seed: number, stretch = 1): number {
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

export const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const byte = (x: number): number => Math.round(clamp(x) * 255);
