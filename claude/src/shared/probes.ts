import type { Vec3 } from './rnm.ts';

/** Grid of ambient cubes. Each cube is six RGB colors in the order +x, -x, +y, -y, +z, -z. */
export interface ProbeGrid {
  min: Vec3;
  step: number;
  dims: Vec3;
  valid: Uint8Array;
  /** 18 floats per probe. */
  colors: Float32Array;
}

/** Trilinear blend of the surrounding probes. Probes inside walls are skipped and the rest reweighted. */
export function sampleProbes(g: ProbeGrid, p: ArrayLike<number>, out: Float32Array): boolean {
  const base = [0, 0, 0];
  const frac = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const x = Math.min(Math.max((p[i] - g.min[i]) / g.step, 0), g.dims[i] - 1);
    base[i] = Math.min(Math.floor(x), Math.max(g.dims[i] - 2, 0));
    frac[i] = x - base[i];
  }
  const sum = new Float64Array(18);
  let total = 0;
  for (let k = 0; k < 8; k++) {
    let w = 1;
    const c = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const hi = (k >> i) & 1;
      w *= hi ? frac[i] : 1 - frac[i];
      c[i] = Math.min(base[i] + hi, g.dims[i] - 1);
    }
    const index = c[0] + g.dims[0] * (c[1] + g.dims[1] * c[2]);
    if (w <= 0 || !g.valid[index]) continue;
    total += w;
    for (let j = 0; j < 18; j++) sum[j] += g.colors[index * 18 + j] * w;
  }
  if (total <= 0) return false;
  for (let j = 0; j < 18; j++) out[j] = sum[j] / total;
  return true;
}

/** Ambient cube color for a world normal: squared components, side chosen by sign. */
export function evalCube(cube: ArrayLike<number>, n: Vec3): Vec3 {
  const out: Vec3 = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const o = (a * 2 + (n[a] < 0 ? 1 : 0)) * 3;
    for (let c = 0; c < 3; c++) out[c] += n[a] * n[a] * cube[o + c];
  }
  return out;
}
