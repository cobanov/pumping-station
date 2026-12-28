import { describe, expect, it } from 'vitest';
import { LIGHTING_ROOM } from '../../src/level/lightingRoom.ts';
import { at, buildFaces, insideBrush } from '../../src/shared/faces.ts';
import { dot, RNM_BASIS, rnmWeights, toWorld, type Vec3 } from '../../src/shared/rnm.ts';

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

describe('radiosity basis', () => {
  it('is orthonormal and centered on the normal', () => {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(dot(RNM_BASIS[i], RNM_BASIS[j])).toBeCloseTo(i === j ? 1 : 0, 3);
  });

  it('weighs all layers equally for a flat normal', () => {
    for (const w of rnmWeights([0, 0, 1])) expect(w).toBeCloseTo(1 / 3, 6);
  });

  it('favors the layer the normal leans toward', () => {
    RNM_BASIS.forEach((b, i) => expect(rnmWeights(b)[i]).toBeGreaterThan(0.99));
  });
});

describe('faces', () => {
  const layout = buildFaces(LIGHTING_ROOM);

  it('have a right-handed frame and an outward normal', () => {
    for (const f of layout.faces) {
      cross(f.t, f.b).forEach((c, i) => expect(c).toBeCloseTo(f.n[i], 9));
      const mid = at(f, f.width / 2, f.height / 2, -0.001);
      expect(LIGHTING_ROOM.brushes.some((b) => insideBrush(b, mid))).toBe(true);
      toWorld([0, 0, 1], f.t, f.b, f.n).forEach((c, i) => expect(c).toBeCloseTo(f.n[i], 9));
    }
  });

  it('get charts that do not overlap and fit the atlas', () => {
    const used = new Uint8Array(layout.width * layout.height);
    for (const f of layout.faces) {
      for (let y = f.y - 2; y < f.y + f.nv + 2; y++) {
        for (let x = f.x - 2; x < f.x + f.nu + 2; x++) {
          const i = y * layout.width + x;
          expect(used[i]).toBe(0);
          used[i] = 1;
        }
      }
    }
  });
});
