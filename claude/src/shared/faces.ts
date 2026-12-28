import { DEFAULT_LUXEL, inAir, type GroundBlend, type RoomBrush, type RoomData, type WorldMaterialId } from './room.ts';
import type { Vec3 } from './rnm.ts';

/** One visible brush side: a rectangle with its tangent frame and its lightmap chart. */
export interface Face {
  /** Set on top faces with a second material. */
  blend?: GroundBlend;
  material: WorldMaterialId;
  /** Corner at u = 0, v = 0. */
  origin: Vec3;
  t: Vec3;
  b: Vec3;
  n: Vec3;
  width: number;
  height: number;
  /** Chart size in luxels. Luxel centers run from edge to edge, so neighbors match without seams. */
  nu: number;
  nv: number;
  /** Position of the first luxel in the atlas, inside the padding. */
  x: number;
  y: number;
}

export interface FaceLayout {
  faces: Face[];
  width: number;
  height: number;
}

/** T, B, N for each side. T x B = N, and B points up on walls. */
const SIDES: { t: Vec3; b: Vec3; n: Vec3 }[] = [
  { n: [1, 0, 0], t: [0, 0, -1], b: [0, 1, 0] },
  { n: [-1, 0, 0], t: [0, 0, 1], b: [0, 1, 0] },
  { n: [0, 1, 0], t: [1, 0, 0], b: [0, 0, -1] },
  { n: [0, -1, 0], t: [1, 0, 0], b: [0, 0, 1] },
  { n: [0, 0, 1], t: [1, 0, 0], b: [0, 1, 0] },
  { n: [0, 0, -1], t: [-1, 0, 0], b: [0, 1, 0] },
];

/** Texture tile size: 512 px at about 157 px/m. */
export const TILE = 3.25;
const PADDING = 2;
const ATLAS_WIDTH = 512;

export function insideBrush(b: RoomBrush, p: Vec3, slack = 0): boolean {
  for (let i = 0; i < 3; i++) if (p[i] <= b.min[i] + slack || p[i] >= b.max[i] - slack) return false;
  return true;
}

export const at = (f: Face, u: number, v: number, lift = 0): Vec3 => [
  f.origin[0] + f.t[0] * u + f.b[0] * v + f.n[0] * lift,
  f.origin[1] + f.t[1] * u + f.b[1] * v + f.n[1] * lift,
  f.origin[2] + f.t[2] * u + f.b[2] * v + f.n[2] * lift,
];

/** Visible if any point just off the surface is inside the bounds and in open air. */
function visible(room: RoomData, f: Face): boolean {
  const [a, c] = [at(f, 0, 0, 0.002), at(f, f.width, f.height, 0.002)];
  const near = room.brushes.filter((b) => b.min.every((m, i) => m < Math.max(a[i], c[i]) && b.max[i] > Math.min(a[i], c[i])));
  const nu = Math.max(3, Math.ceil(f.width / 0.1));
  const nv = Math.max(3, Math.ceil(f.height / 0.1));
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const p = at(f, ((i + 0.5) / nu) * f.width, ((j + 0.5) / nv) * f.height, 0.002);
      if (!inAir(room, p)) continue;
      if (!near.some((b) => insideBrush(b, p))) return true;
    }
  }
  return false;
}

/** Same input, same layout. The baker and the renderer both call this. */
export function buildFaces(room: RoomData): FaceLayout {
  const faces: Face[] = [];
  for (const brush of room.brushes) {
    const size = [0, 1, 2].map((i) => brush.max[i] - brush.min[i]) as Vec3;
    for (const { t, b, n } of SIDES) {
      const span = (a: Vec3) => Math.abs(a[0]) * size[0] + Math.abs(a[1]) * size[1] + Math.abs(a[2]) * size[2];
      const origin = [0, 1, 2].map((i) => (t[i] + b[i] + n[i] * -1 < 0 ? brush.max[i] : brush.min[i])) as Vec3;
      const width = span(t);
      const height = span(b);
      const luxel = brush.luxel ?? DEFAULT_LUXEL;
      const face: Face = {
        material: brush.material, origin, t, b, n, width, height, blend: n[1] > 0.5 ? brush.blend : undefined,
        nu: Math.max(2, Math.ceil(width / luxel) + 1), nv: Math.max(2, Math.ceil(height / luxel) + 1), x: 0, y: 0,
      };
      if (visible(room, face)) faces.push(face);
    }
  }

  // Shelf packing, tallest first
  const order = faces.map((_, i) => i).sort((a, b) => faces[b].nv - faces[a].nv || faces[b].nu - faces[a].nu || a - b);
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const i of order) {
    const f = faces[i];
    const w = f.nu + PADDING * 2;
    if (w > ATLAS_WIDTH) throw new Error(`Face is ${f.nu} luxels wide. Split the brush or raise its luxel size.`);
    if (x + w > ATLAS_WIDTH) {
      x = 0;
      y += shelf;
      shelf = 0;
    }
    f.x = x + PADDING;
    f.y = y + PADDING;
    x += w;
    shelf = Math.max(shelf, f.nv + PADDING * 2);
  }
  return { faces, width: ATLAS_WIDTH, height: Math.ceil((y + shelf) / 4) * 4 };
}

/** Lightmap coordinate of a point on a face. Luxel centers run from edge to edge. */
export const lightmapUv = (f: Face, l: { width: number; height: number }, u: number, v: number): [number, number] => [
  (f.x + 0.5 + (u / f.width) * (f.nu - 1)) / l.width,
  (f.y + 0.5 + (v / f.height) * (f.nv - 1)) / l.height,
];
