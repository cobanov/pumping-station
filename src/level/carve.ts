import type { Box } from '../shared/level.ts';
import type { Vec3 } from '../shared/rnm.ts';

/** Cut box-shaped holes out of a box. Returns the boxes that are left, which never overlap. */
export function carve(box: Box, holes: Box[]): Box[] {
  let parts = [box];
  for (const h of holes) {
    parts = parts.flatMap((p) => {
      if (![0, 1, 2].every((i) => h.min[i] < p.max[i] && h.max[i] > p.min[i])) return [p];
      const out: Box[] = [];
      const lo = [...p.min] as Vec3;
      const hi = [...p.max] as Vec3;
      // Full-width pieces above and below last, so walls keep whole columns beside a doorway
      for (const i of [0, 2, 1]) {
        if (h.min[i] > lo[i]) {
          const max = [...hi] as Vec3;
          max[i] = h.min[i];
          out.push({ min: [...lo] as Vec3, max });
          lo[i] = h.min[i];
        }
        if (h.max[i] < hi[i]) {
          const min = [...lo] as Vec3;
          min[i] = h.max[i];
          out.push({ min, max: [...hi] as Vec3 });
          hi[i] = h.max[i];
        }
      }
      return out;
    });
  }
  return parts;
}
