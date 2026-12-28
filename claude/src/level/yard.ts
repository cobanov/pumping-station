import type { Vec3 } from '../shared/rnm.ts';
import type { RoomBrush, RoomData, RoomDecal, WorldMaterialId } from '../shared/room.ts';

/** Milestone 3 test room: a walled quay outside the pumping station, open to the canal along z = -8. */
const W = 16;
const QUAY = -8;
const FRONT = 4;

/** The full level starts in the same yard, with an open doorway instead of the painted door and its steps. */
export function yardBrushes(doorway: boolean): RoomBrush[] {
  const brushes: RoomBrush[] = [];
  const brush = (min: Vec3, max: Vec3, material: WorldMaterialId, luxel?: number) => brushes.push({ min, max, material, luxel });

  brushes.push({
    min: [0, -0.3, QUAY], max: [W, 0, FRONT + 0.5], material: 'cobble',
    blend: {
      material: 'mud',
      spots: [
        { x: 2.2, z: -4.6, r: 3.4 }, { x: 5.2, z: -6.4, r: 2.4 }, { x: 0.6, z: 0.4, r: 2.2 },
        { x: 9.4, z: -2.6, r: 2.1, k: 0.75 }, { x: 14.6, z: -6.8, r: 2.6 }, { x: 11.6, z: -5.2, r: 1.2, k: 0.6 },
      ],
    },
  });

  // Pump house front: concrete plinth, brick, cornice
  const door = [6.4, 8.2] as const;
  const front = (x0: number, x1: number) => {
    brush([x0, 0, FRONT - 0.08], [x1, 0.7, FRONT + 0.5], 'concrete');
    brush([x0, 0.7, FRONT], [x1, 5.2, FRONT + 0.5], 'brick');
  };
  front(0, door[0]);
  front(door[1], W);
  brush([door[0], 2.9, FRONT], [door[1], 5.2, FRONT + 0.5], 'brick');
  if (!doorway) brush([door[0], 0, FRONT + 0.35], [door[1], 2.9, FRONT + 0.5], 'trim', 0.1);
  brush([door[0], 2.7, FRONT - 0.06], [door[1], 2.9, FRONT + 0.36], 'concrete', 0.1);
  brush([0, 5.2, FRONT - 0.25], [W, 5.5, FRONT + 0.5], 'concrete');
  brush([0, 3.5, FRONT - 0.1], [W, 3.65, FRONT], 'concrete');
  // Brick piers and window sills
  for (const x of [0.4, 5.2, 9, 15]) brush([x, 0.7, FRONT - 0.14], [x + 0.6, 3.5, FRONT], 'brick', 0.1);
  for (const x of [2.1, 11.2]) {
    brush([x, 1.5, FRONT - 0.03], [x + 1.9, 3.1, FRONT], 'planks', 0.1);
    brush([x - 0.1, 1.38, FRONT - 0.18], [x + 2, 1.5, FRONT], 'concrete', 0.1);
    for (const y of [1.5, 2.28, 3.04]) brush([x, y, FRONT - 0.07], [x + 1.9, y + 0.06, FRONT - 0.03], 'trim');
    for (const dx of [0, 0.62, 1.24, 1.84]) brush([x + dx, 1.56, FRONT - 0.07], [x + dx + 0.06, 3.04, FRONT - 0.03], 'trim');
  }
  // Steps to the door
  if (!doorway) {
    brush([5.9, 0, 2.8], [8.7, 0.18, FRONT - 0.08], 'concrete', 0.1);
    brush([6.2, 0.18, 3.2], [8.4, 0.36, FRONT - 0.08], 'concrete', 0.1);
  }

  // Corrugated lean-to along the left wall
  brush([-0.4, 0, QUAY], [0, 3.2, FRONT], 'corrugated');
  brush([0, 2.5, -1.6], [2.6, 2.62, 2.4], 'corrugated', 0.1);
  for (const z of [-1.5, 2.2]) brush([2.4, 0, z], [2.54, 2.5, z + 0.14], 'planks', 0.1);
  brush([2.36, 2.36, -1.6], [2.58, 2.5, 2.4], 'planks', 0.1);

  // Loading dock on the right, with a tread plate lip
  brush([W, 0, QUAY], [W + 0.4, 3, FRONT], 'concrete');
  brush([12.6, 0, -2.6], [W, 0.9, 0.9], 'concrete', 0.1);
  brush([12.45, 0.9, -2.6], [13.1, 0.95, 0.9], 'plate', 0.1);
  brush([13.1, 0.9, -2.6], [W, 0.95, 0.9], 'planks', 0.1);
  brush([12.0, 0, -0.4], [12.6, 0.45, 0.7], 'concrete', 0.1);

  // Pipe run along the front
  brush([9.6, 3.05, FRONT - 0.3], [W, 3.25, FRONT - 0.1], 'trim', 0.1);
  brush([9.6, 0, FRONT - 0.3], [9.8, 3.05, FRONT - 0.1], 'trim', 0.1);

  // Quay edge and railing
  brush([0, 0, QUAY], [W, 0.22, QUAY + 0.45], 'concrete', 0.1);
  for (let x = 0.3; x < W; x += 1.92) brush([x, 0.22, QUAY + 0.18], [x + 0.06, 1.1, QUAY + 0.24], 'trim');
  for (const y of [0.62, 1.04]) brush([0, y, QUAY + 0.19], [W, y + 0.05, QUAY + 0.23], 'trim');
  return brushes;
}

export const YARD_DECALS: RoomDecal[] = [
  { id: 'leak', pos: [4.4, 2.5, FRONT], dir: [0, 0, 1], size: [0.9, 2.1] },
  { id: 'leak', pos: [10.4, 2.35, FRONT], dir: [0, 0, 1], size: [0.8, 2.3] },
  { id: 'leak', pos: [W, 1.9, -5.2], dir: [1, 0, 0], size: [1.3, 2.2] },
  { id: 'leak', pos: [13.6, 0.45, -2.6], dir: [0, 0, 1], size: [0.6, 0.9] },
  { id: 'grime', pos: [3.1, 0.4, FRONT - 0.08], dir: [0, 0, 1], size: [6.2, 0.8] },
  { id: 'grime', pos: [12.4, 0.4, FRONT - 0.08], dir: [0, 0, 1], size: [7.2, 0.8] },
  { id: 'grime', pos: [W, 0.45, -5.3], dir: [1, 0, 0], size: [5.4, 0.9] },
  { id: 'crack', pos: [W, 1.8, 2.4], dir: [1, 0, 0], size: [1.6, 1.6], turn: 0.5 },
  { id: 'crack', pos: [8.6, 0, -4.6], dir: [0, -1, 0], size: [2, 2], turn: 1.2 },
  { id: 'soot', pos: [0, 2, 0.4], dir: [-1, 0, 0], size: [1.3, 1.3] },
  { id: 'number', pos: [7.3, 1.75, FRONT + 0.35], dir: [0, 0, 1], size: [0.85, 0.85] },
  { id: 'stripes', pos: [14.25, 0.78, -2.6], dir: [0, 0, 1], size: [3.4, 0.24], depth: 0.2 },
  { id: 'gauge', pos: [15.2, 1.7, FRONT - 0.14], dir: [0, 0, 1], size: [0.3, 1.8], depth: 0.2 },
  { id: 'moss', pos: [4.2, 0, 3.4], dir: [0, -1, 0], size: [2.6, 1.4] },
  { id: 'moss', pos: [11.2, 0, 3.4], dir: [0, -1, 0], size: [2.8, 1.3], turn: 3.1 },
  // Tilted, so it covers the kerb's top and side and the cobbles in front
  { id: 'moss', pos: [7, 0.11, QUAY + 0.4], dir: [0, -1, 0.7], size: [3, 1.4], depth: 1 },
];

export const YARD: RoomData = {
  name: 'yard',
  brushes: yardBrushes(false),
  lights: [
    { kind: 'sun', dir: unit([0.55, -0.62, 0.56]), color: [1.3, 1.13, 0.86], angle: 2.5 },
    { kind: 'point', pos: [7.3, 3.05, 3.55], color: [1.7, 1.08, 0.52] },
    { kind: 'point', pos: [1.3, 2.2, 0.4], color: [1.3, 0.82, 0.4] },
  ],
  sky: { zenith: [1.65, 1.85, 1.9], horizon: [2.1, 2.27, 2.16], ground: [0.24, 0.27, 0.23] },
  air: [{ min: [0, 0, QUAY], max: [W, 9, FRONT + 0.36] }],
  probes: { min: [0.5, 0.35, -7.4], max: [15.5, 3.35, 3.6], step: 1 },
  cubemaps: [[7.5, 1.6, -2.5], [1.3, 1.5, 0.4], [13.5, 2, 2]],
  spawn: { pos: [9.6, 0.05, -5.6], yaw: 2.85 },
  props: [
    { id: 'crate', pos: [4.4, 0.34, 0.6], yaw: 0.3 },
    { id: 'crate', pos: [1.1, 0.34, -0.7], yaw: 0.1 },
    { id: 'smallCrate', pos: [1.1, 0.88, -0.7], yaw: 0.5 },
    { id: 'barrel', pos: [1, 0.45, 1.7] },
    { id: 'fullBarrel', pos: [1.8, 0.45, 1.9] },
    { id: 'barrel', pos: [10.6, 0.45, 2.7] },
    { id: 'tire', pos: [11.4, 0.11, 2.3] },
    { id: 'cinder', pos: [5, 0.11, -1.6], yaw: 0.6 },
    { id: 'cinder', pos: [5.5, 0.11, -2.1], yaw: 1.9 },
    { id: 'pump', pos: [14.6, 1.2, -0.7], yaw: 1.2 },
    { id: 'can', pos: [12.3, 0.56, 0.1] },
    { id: 'saw', pos: [13.8, 0.98, 0.3] },
    { id: 'radiator', pos: [3.1, 0.33, 3.5] },
  ],
  decals: YARD_DECALS,
  clips: [
    { min: [-1, 0, QUAY - 1], max: [W + 1, 8, QUAY] },
    { min: [-1, 3.2, QUAY], max: [0, 8, FRONT] },
    { min: [W, 3, QUAY], max: [W + 1, 8, FRONT] },
  ],
  fog: { color: [0.31, 0.35, 0.325], near: 8, far: 170 },
  skyView: 0.26,
  debugExposure: 0.26,
};

export function unit(v: Vec3): Vec3 {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}
