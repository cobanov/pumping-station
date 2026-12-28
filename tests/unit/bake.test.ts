import { describe, expect, it } from 'vitest';
import { LIGHTING_ROOM } from '../../src/level/lightingRoom';
import { buildFaces } from '../../src/shared/faces';
import { evalCube, sampleProbes, type ProbeGrid } from '../../src/shared/probes';
import { dot, rnmWeights, type Vec3 } from '../../src/shared/rnm';
import type { RoomData, RoomLight } from '../../src/shared/room';
import { makeRng, Tracer } from '../../tools/bake/tracer';

const unit = (v: Vec3): Vec3 => v.map((c) => c / Math.hypot(...v)) as Vec3;
const S = 2;
/** A closed 4 m cube of air, so there is one inward face for each of the six directions. */
function box(lights: RoomLight[]): RoomData {
  const w = 0.2;
  const o = S + w;
  const wall = (min: Vec3, max: Vec3) => ({ min, max, material: 'plaster' as const, luxel: 1 });
  return {
    ...LIGHTING_ROOM, lights,
    sky: { zenith: [0, 0, 0], horizon: [0, 0, 0], ground: [0, 0, 0] },
    air: [{ min: [-S, -S, -S], max: [S, S, S] }],
    brushes: [
      wall([-o, -o, -o], [-S, o, o]), wall([S, -o, -o], [o, o, o]), wall([-S, -o, -o], [S, -S, o]),
      wall([-S, S, -o], [S, o, o]), wall([-S, -S, -o], [S, S, -S]), wall([-S, -S, S], [S, S, o]),
    ],
  };
}
const WHITE = { plaster: [1, 1, 1] as Vec3 };

describe('baked light', () => {
  it('matches true lighting for normals tilted any way, on all six wall directions', () => {
    const lamp: Vec3 = [0.5, 0.35, -0.6];
    const room = box([{ kind: 'point', pos: lamp, color: [1, 1, 1] }]);
    const layout = buildFaces(room);
    const seen = new Set<string>();
    for (const f of layout.faces) {
      seen.add(f.n.map((c) => Math.round(c)).join());
      const tracer = new Tracer(room, layout, WHITE);
      const out = new Float64Array(12);
      const [i, j] = [f.nu >> 1, f.nv >> 1];
      tracer.direct(f, i, j, 8, makeRng(1), out);
      const p = tracer.luxelPoint(f, i, j);
      const to = unit([lamp[0] - p[0], lamp[1] - p[1], lamp[2] - p[2]]);
      const shade = (n: Vec3) => {
        const w = rnmWeights(n);
        return w[0] * out[3] + w[1] * out[6] + w[2] * out[9];
      };
      // Tilt toward and away from the lamp along each tangent axis, as a normal map would
      for (const axis of [0, 1]) {
        const side = dot(to, axis ? f.b : f.t);
        if (Math.abs(side) < 0.1) continue;
        const tilt = (s: number) => unit([axis ? 0 : s, axis ? s : 0, 1]);
        const toward = shade(tilt(0.5 * Math.sign(side)));
        const away = shade(tilt(-0.5 * Math.sign(side)));
        expect(toward, `face ${f.n} axis ${axis}`).toBeGreaterThan(away * 1.05);
      }
    }
    expect(seen.size).toBe(6);
  });

  it('gives a white surface facing a strength 1 sun a value of 1', () => {
    const room = box([{ kind: 'sun', dir: [0, -1, 0], color: [1, 1, 1], angle: 0.1 }]);
    room.brushes.splice(3, 1);
    const layout = buildFaces(room);
    const f = layout.faces.find((x) => x.n[1] === 1)!;
    const out = new Float64Array(12);
    new Tracer(room, layout, WHITE).direct(f, 2, 2, 4, makeRng(1), out);
    expect(out[0]).toBeCloseTo(1, 2);
    expect(out[3]).toBeCloseTo(0.5774, 2);
  });

  it('gathers a uniform sky as its own brightness on every layer facing it', () => {
    const room = box([]);
    room.brushes = [room.brushes[2]];
    room.sky = { zenith: [1, 1, 1], horizon: [1, 1, 1], ground: [1, 1, 1] };
    const layout = buildFaces(room);
    const f = layout.faces.find((x) => x.n[1] === 1)!;
    const out = new Float64Array(12);
    new Tracer(room, layout, WHITE).indirect(f, 2, 2, 64, true, makeRng(1), new Float32Array(layout.width * layout.height * 3), out);
    expect(out[0]).toBeCloseTo(1, 1);
    // A tilted lobe loses the part of the sky below the surface: (1 + cos) / 2
    for (const k of [1, 2, 3]) expect(out[k * 3]).toBeCloseTo((1 + 0.5774) / 2, 1);
  });
});

describe('light leaks', () => {
  it('lets no sky into a sealed room, even on luxels that line up with the walls', () => {
    const room = box([]);
    room.sky = { zenith: [1, 1, 1], horizon: [1, 1, 1], ground: [1, 1, 1] };
    room.brushes.forEach((b) => (b.luxel = 0.2));
    const layout = buildFaces(room);
    const tracer = new Tracer(room, layout, WHITE);
    const black = new Float32Array(layout.width * layout.height * 3);
    const out = new Float64Array(12);
    let used = 0;
    for (const f of layout.faces) {
      for (let j = 0; j < f.nv; j++) {
        for (let i = 0; i < f.nu; i++) {
          if (!tracer.usable(f, i, j)) continue;
          used++;
          tracer.indirect(f, i, j, 6, false, makeRng(i * 99 + j), black, out);
          expect(out[0], `${f.n} ${i},${j}`).toBe(0);
        }
      }
    }
    expect(used).toBeGreaterThan(2000);
  });
});

describe('light probes', () => {
  const grid: ProbeGrid = {
    min: [0, 0, 0], step: 1, dims: [2, 1, 1], valid: Uint8Array.from([1, 1]), colors: new Float32Array(36).fill(1, 18),
  };
  it('blends between neighbors and skips buried ones', () => {
    const out = new Float32Array(18);
    sampleProbes(grid, [0.25, 0, 0], out);
    expect(out[0]).toBeCloseTo(0.25);
    sampleProbes({ ...grid, valid: Uint8Array.from([0, 1]) }, [0.25, 0, 0], out);
    expect(out[0]).toBeCloseTo(1);
  });
  it('picks cube sides by the sign of the normal', () => {
    const cube = Float32Array.from({ length: 18 }, (_, i) => Math.floor(i / 3));
    expect(evalCube(cube, [1, 0, 0])[0]).toBe(0);
    expect(evalCube(cube, [-1, 0, 0])[0]).toBe(1);
    expect(evalCube(cube, [0, -1, 0])[0]).toBe(3);
    expect(evalCube(cube, [0, 0, -1])[0]).toBe(5);
    expect(evalCube(cube, unit([1, 1, 0]))[0]).toBeCloseTo(1);
  });
});
