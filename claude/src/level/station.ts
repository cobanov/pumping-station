import type { Box, LevelData } from '../shared/level.ts';
import type { Vec3 } from '../shared/rnm.ts';
import type { RoomBrush, RoomData, RoomDecal, WorldMaterialId } from '../shared/room.ts';
import { carve } from './carve.ts';
import { unit, YARD_DECALS, yardBrushes } from './yard.ts';

/**
 * The whole level. Yard and arena lie along the canal (z = -8). The building behind them runs
 * yard > pump hall > basin > cell room > workshop > arena > landing.
 */
const brushes: RoomBrush[] = yardBrushes(true);
const brush = (min: Vec3, max: Vec3, material: WorldMaterialId, luxel?: number) => brushes.push({ min, max, material, luxel });
/** A slab or wall with openings in it. */
const cut = (min: Vec3, max: Vec3, material: WorldMaterialId, holes: Box[], luxel?: number) => {
  for (const b of carve({ min, max }, holes)) brush(b.min, b.max, material, luxel);
};
const hole = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box => ({ min: [x0, y0, z0], max: [x1, y1, z1] });
/** Thin bars across a skylight that runs along x. */
const skylightBars = (x0: number, x1: number, y: number, z0: number, z1: number) => {
  for (let x = x0 + 0.9; x < x1 - 0.3; x += 1) brush([x, y, z0], [x + 0.07, y + 0.1, z1], 'trim');
};
/** Steps going down along z, from `z0` at height `top`. */
const steps = (x0: number, x1: number, z0: number, dz: number, top: number, bottom: number, n: number, material: WorldMaterialId) => {
  const rise = (top - bottom) / (n + 1);
  for (let i = 0; i < n; i++) {
    const [a, b] = [z0 + i * dz, z0 + (i + 1) * dz];
    brush([x0, bottom, Math.min(a, b)], [x1, top - rise * (i + 1), Math.max(a, b)], material, 0.1);
  }
};

// Heights of the upper floors and the water
const MEZZ = 2.4;
export const SURFACE = 1.9;
const POOL = -0.8;
const LEDGE = 3;
const SUMP = -0.35;

// Vestibule behind the shutter
brush([4, -0.3, 4.5], [11, 0, 7.5], 'floor');
brush([3.7, 0, 4.5], [4, 3.4, 7.5], 'plaster');
brush([11, 0, 4.5], [11.3, 3.4, 7.5], 'plaster');
brush([3.7, 3.4, 4.5], [11.3, 3.6, 7.5], 'ceiling');
cut([0, 0, 7.5], [16, 6.2, 7.8], 'plaster', [hole(6.2, 8.4, 0, 2.5, 7, 8)]);
for (const x of [6.1, 8.4]) brush([x, 0, 7.42], [x + 0.1, 2.5, 7.88], 'trim', 0.1);
brush([6.1, 2.5, 7.42], [8.5, 2.6, 7.88], 'trim', 0.1);

// Pump hall
brush([0, -0.3, 7.5], [12.3, 0, 18], 'floor');
brush([-0.4, 0, 7.5], [0, 6.2, 18], 'brick');
brush([-0.4, 0, 18], [16.5, 6.2, 18.4], 'brick');
cut([16, 0, 7.5], [16.5, 6.2, 18.4], 'brick', [hole(15, 17, MEZZ, 4.6, 10.8, 12.2)]);
const hallLights = [hole(1.5, 6.5, 6, 7, 9.4, 11), hole(1.5, 6.5, 6, 7, 14.6, 16.2), hole(8.5, 13.5, 6, 7, 12, 13.6)];
cut([-0.4, 6.2, 7.5], [16.5, 6.5, 18.4], 'ceiling', hallLights);
for (const h of hallLights) skylightBars(h.min[0], h.max[0], 6.3, h.min[2], h.max[2]);
for (const z of [8.7, 11.4, 14.1, 16.8]) brush([0, 5.75, z - 0.12], [16, 6.2, z + 0.12], 'trim');
for (const x of [3.8, 11.6]) for (const z of [8.7, 16.8]) brush([x, 0, z - 0.15], [x + 0.3, 5.75, z + 0.15], 'trim');
brush([0, 0, 17.94], [16, 0.9, 18], 'concrete');
brush([0, 0, 7.8], [0.06, 0.9, 17.94], 'concrete');
// Mezzanine: a solid concrete block with a steel lip
brush([12, 0, 7.8], [16, MEZZ - 0.06, 18], 'concrete');
brush([12, MEZZ - 0.06, 7.8], [16, MEZZ, 18], 'plate');
brush([11.94, MEZZ - 0.22, 7.8], [12, MEZZ, 18], 'trim');
for (const [z0, z1] of [[7.8, 10.6], [13.5, 18]]) {
  for (const y of [0.5, 0.95]) brush([12.05, MEZZ + y, z0], [12.1, MEZZ + y + 0.05, z1], 'trim');
  for (let z = z0; z <= z1; z += 1.4) brush([12.05, MEZZ, z], [12.1, MEZZ + 0.95, z + 0.05], 'trim');
}
// Trestles under the seesaw
for (const z of [10.94, 12.91]) brush([8.45, 0, z], [8.75, 1.25, z + 0.15], 'trim', 0.1);
// Old pump plinths
brush([1.2, 0, 13.2], [3.6, 0.55, 15.4], 'concrete', 0.1);
brush([1.6, 0.55, 13.6], [3.2, 1.7, 15], 'plate', 0.1);
brush([2.1, 1.7, 14], [2.7, 5.75, 14.6], 'trim', 0.1);

// Flooded basin. A low gallery runs along the near side, the pool fills the rest.
brush([16.5, POOL - 0.3, 10.4], [25, MEZZ, 12.5], 'concrete');
brush([25, POOL, 10.4], [30.4, 7, 12.5], 'concrete');
brush([16, 0, 9.9], [30.8, 7, 10.4], 'brick');
brush([16.5, 4.6, 10.4], [25, 7, 12.5], 'concrete');
brush([16.5, POOL - 0.3, 12.5], [26.9, POOL, 19.6], 'concrete');
cut([16, POOL, 12.5], [16.5, 7, 20], 'brick', []);
brush([16.5, POOL, 19.6], [30.8, 7, 20], 'brick');
brush([26.9, POOL, 12.5], [30.4, LEDGE, 19.6], 'concrete');
brush([26.84, LEDGE - 0.16, 12.5], [26.9, LEDGE, 19.6], 'trim');
const poolLights = [hole(18, 26, 6.5, 8, 14.2, 16), hole(18, 26, 6.5, 8, 17.2, 19)];
cut([16, 7, 9.9], [30.8, 7.3, 20], 'ceiling', poolLights);
for (const h of poolLights) skylightBars(h.min[0], h.max[0], 7.1, h.min[2], h.max[2]);
steps(16.5, 18.4, 12.5, 0.4, MEZZ, POOL, 8, 'concrete');
// Rest posts and guide rails for the lift
for (const x of [23.6, 26.62]) for (const z of [12.6, 15.22]) brush([x, POOL, z], [x + 0.18, SURFACE - 0.74, z + 0.18], 'trim');
for (const z of [12.52, 15.44]) brush([26.72, SURFACE - 0.8, z], [26.84, LEDGE + 1.1, z + 0.08], 'trim');
brush([16.5, MEZZ, 12.44], [16.56, MEZZ + 1, 12.5], 'trim');
for (const y of [0.5, 0.95]) brush([18.4, MEZZ + y, 12.42], [23.2, MEZZ + y + 0.05, 12.47], 'trim');
for (let x = 18.4; x < 23.3; x += 1.2) brush([x, MEZZ, 12.42], [x + 0.05, MEZZ + 0.95, 12.47], 'trim');
brush([16.6, 6.2, 19.3], [30.4, 6.5, 19.6], 'trim');

// Cell room
cut([30.4, POOL, 8.5], [30.8, 7, 20.9], 'plaster', [hole(30, 31, LEDGE, 5.2, 15, 16.5)]);
const pit = hole(35, 41, -3, 1, 12.5, 18.5);
cut([30.8, -0.3, 9], [44, 0, 20.5], 'floor', [pit]);
brush([30.8, 0, 20.5], [44.4, 7, 20.9], 'plaster');
brush([44, 0, 8.5], [44.4, 7, 20.5], 'plaster');
const gate = hole(37, 38.8, 0, 2.5, 8, 9.5);
cut([30.8, 0, 8.5], [44, 7, 9], 'plaster', [gate]);
const cellLight = hole(35, 41, 6.5, 8, 14.5, 16.5);
cut([30.4, 7, 8.5], [44.4, 7.3, 20.9], 'ceiling', [cellLight]);
skylightBars(35, 41, 7.1, 14.5, 16.5);
for (const z of [11.6, 19.4]) brush([30.8, 6.55, z], [44, 7, z + 0.25], 'trim');
brush([30.8, 0, 14.6], [33.2, LEDGE - 0.06, 18], 'concrete');
brush([30.8, LEDGE - 0.06, 14.6], [33.2, LEDGE, 18], 'plate');
steps(30.8, 32.6, 14.6, -0.42, LEDGE, 0, 9, 'concrete');
for (const y of [0.5, 0.95]) brush([33.1, LEDGE + y, 14.6], [33.15, LEDGE + y + 0.05, 18], 'trim');
for (let z = 14.6; z < 18; z += 1.1) brush([33.1, LEDGE, z], [33.15, LEDGE + 0.95, z + 0.05], 'trim');
// The sump
cut([34.7, -1.7, 12.2], [41.3, 0, 18.8], 'concrete', [hole(35, 41, -1.4, 1, 12.5, 18.5)]);
steps(35, 36.8, 12.5, 0.4, 0, -1.4, 4, 'concrete');
brush([34.7, 0, 12.2], [35, 0.08, 18.8], 'plate', 0.1);
brush([41, 0, 12.2], [41.3, 0.08, 18.8], 'plate', 0.1);
brush([35, 0, 18.5], [41, 0.08, 18.8], 'plate', 0.1);
// High shelf with the cell, on two brackets
brush([42.8, 3.3, 14.2], [44, 3.4, 16.8], 'plate', 0.1);
for (const z of [14.4, 16.5]) brush([43, 2.9, z], [44, 3.3, z + 0.12], 'trim', 0.1);
for (const x of [36.9, 38.8]) brush([x, 0, 8.44], [x + 0.1, 2.5, 9.06], 'trim', 0.1);
brush([36.9, 2.5, 8.44], [38.9, 2.6, 9.06], 'trim', 0.1);

// Workshop
brush([33, -0.3, 3], [44, 0, 9], 'floor');
brush([32.6, 0, 3], [33, 3.4, 8.5], 'brick');
brush([44, 0, 3.6], [44.4, 3.4, 8.5], 'brick');
brush([32.6, 3.4, 3.6], [44.4, 3.6, 8.5], 'ceiling');
for (const x of [35.6, 41.2]) brush([x, 0, 6.6], [x + 0.26, 3.4, 6.86], 'planks', 0.1);
brush([33, 3.18, 6.6], [44, 3.4, 6.86], 'planks');
brush([43.86, 0.3, 4.2], [44, 2.7, 8], 'planks', 0.1);
brush([33, 0.82, 4], [33.8, 0.9, 7.6], 'planks', 0.1);
for (const z of [4.1, 7.35]) brush([33.1, 0, z], [33.7, 0.82, z + 0.15], 'planks', 0.1);

// Arena on the quay
brushes.push({
  min: [16, -0.3, -8], max: [46, 0, 3.6], material: 'cobble',
  blend: {
    material: 'mud',
    spots: [
      { x: 18, z: -5, r: 2.2 }, { x: 24, z: -6.4, r: 3 }, { x: 31, z: 0.6, r: 3.2, k: 0.85 }, { x: 36.4, z: -5.4, r: 2.8 },
      { x: 43.6, z: -1, r: 2.6, k: 0.8 }, { x: 27, z: -2, r: 1.6, k: 0.6 },
    ],
  },
});
const arenaWall = [hole(40, 42, 0, 2.5, 2, 4), hole(34.4, 38.4, 1.3, 2.6, 2, 4)];
cut([16.4, 0.7, 3], [46.4, 6, 3.6], 'brick', arenaWall);
cut([16.4, 0, 2.92], [46.4, 0.7, 3.6], 'concrete', arenaWall);
brush([16.4, 6, 2.75], [46.4, 6.3, 3.6], 'concrete');
brush([16.4, 3.9, 2.9], [46, 4.05, 3], 'concrete');
for (const x of [21, 26.4, 31.8, 43.4]) brush([x, 0.7, 2.86], [x + 0.6, 3.9, 3], 'brick', 0.1);
brush([34.3, 1.18, 2.82], [38.5, 1.3, 3], 'concrete', 0.1);
for (let x = 35.2; x < 38.3; x += 0.8) brush([x, 1.3, 3.25], [x + 0.05, 2.6, 3.3], 'trim');
for (const x of [39.9, 42]) brush([x, 0, 2.86], [x + 0.1, 2.6, 3], 'trim', 0.1);
cut([19.6, 0, -8], [20, 4, 3], 'concrete', [hole(19, 21, 0, 2.6, -4.2, -2.2)]);
brush([19.5, 4, -8], [20.1, 4.15, 3], 'concrete');
brush([46, 0, -8], [46.4, 4.2, 3], 'corrugated');
brush([16.4, 0, -8], [46, 0.22, -7.55], 'concrete', 0.1);
for (let x = 16.6; x < 46; x += 1.92) brush([x, 0.22, -7.82], [x + 0.06, 1.1, -7.76], 'trim');
for (const y of [0.62, 1.04]) brush([16.4, y, -7.81], [46, y + 0.05, -7.77], 'trim');
// Mooring posts and pallet walls: wood for the saws, and cover
for (const [x, z] of [[24, -5.2], [29.4, -0.6], [35, -5], [41.4, -4.4]]) brush([x, 0, z], [x + 0.36, 3.2, z + 0.36], 'planks', 0.1);
brush([26.4, 0, -4.2], [28.6, 1.5, -4], 'planks', 0.1);
brush([37.6, 0, -2.2], [37.8, 1.5, 0], 'planks', 0.1);
// Concrete blocks and a loading platform
brush([31, 0, -5.4], [33, 1.1, -4.4], 'concrete', 0.1);
brush([22, 0, 0.6], [25.6, 0.9, 3], 'concrete', 0.1);
brush([21.4, 0, 1.4], [22, 0.45, 2.6], 'concrete', 0.1);
brush([22, 0.9, 0.55], [25.6, 0.95, 3], 'planks', 0.1);
// Landing: a short jetty roof at the end
brush([16.4, 2.7, -7.4], [19.6, 2.8, -4.6], 'planks', 0.1);
for (const x of [16.6, 19.2]) brush([x, 0, -7.3], [x + 0.14, 2.7, -7.16], 'planks', 0.1);

const along = (id: RoomDecal['id'], x: number, y: number, z: number, w: number, h: number, extra: Partial<RoomDecal> = {}): RoomDecal =>
  ({ id, pos: [x, y, z], dir: [0, 0, 1], size: [w, h], ...extra });
const decals: RoomDecal[] = [
  // The painted number and the step moss belong to the old closed door
  ...YARD_DECALS.filter((d) => d.id !== 'number'),
  { id: 'number', pos: [4.6, 2.5, 4], dir: [0, 0, 1], size: [0.9, 0.9] },
  // Hall
  along('leak', 3.2, 4.4, 18, 1.1, 2.6), along('leak', 9.6, 4.6, 18, 0.9, 2.2), along('grime', 6, 0.5, 17.94, 11, 1),
  { id: 'leak', pos: [0, 3.6, 12.6], dir: [-1, 0, 0], size: [1.2, 2.8] },
  { id: 'stripes', pos: [11.94, MEZZ - 0.11, 12], dir: [1, 0, 0], size: [2.6, 0.2], depth: 0.2 },
  { id: 'crack', pos: [5.2, 0, 13.4], dir: [0, -1, 0], size: [2.4, 2.4], turn: 0.7 },
  { id: 'soot', pos: [12, 1.1, 15.6], dir: [1, 0, 0], size: [1.6, 1.6] },
  { id: 'gauge', pos: [1.6, 1.1, 14.3], dir: [1, 0, 0], size: [0.3, 0.9], depth: 0.2 },
  // Basin
  along('moss', 21, SURFACE + 0.05, 19.6, 9, 0.9), along('leak', 19.4, 4.6, 19.6, 1.2, 2.8), along('leak', 28.6, 5, 19.6, 1, 2.4),
  { id: 'moss', pos: [16.5, SURFACE + 0.05, 17.4], dir: [-1, 0, 0], size: [4.2, 0.9] },
  { id: 'gauge', pos: [26.9, 2.2, 16.6], dir: [1, 0, 0], size: [0.35, 1.5], depth: 0.2 },
  { id: 'stripes', pos: [26.84, LEDGE - 0.08, 14], dir: [1, 0, 0], size: [2.8, 0.15], depth: 0.2 },
  // Cell room
  along('leak', 34, 4.6, 20.5, 1.1, 2.6), along('leak', 41.5, 5, 20.5, 1.3, 2.6), along('grime', 37.4, 0.45, 20.5, 13, 0.9),
  { id: 'leak', pos: [44, 5.2, 12], dir: [1, 0, 0], size: [1.2, 2.6] },
  { id: 'crack', pos: [44, 2.2, 18.6], dir: [1, 0, 0], size: [2, 2], turn: 0.4 },
  { id: 'stripes', pos: [42.8, 3.35, 15.5], dir: [1, 0, 0], size: [2.6, 0.1], depth: 0.2 },
  // Arena
  along('leak', 23.6, 2.8, 3, 1, 2.4), along('leak', 29.6, 2.9, 3, 0.9, 2.2), along('leak', 45, 2.7, 3, 0.8, 2.4),
  along('grime', 30, 0.4, 2.92, 8, 0.8), along('stripes', 23.8, 0.78, 0.6, 3.4, 0.24, { depth: 0.2 }),
  { id: 'soot', pos: [33.4, 0, -1.6], dir: [0, -1, 0], size: [2.6, 2.6], turn: 1 },
  { id: 'soot', pos: [40.6, 0, -6], dir: [0, -1, 0], size: [2, 2], turn: 2 },
  { id: 'crack', pos: [28.4, 0, 1.2], dir: [0, -1, 0], size: [2.2, 2.2], turn: 0.4 },
  { id: 'crack', pos: [20, 2, -6.4], dir: [-1, 0, 0], size: [1.8, 1.8], turn: 1.3 },
  { id: 'leak', pos: [20, 2.7, 0.8], dir: [-1, 0, 0], size: [1.1, 2.2] },
  { id: 'moss', pos: [30, 0.11, -7.6], dir: [0, -1, 0.7], size: [4, 1.4], depth: 1 },
  { id: 'moss', pos: [41, 0, 2.5], dir: [0, -1, 0], size: [3.2, 1.2] },
];

const level: LevelData = {
  water: [
    { min: [16.5, POOL, 12.5], max: [26.9, SURFACE, 19.6] },
    { min: [35, -1.4, 12.5], max: [41, SUMP, 18.5] },
  ],
  rigs: [
    { kind: 'seesaw', pos: [8.6, 1.1, 12], tilt: 0.3576 },
    { kind: 'lift', pos: [25.2, SURFACE - 0.35, 14] },
  ],
  doors: [
    { id: 'shutter', min: [6.4, 0, 4.12], max: [8.2, 2.7, 4.3], material: 'corrugated', slide: [0, 2.55, 0], front: [0, 0, -1], time: 2.4, section: 0 },
    { id: 'cellGate', min: [37, 0, 8.65], max: [38.8, 2.5, 8.85], material: 'plate', slide: [0, 2.4, 0], front: [0, 0, 1], time: 2, section: 3 },
    { id: 'arenaGate', min: [40, 0, 3.2], max: [42, 2.5, 3.4], material: 'corrugated', slide: [0, 2.4, 0], front: [0, 0, 1], time: 1.2, section: 4 },
    { id: 'landingGate', min: [19.7, 0, -4.2], max: [19.9, 2.6, -2.2], material: 'plate', slide: [0, 0, 2.05], front: [1, 0, 0], time: 2.2, section: 5 },
  ],
  plates: [{ pos: [15.92, 2.2, -4.9], facing: [-1, 0, 0], opens: 'shutter', section: 0 }],
  sockets: [{ pos: [35.7, 1.3, 9.32], facing: [0, 0, 1], opens: 'cellGate', section: 3 }],
  checkpoints: [
    { name: 'Canal yard', min: [0, 0, -8], max: [16, 4, 4], spawn: [2.4, 0.02, -5.8], yaw: -2.2 },
    { name: 'Pump hall', min: [4, 0, 7.9], max: [11, 4, 10], spawn: [7.3, 0.02, 8.7], yaw: Math.PI },
    { name: 'Flooded basin', min: [16.5, MEZZ, 10.4], max: [25, 5, 12.5], spawn: [17.4, MEZZ + 0.02, 11.4], yaw: -2 },
    { name: 'Cell room', min: [30.8, LEDGE, 14.6], max: [33.2, 6, 18], spawn: [31.8, LEDGE + 0.02, 16.6], yaw: -Math.PI / 2 },
    { name: 'Workshop', min: [36, 0, 7], max: [40, 3, 8.4], spawn: [37.9, 0.02, 7.9], yaw: 0 },
    { name: 'Quay', min: [40, 0, 2.6], max: [42, 3, 4], spawn: [41, 0.02, 4.7], yaw: 0 },
  ],
  encounters: [
    {
      trigger: { min: [33, 0, 3.6], max: [44, 3.4, 8.3] }, bounds: { min: [33, 0.4, 3.6], max: [43.9, 3.4, 8.5] },
      opens: 'arenaGate', section: 4, waves: [[[34.6, 2.3, 5]]],
    },
    {
      trigger: { min: [20, 0, -8], max: [46, 5, 2.2] }, bounds: { min: [20, 0.6, -7.6], max: [46, 5, 2.8] },
      closes: 'arenaGate', opens: 'landingGate', section: 5,
      waves: [
        [[30, 5.5, -5], [24, 5.5, -1]],
        [[22, 5.5, -6], [32, 6, 0], [44.5, 5.5, -6]],
        [[21.5, 6, -3], [27, 5.5, -6], [33, 6, 0], [38.5, 5.5, -6], [44.5, 6, 0]],
      ],
    },
  ],
  hints: [
    { min: [0, 0, -8], max: [16, 5, 4], done: 'grab', text: 'Hold the right mouse button on an object to pull it in and carry it' },
    { min: [0, 0, -8], max: [16, 5, 4], after: 'grab', done: 'launch', text: 'Left mouse launches what you carry. Right mouse drops it' },
    { min: [0, 0, -8], max: [16, 5, 4], after: 'launch', done: 'plate', text: 'Hit the round strike plate by the loading dock to open the shutter' },
    { min: [4, 0, 4], max: [11, 3, 8], done: 'punt', text: 'Left mouse with empty hands punches whatever is in front of you' },
    { min: [0, 0, 7.8], max: [12, 5, 18], text: 'The plank tips under your weight. Something heavy on the low end would hold it' },
    { min: [16.5, -2, 10.4], max: [26.9, 7, 19.6], text: 'The lift deck is too low. Empty drums float, even with a load on top. Space swims up, C dives' },
    { min: [30.8, 0, 9], max: [44, 7, 20.5], done: 'grab', text: 'The gate needs power. The gun can pull the cell off the shelf from here' },
    { min: [30.8, -2, 9], max: [44, 7, 20.5], after: 'grab', done: 'socket', text: 'Carry the cell to the socket beside the gate' },
    { min: [33, 0, 3.6], max: [44, 3, 8.5], done: 'cleared', text: 'Drones break when things hit them hard. Saw blades cut right through, and stick in wood' },
    { min: [20, 0, -8], max: [46, 6, 3], after: 'fight', done: 'explode', text: 'Red drums explode on impact' },
  ],
  exit: { min: [16.4, 0, -8], max: [18.9, 4, 3] },
};

const lamp = (pos: Vec3, k: number) => ({ kind: 'point' as const, pos, color: [1.7 * k, 1.2 * k, 0.7 * k] as Vec3 });
/** Fluorescent tray hanging from a ceiling, facing down. */
const strip = (x: number, y: number, z: number, w: number, d: number, k: number) =>
  ({ kind: 'area' as const, corner: [x - w / 2, y, z - d / 2] as Vec3, edgeU: [w, 0, 0] as Vec3, edgeV: [0, 0, d] as Vec3, color: [4.4 * k, 5 * k, 4.3 * k] as Vec3 });
const out = [-1, 47] as const;

export const STATION: RoomData = {
  name: 'station',
  brushes,
  lights: [
    { kind: 'sun', dir: unit([0.55, -0.62, 0.56]), color: [1.3, 1.13, 0.86], angle: 2.5 },
    lamp([7.3, 3.05, 3.55], 1), lamp([1.3, 2.2, 0.4], 0.75),
    // Vestibule and hall
    lamp([7.3, 3, 6], 1.9), lamp([4.2, 4.2, 12.6], 4), lamp([14, 4.6, 11.5], 3), lamp([14, 4.4, 16.4], 2.2),
    strip(3.4, 5.6, 12.8, 1.5, 0.3, 7), strip(9.2, 5.6, 10.1, 1.5, 0.3, 7), strip(9.2, 5.6, 15.4, 1.5, 0.3, 7),
    // Basin
    lamp([20.5, 4.2, 11.4], 2), lamp([28.8, 5.6, 15.8], 3), lamp([19.5, 5, 18.8], 2.6),
    strip(24.9, 6.4, 13.6, 1.8, 0.3, 9.6), strip(19.6, 6.4, 16.4, 1.8, 0.3, 7.7), strip(24.9, 6.4, 17.8, 1.8, 0.3, 7.7),
    // Cell room
    lamp([32, 5.6, 16.4], 2.4), lamp([36, 3.2, 9.8], 2.4), lamp([43, 5.2, 15.5], 2.4), lamp([39.6, 4, 19.6], 2.2),
    strip(38, 6.4, 12.4, 1.8, 0.3, 8.3), strip(38, 6.4, 17.8, 1.8, 0.3, 8.3), strip(33.4, 6.4, 12.6, 1.8, 0.3, 6.4),
    // Workshop
    lamp([42.6, 2.8, 5], 2.2), lamp([34.2, 2.6, 7.6], 1.6), strip(37.2, 3.36, 5.2, 1.5, 0.25, 4.2), strip(41, 3.36, 7.6, 1.5, 0.25, 3.6),
    // Arena and landing
    lamp([41, 3.05, 2.55], 1.1), lamp([24, 3.3, 2.55], 1), lamp([18, 2.4, -6], 0.6),
  ],
  sky: { zenith: [1.65, 1.85, 1.9], horizon: [2.1, 2.27, 2.16], ground: [0.24, 0.27, 0.23] },
  air: [
    { min: [0, 0, -8], max: [46, 9, 4.6] }, { min: [4, 0, 4.4], max: [11, 3.4, 7.8] }, { min: [0, 0, 7.5], max: [16.2, 6.5, 18] },
    { min: [15.9, POOL, 10.4], max: [30.6, 7.3, 19.6] }, { min: [30.4, -1.4, 8.4], max: [44, 7.3, 20.5] }, { min: [33, 0, 3], max: [44, 3.4, 9] },
  ],
  probes: { min: [0.5, -0.45, -7.4], max: [45.5, 5.55, 19.6], step: 1 },
  cubemaps: [
    [7.5, 1.6, -2.5], [1.3, 1.5, 0.4], [7.4, 1.6, 6], [5, 2.2, 12.5], [13.8, 3.8, 13], [21.5, 3.4, 16], [28.6, 4.4, 15.8],
    [37.6, 2, 11], [38, 1, 15.5], [38.4, 1.6, 5.6], [27, 1.8, -2.6], [40, 1.8, -3], [18, 1.6, -3],
  ],
  cubeBoxes: [
    null, null, { min: [3.7, 0, 4.5], max: [11.3, 3.4, 7.5] },
    { min: [0, 0, 7.7], max: [16.1, 6.2, 18] }, { min: [0, 0, 7.7], max: [16.1, 6.2, 18] },
    { min: [16.5, SURFACE, 10.2], max: [30.4, 7, 19.6] }, { min: [16.5, SURFACE, 10.2], max: [30.4, 7, 19.6] },
    { min: [30.8, 0, 8.6], max: [44, 7, 20.5] }, { min: [30.8, 0, 8.6], max: [44, 7, 20.5] },
    { min: [33, 0, 4], max: [44, 3.4, 8.3] }, null, null, null,
  ],
  spawn: { pos: level.checkpoints[0].spawn, yaw: level.checkpoints[0].yaw },
  props: [
    // Yard
    { id: 'crate', pos: [4.6, 0.34, -3.4], yaw: 0.3 }, { id: 'smallCrate', pos: [6.2, 0.21, -4.6], yaw: 0.8 },
    { id: 'crate', pos: [1.1, 0.34, -0.7], yaw: 0.1 }, { id: 'smallCrate', pos: [1.1, 0.88, -0.7], yaw: 0.5 },
    { id: 'barrel', pos: [1, 0.45, 1.7] }, { id: 'fullBarrel', pos: [1.8, 0.45, 1.9] }, { id: 'barrel', pos: [10.6, 0.45, 2.7] },
    { id: 'tire', pos: [11.4, 0.11, 2.3] }, { id: 'pump', pos: [14.6, 1.26, -0.7], yaw: 1.2 }, { id: 'can', pos: [12.3, 0.56, 0.1] },
    { id: 'bucket', pos: [12.4, 0.61, 0.45] }, { id: 'radiator', pos: [3.1, 0.33, 3.5] },
    // Crates in the way
    { id: 'bigCrate', pos: [6.78, 0.51, 7.2], yaw: 0.04 }, { id: 'bigCrate', pos: [7.84, 0.51, 7.25], yaw: -0.05 },
    { id: 'crate', pos: [7.3, 1.35, 7.2], yaw: 0.3 },
    // Hall
    ...[[3.4, 9.6], [3.9, 9.9], [5.6, 16.9], [6.1, 17.1], [5.8, 16.4], [10.9, 9], [10.6, 16.6], [1.6, 11.8]].map(([x, z], i) =>
      ({ id: 'cinder', pos: [x, 0.11, z] as Vec3, yaw: i * 1.3 })),
    { id: 'tire', pos: [10.9, 0.11, 17.2] }, { id: 'locker', pos: [0.5, 0.86, 16.6], yaw: Math.PI / 2 }, { id: 'radiator', pos: [14.6, MEZZ + 0.33, 17.6] },
    // Basin
    { id: 'barrel', pos: [21, MEZZ + 0.45, 10.9] }, { id: 'barrel', pos: [21.8, MEZZ + 0.45, 11] },
    { id: 'barrel', pos: [20.4, SURFACE + 0.2, 16.6] }, { id: 'barrel', pos: [21.8, SURFACE + 0.2, 18.2] }, { id: 'barrel', pos: [22, SURFACE + 0.2, 15] },
    { id: 'board', pos: [19.6, SURFACE + 0.1, 18.4], yaw: 0.6 },
    // Cell room
    { id: 'cell', pos: [43.35, 3.69, 15.5] }, { id: 'pallet', pos: [42.4, 0.08, 11], yaw: 0.3 }, { id: 'crate', pos: [42.4, 0.48, 11.1], yaw: 0.5 },
    { id: 'jug', pos: [34.2, 0.23, 19.8] }, { id: 'cinder', pos: [33.9, 0.11, 10.2], yaw: 0.4 },
    // Workshop
    { id: 'saw', pos: [33.4, 0.92, 4.8] }, { id: 'saw', pos: [33.4, 0.92, 5.8] }, { id: 'saw', pos: [33.4, 0.92, 6.8] },
    { id: 'crate', pos: [42.9, 0.34, 7.6], yaw: 0.2 }, { id: 'can', pos: [33.4, 1.01, 7.3] }, { id: 'bucket', pos: [34.6, 0.16, 8] },
    // Arena
    { id: 'saw', pos: [24.2, 0.98, 1.6] }, { id: 'saw', pos: [23.4, 0.98, 2.1] }, { id: 'saw', pos: [32, 1.13, -4.9] }, { id: 'saw', pos: [44.6, 0.03, -3] },
    { id: 'saw', pos: [38.4, 0.03, -1] }, { id: 'saw', pos: [27.2, 0.03, -3.4] },
    { id: 'explosive', pos: [28.2, 0.45, 1.8] }, { id: 'explosive', pos: [29, 0.45, 2.1] }, { id: 'explosive', pos: [25.2, 0.45, -6.6] },
    { id: 'explosive', pos: [36.4, 0.45, -6.6] }, { id: 'explosive', pos: [44.8, 0.45, 1.6] }, { id: 'explosive', pos: [39, 0.45, 1.9] },
    { id: 'crate', pos: [34.4, 0.34, 0.6], yaw: 0.2 }, { id: 'crate', pos: [43.4, 0.34, -5.6], yaw: 0.6 }, { id: 'smallCrate', pos: [43.5, 0.88, -5.6], yaw: 0.1 },
    { id: 'crate', pos: [21.4, 0.34, -6.2], yaw: 0.4 }, { id: 'radiator', pos: [32.6, 0.33, 2.6] }, { id: 'cinder', pos: [31.4, 1.21, -4.8], yaw: 0.3 },
    { id: 'cinder', pos: [40.4, 0.11, -6.4], yaw: 0.9 }, { id: 'barrel', pos: [45.3, 0.45, -6.8] },
  ],
  decals,
  clips: [
    // Open air: nothing leaves over the walls or into the canal
    { min: [out[0], 0, -9], max: [out[1], 9, -8] }, { min: [out[0], 9, -9], max: [out[1], 9.5, 4.6] }, { min: [-1, 3.2, -8], max: [0, 9, 4] },
    { min: [0, 5.5, 4], max: [16.4, 9, 4.6] }, { min: [16.4, 6.3, 3], max: [out[1], 9, 3.6] }, { min: [46, 4.2, -8], max: [47, 9, 3] },
    { min: [16, 3, -8], max: [16.4, 9, 4] }, { min: [19.6, 4.15, -8], max: [20, 9, 3] },
    // Glass in the skylights and the workshop window
    ...[...hallLights, ...poolLights, cellLight].map((h) => ({ min: [h.min[0], h.min[1] < 6.4 ? 6.4 : 7.2, h.min[2]] as Vec3, max: [h.max[0], h.min[1] < 6.4 ? 6.5 : 7.3, h.max[2]] as Vec3 })),
    { min: [34.4, 1.3, 3.35], max: [38.4, 2.6, 3.4] },
  ],
  fog: { color: [0.31, 0.35, 0.325], near: 8, far: 170 },
  skyView: 0.26,
  debugExposure: 0.26,
  level,
};
