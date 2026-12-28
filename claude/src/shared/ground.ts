import { clamp, noise, step } from './noise.ts';
import type { GroundBlend } from './room.ts';

/** Alpha of the second ground material at a point, 0 to 1. Used for the mesh vertices and by the baker. */
export function groundAlpha(g: GroundBlend, x: number, z: number): number {
  // Break up the round outlines. The noise repeats every 64 m, which no room reaches.
  const n = noise(x / 64 + 0.5, z / 64 + 0.5, 72, 72, 7) - 0.5;
  let k = 0;
  for (const s of g.spots) {
    const d = Math.hypot(x - s.x, z - s.z) / s.r + n * 0.5;
    k = Math.max(k, (s.k ?? 1) * (1 - step(0.45, 1, d)));
  }
  return clamp(k);
}
