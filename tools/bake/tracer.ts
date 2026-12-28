import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { at, insideBrush, type Face, type FaceLayout } from '../../src/shared/faces.ts';
import { groundAlpha } from '../../src/shared/ground.ts';
import { dot, LAYER_COUNT, RNM_BASIS, toWorld, type Vec3 } from '../../src/shared/rnm.ts';
import { inAir, pointFalloff, skyRadiance, type RoomData } from '../../src/shared/room.ts';

const LIFT = 0.002;
const FAR = 200;
/** Radius that point lights are sampled over, for slightly soft shadows. */
const BULB = 0.05;

export type Rng = () => number;
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Light arriving from one direction. `power` already includes everything except the receiver's cosine. */
type OnLight = (dir: Vec3, power: Vec3) => void;

/** Ray queries and light gathering for one room. Pure: reads the last lightmap, writes nothing. */
export class Tracer {
  private readonly bvh: MeshBVH;
  private readonly index: ArrayLike<number>;
  private readonly ray = new Ray(new Vector3(), new Vector3());
  readonly room: RoomData;
  readonly layout: FaceLayout;
  private readonly albedo: Record<string, Vec3>;
  rays = 0;

  constructor(room: RoomData, layout: FaceLayout, albedo: Record<string, Vec3>) {
    this.room = room;
    this.layout = layout;
    this.albedo = albedo;
    const pos: number[] = [];
    const idx: number[] = [];
    for (const f of layout.faces) {
      const o = pos.length / 3;
      pos.push(...at(f, 0, 0), ...at(f, f.width, 0), ...at(f, f.width, f.height), ...at(f, 0, f.height));
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    this.bvh = new MeshBVH(g);
    // The BVH reorders the index, so triangles are mapped to faces through their vertices.
    this.index = g.index!.array;
  }

  private cast(o: Vec3, d: Vec3, far: number) {
    this.rays++;
    this.ray.origin.set(o[0], o[1], o[2]);
    this.ray.direction.set(d[0], d[1], d[2]);
    return this.bvh.raycastFirst(this.ray, DoubleSide, 0, far);
  }

  blocked(from: Vec3, dir: Vec3, dist: number): boolean {
    return this.cast(from, dir, dist) !== null;
  }

  isOpen(p: Vec3): boolean {
    return inAir(this.room, p) && !this.room.brushes.some((b) => insideBrush(b, p));
  }

  /** True if nothing solid is within `r` along any axis. */
  hasRoom(p: Vec3, r: number): boolean {
    return [0, 1, 2].every((a) => [-r, r].every((d) => this.isOpen(p.map((c, i) => (i === a ? c + d : c)) as Vec3)));
  }

  /**
   * False for luxels under or touching another brush. One lying exactly on a wall plane would see past the wall,
   * so it is filled from its neighbors instead.
   */
  usable(f: Face, i: number, j: number): boolean {
    return this.hasRoom(this.luxelPoint(f, i, j), LIFT / 2);
  }

  /** Point used to light luxel (i, j), nudged off the very edge. */
  luxelPoint(f: Face, i: number, j: number, du = 0, dv = 0): Vec3 {
    const place = (k: number, d: number, n: number, size: number) => {
      const inset = Math.min(0.01, size * 0.25);
      return Math.min(size - inset, Math.max(inset, ((k + d) / (n - 1)) * size));
    };
    return at(f, place(i, du, f.nu, f.width), place(j, dv, f.nv, f.height), LIFT);
  }

  /** Light reflected toward the ray origin, from the previous pass, or sky. */
  radiance(o: Vec3, d: Vec3, lightmap: Float32Array, out: Vec3): void {
    const hit = this.cast(o, d, FAR);
    if (!hit) {
      const s = skyRadiance(this.room.sky, d);
      out[0] = s[0];
      out[1] = s[1];
      out[2] = s[2];
      return;
    }
    out[0] = out[1] = out[2] = 0;
    const f = this.layout.faces[(this.index[hit.faceIndex! * 3] / 4) | 0];
    if (dot(f.n, d) >= 0) return;
    const p = hit.point;
    const r: Vec3 = [p.x - f.origin[0], p.y - f.origin[1], p.z - f.origin[2]];
    const x = f.x + Math.min(Math.max(dot(r, f.t) / f.width, 0), 1) * (f.nu - 1);
    const y = f.y + Math.min(Math.max(dot(r, f.b) / f.height, 0), 1) * (f.nv - 1);
    const x0 = Math.min(x | 0, f.x + f.nu - 2);
    const y0 = Math.min(y | 0, f.y + f.nv - 2);
    const fx = x - x0;
    const fy = y - y0;
    const w = this.layout.width;
    let a = this.albedo[f.material];
    if (f.blend) {
      const k = groundAlpha(f.blend, p.x, p.z);
      const b = this.albedo[f.blend.material];
      a = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
    const i00 = (y0 * w + x0) * 3;
    const i01 = i00 + w * 3;
    for (let c = 0; c < 3; c++) {
      const lo = lightmap[i00 + c] * (1 - fx) + lightmap[i00 + 3 + c] * fx;
      const hi = lightmap[i01 + c] * (1 - fx) + lightmap[i01 + 3 + c] * fx;
      out[c] = a[c] * (lo * (1 - fy) + hi * fy);
    }
  }

  /** One shadowed sample of every light. */
  lights(p: Vec3, rng: Rng, only: (kind: string) => boolean, emit: OnLight): void {
    for (const l of this.room.lights) {
      if (!only(l.kind)) continue;
      if (l.kind === 'sun') {
        const r = Math.tan((l.angle * Math.PI) / 180) * Math.sqrt(rng());
        const a = rng() * Math.PI * 2;
        const d: Vec3 = [-l.dir[0], -l.dir[1], -l.dir[2]];
        const [s, t] = perpendicular(d);
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        normalize(d, d[0] + s[0] * x + t[0] * y, d[1] + s[1] * x + t[1] * y, d[2] + s[2] * x + t[2] * y);
        if (!this.blocked(p, d, FAR)) emit(d, l.color);
        continue;
      }
      let target: Vec3;
      if (l.kind === 'point') {
        target = [l.pos[0] + (rng() - 0.5) * 2 * BULB, l.pos[1] + (rng() - 0.5) * 2 * BULB, l.pos[2] + (rng() - 0.5) * 2 * BULB];
      } else {
        const a = rng();
        const b = rng();
        target = [0, 1, 2].map((i) => l.corner[i] + l.edgeU[i] * a + l.edgeV[i] * b) as Vec3;
      }
      const d: Vec3 = [target[0] - p[0], target[1] - p[1], target[2] - p[2]];
      const d2 = dot(d, d);
      const dist = Math.sqrt(d2);
      normalize(d, d[0], d[1], d[2]);
      let k = pointFalloff(d2);
      if (l.kind === 'area') {
        const [u, v] = [l.edgeU, l.edgeV];
        const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        // |n| is the area
        const cosArea = -dot(n, d);
        if (cosArea <= 0) continue;
        k = cosArea / (Math.PI * d2);
      }
      if (this.blocked(p, d, dist - 0.01)) continue;
      emit(d, [l.color[0] * k, l.color[1] * k, l.color[2] * k]);
    }
  }

  /** Flat normal, then the three basis vectors, in world space. */
  normals(f: Face): Vec3[] {
    return [f.n, ...RNM_BASIS.map((b) => toWorld(b, f.t, f.b, f.n))];
  }

  /** Direct light for all four normals, averaged over the area of the luxel. */
  direct(f: Face, i: number, j: number, grid: number, rng: Rng, out: Float64Array): void {
    const center = this.luxelPoint(f, i, j);
    const normals = this.normals(f);
    out.fill(0);
    let count = 0;
    for (let s = 0; s < grid * grid; s++) {
      const du = ((s % grid) + rng()) / grid - 0.5;
      const dv = (Math.floor(s / grid) + rng()) / grid - 0.5;
      let p = this.luxelPoint(f, i, j, du, dv);
      const d: Vec3 = [p[0] - center[0], p[1] - center[1], p[2] - center[2]];
      const len = Math.hypot(...d);
      // Never sample the far side of a thin wall
      if (len > 1e-4 && this.blocked(center, normalize(d, d[0], d[1], d[2]), len + 0.001)) p = center;
      count++;
      this.lights(p, rng, () => true, (dir, power) => {
        if (dot(dir, f.n) <= 0) return;
        for (let k = 0; k < LAYER_COUNT; k++) {
          const c = dot(dir, normals[k]);
          if (c > 0) for (let ch = 0; ch < 3; ch++) out[k * 3 + ch] += power[ch] * c;
        }
      });
    }
    for (let k = 0; k < out.length; k++) out[k] /= count;
  }

  /** Bounced and sky light over the hemisphere. Cosine-weighted for the flat normal only, uniform for all four. */
  indirect(f: Face, i: number, j: number, grid: number, all: boolean, rng: Rng, lightmap: Float32Array, out: Float64Array): void {
    const p = this.luxelPoint(f, i, j);
    const normals = this.normals(f);
    const local: Vec3 = [0, 0, 0];
    const rad: Vec3 = [0, 0, 0];
    const total = grid * grid;
    out.fill(0);
    for (let s = 0; s < total; s++) {
      const e1 = ((s % grid) + rng()) / grid;
      const e2 = (Math.floor(s / grid) + rng()) / grid;
      const z = all ? Math.max(e1, 1e-3) : Math.sqrt(1 - e1);
      const r = Math.sqrt(1 - z * z);
      const phi = e2 * Math.PI * 2;
      local[0] = r * Math.cos(phi);
      local[1] = r * Math.sin(phi);
      local[2] = z;
      const d = toWorld(local, f.t, f.b, f.n);
      this.radiance(p, d, lightmap, rad);
      if (!all) {
        for (let ch = 0; ch < 3; ch++) out[ch] += rad[ch] / total;
        continue;
      }
      for (let k = 0; k < LAYER_COUNT; k++) {
        const c = dot(d, normals[k]);
        if (c > 0) for (let ch = 0; ch < 3; ch++) out[k * 3 + ch] += (2 * rad[ch] * c) / total;
      }
    }
  }

  /**
   * Ambient cube at a point: +x, -x, +y, -y, +z, -z.
   * Sun and point lights are left out, because props add their strongest ones at runtime.
   */
  probe(p: Vec3, grid: number, rng: Rng, lightmap: Float32Array, out: Float64Array): void {
    const rad: Vec3 = [0, 0, 0];
    const total = grid * grid;
    out.fill(0);
    const add = (d: Vec3, power: Vec3, k: number) => {
      for (let a = 0; a < 3; a++) {
        const c = Math.abs(d[a]) * k;
        const o = (a * 2 + (d[a] < 0 ? 1 : 0)) * 3;
        for (let ch = 0; ch < 3; ch++) out[o + ch] += power[ch] * c;
      }
    };
    for (let s = 0; s < total; s++) {
      const z = 1 - (2 * ((s % grid) + rng())) / grid;
      const phi = ((Math.floor(s / grid) + rng()) / grid) * Math.PI * 2;
      const r = Math.sqrt(1 - z * z);
      const d: Vec3 = [r * Math.cos(phi), z, r * Math.sin(phi)];
      this.radiance(p, d, lightmap, rad);
      add(d, rad, 4 / total);
    }
    const n = 32;
    for (let s = 0; s < n; s++) this.lights(p, rng, (k) => k === 'area', (d, power) => add(d, power, 1 / n));
  }
}

function normalize(out: Vec3, x: number, y: number, z: number): Vec3 {
  const l = 1 / Math.hypot(x, y, z);
  out[0] = x * l;
  out[1] = y * l;
  out[2] = z * l;
  return out;
}

function perpendicular(d: Vec3): [Vec3, Vec3] {
  const h: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const s: Vec3 = [d[1] * h[2] - d[2] * h[1], d[2] * h[0] - d[0] * h[2], d[0] * h[1] - d[1] * h[0]];
  normalize(s, s[0], s[1], s[2]);
  return [s, [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]]];
}
