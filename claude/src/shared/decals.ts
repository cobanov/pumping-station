import { at, type Face } from './faces.ts';
import { dot, type Vec3 } from './rnm.ts';
import type { RoomDecal } from './room.ts';

export interface DecalVertex {
  /** Position on the face in meters along its tangent and bitangent. */
  u: number;
  v: number;
  /** Decal texture coordinate. */
  s: number;
  t: number;
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Right, up and forward of the projector box. */
export function decalAxes(d: RoomDecal): [Vec3, Vec3, Vec3] {
  const f = unit(d.dir);
  const hint: Vec3 = Math.abs(f[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0];
  const r = unit(cross(f, hint));
  const u = cross(r, f);
  const [c, s] = [Math.cos(d.turn ?? 0), Math.sin(d.turn ?? 0)];
  return [
    [r[0] * c + u[0] * s, r[1] * c + u[1] * s, r[2] * c + u[2] * s],
    [u[0] * c - r[0] * s, u[1] * c - r[1] * s, u[2] * c - r[2] * s],
    f,
  ];
}

/** The part of a face inside the projector box, as a convex polygon. Empty if they miss or the face looks away. */
export function clipDecal(d: RoomDecal, f: Face): DecalVertex[] {
  const [r, up, dir] = decalAxes(d);
  if (-dot(dir, f.n) < 0.35) return [];
  const half = [d.size[0] / 2, d.size[1] / 2, (d.depth ?? 0.4) / 2];
  type P = { u: number; v: number; q: Vec3 };
  let poly: P[] = [[0, 0], [f.width, 0], [f.width, f.height], [0, f.height]].map(([u, v]) => {
    const p = at(f, u, v);
    const o: Vec3 = [p[0] - d.pos[0], p[1] - d.pos[1], p[2] - d.pos[2]];
    return { u, v, q: [dot(o, r), dot(o, up), dot(o, dir)] };
  });
  for (let axis = 0; axis < 3; axis++) {
    for (const side of [1, -1]) {
      const inside = (p: P) => half[axis] - side * p.q[axis];
      const next: P[] = [];
      poly.forEach((a, i) => {
        const b = poly[(i + 1) % poly.length];
        const [da, db] = [inside(a), inside(b)];
        if (da >= 0) next.push(a);
        if (da >= 0 === db >= 0) return;
        const k = da / (da - db);
        const mix = (x: number, y: number) => x + (y - x) * k;
        next.push({ u: mix(a.u, b.u), v: mix(a.v, b.v), q: [0, 1, 2].map((j) => mix(a.q[j], b.q[j])) as Vec3 });
      });
      poly = next;
      if (poly.length < 3) return [];
    }
  }
  return poly.map((p) => ({ u: p.u, v: p.v, s: p.q[0] / d.size[0] + 0.5, t: p.q[1] / d.size[1] + 0.5 }));
}
