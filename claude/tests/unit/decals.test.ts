import { describe, expect, it } from 'vitest';
import { ROOMS } from '../../src/level/rooms';
import { clipDecal, decalAxes } from '../../src/shared/decals';
import { at, buildFaces, type Face } from '../../src/shared/faces';
import { groundAlpha } from '../../src/shared/ground';
import { dot, type Vec3 } from '../../src/shared/rnm';
import type { RoomDecal } from '../../src/shared/room';

const wall: Face = { material: 'brick', origin: [0, 0, 0], t: [1, 0, 0], b: [0, 1, 0], n: [0, 0, 1], width: 4, height: 3, nu: 2, nv: 2, x: 0, y: 0 };
const decal = (o: Partial<RoomDecal> = {}): RoomDecal => ({ id: 'leak', pos: [2, 1.5, 0], dir: [0, 0, -1], size: [1, 0.5], ...o });
const area = (p: { u: number; v: number }[]) =>
  Math.abs(p.reduce((s, a, i) => s + a.u * p[(i + 1) % p.length].v - p[(i + 1) % p.length].u * a.v, 0)) / 2;

describe('projected decals', () => {
  it('covers exactly its own size on a flat wall, upright and unmirrored', () => {
    const p = clipDecal(decal(), wall);
    expect(area(p)).toBeCloseTo(0.5);
    const corner = p.find((q) => q.s < 0.01 && q.t < 0.01)!;
    expect([corner.u, corner.v]).toEqual([expect.closeTo(1.5), expect.closeTo(1.25)]);
  });
  it('is cut off at the edge of the wall', () => {
    expect(area(clipDecal(decal({ pos: [0, 0, 0] }), wall))).toBeCloseTo(0.125);
  });
  it('keeps its area when turned', () => {
    expect(area(clipDecal(decal({ turn: 0.7 }), wall))).toBeCloseTo(0.5);
  });
  it('skips walls it is behind, beside or too far from', () => {
    expect(clipDecal(decal({ dir: [0, 0, 1] }), wall)).toEqual([]);
    expect(clipDecal(decal({ dir: [1, 0, 0] }), wall)).toEqual([]);
    expect(clipDecal(decal({ pos: [2, 1.5, 0.5] }), wall)).toEqual([]);
  });
  it('has square axes, also pointing straight down', () => {
    for (const dir of [[0, -1, 0], [1, 0, 0], [0.3, -0.8, 0.2]] as Vec3[]) {
      const [r, u, f] = decalAxes(decal({ dir, turn: 0.3 }));
      for (const [a, b] of [[r, u], [u, f], [r, f]]) expect(dot(a, b)).toBeCloseTo(0);
      for (const a of [r, u, f]) expect(dot(a, a)).toBeCloseTo(1);
    }
  });
});

for (const [name, room] of Object.entries(ROOMS)) {
  describe(`room ${name}`, () => {
    const { faces } = buildFaces(room);
    it('has a wall behind every decal', () => {
      for (const d of room.decals ?? []) {
        expect(faces.some((f) => area(clipDecal(d, f)) > 0.02), `${d.id} at ${d.pos}`).toBe(true);
      }
    });
    it('paints ground blends smoothly from none to full', () => {
      for (const f of faces.filter((x) => x.blend)) {
        const k: number[] = [];
        for (let u = 0; u <= f.width; u += 0.4) for (let v = 0; v <= f.height; v += 0.4) {
          const p = at(f, u, v);
          k.push(groundAlpha(f.blend!, p[0], p[2]));
        }
        expect(Math.min(...k)).toBe(0);
        expect(Math.max(...k)).toBeCloseTo(1);
        expect(k.filter((x) => x > 0.1 && x < 0.9).length).toBeGreaterThan(k.length * 0.05);
      }
    });
  });
}
