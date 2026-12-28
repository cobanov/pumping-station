import type { Vec3 } from '../shared/rnm.ts';
import type { RoomBrush, RoomData, WorldMaterialId } from '../shared/room.ts';

const brushes: RoomBrush[] = [];
const brush = (min: Vec3, max: Vec3, material: WorldMaterialId, luxel?: number) => brushes.push({ min, max, material, luxel });

const W = 9;
const D = 6.5;
const H = 3.4;
const wall = 0.3;

// Main room
brush([-wall, -0.3, -wall], [W + wall, 0, D + wall], 'floor', 0.1);
brush([-wall, H, -wall], [W + wall, H + 0.3, D + wall], 'ceiling');
brush([-wall, 0, 0], [0, H, D], 'brick', 0.1);
// Back wall: brick below, plaster above, with a rail between
brush([-wall, 0, D], [W + wall, 1.15, D + wall], 'brick', 0.1);
brush([-wall, 1.15, D], [W + wall, H, D + wall], 'plaster', 0.1);
brush([0, 1.1, D - 0.04], [W, 1.2, D], 'trim');

// Window wall: three openings from 1.0 to 2.7 m
const sill = 1.0;
const head = 2.7;
const windows = [1.2, 3.75, 6.3];
const span = 1.5;
brush([-wall, 0, -wall], [W + wall, sill, 0], 'brick', 0.1);
brush([-wall, head, -wall], [W + wall, H, 0], 'plaster');
let left = -wall;
for (const x of windows) {
  brush([left, sill, -wall], [x, head, 0], 'plaster');
  left = x + span;
  // Steel frame, one mullion and one transom
  brush([x + span / 2 - 0.03, sill, -0.2], [x + span / 2 + 0.03, head, -0.14], 'trim');
  brush([x, 2.05, -0.2], [x + span, 2.11, -0.14], 'trim');
  brush([x - 0.06, sill - 0.06, 0], [x + span + 0.06, sill, 0.1], 'ceiling', 0.1);
}
brush([left, sill, -wall], [W + wall, head, 0], 'plaster');

// Right wall with a doorway into an unlit store room
const door = [2.3, 3.7] as const;
brush([W, 0, 0], [W + wall, H, door[0]], 'plaster', 0.1);
brush([W, 0, door[1]], [W + wall, H, D], 'plaster', 0.1);
brush([W, 2.2, door[0]], [W + wall, H, door[1]], 'plaster', 0.1);
for (const z of door) brush([W - 0.03, 0, z - 0.06], [W + wall + 0.03, 2.26, z + 0.06], 'trim');
brush([W - 0.03, 2.14, door[0]], [W + wall + 0.03, 2.26, door[1]], 'trim');

const sx = W + wall;
brush([sx, -0.3, 0.8], [sx + 3, 0, 5.2], 'floor');
brush([sx, 2.5, 0.8], [sx + 3, 2.8, 5.2], 'ceiling');
brush([sx, 0, 0.8], [sx + 3, 2.5, 1.1], 'brick');
brush([sx, 0, 4.9], [sx + 3, 2.5, 5.2], 'brick');
brush([sx + 2.7, 0, 1.1], [sx + 3, 2.5, 4.9], 'brick');

// Beams, pillar, platform and steps
for (const x of [2.95, 5.75]) brush([x, H - 0.3, 0], [x + 0.25, H, D], 'ceiling');
brush([5.63, 0, 3.4], [6.12, H - 0.3, 3.89], 'ceiling', 0.1);
brush([5.6, 0, 3.37], [6.15, 0.12, 3.92], 'trim');
brush([6.6, 0, 4.6], [W, 0.44, D], 'planks', 0.1);
brush([6.2, 0, 4.9], [6.6, 0.22, 6.1], 'planks', 0.1);
brush([0, 0, 4.7], [1.5, 0.75, D], 'plate', 0.1);

// Skirting
brush([0, 0, 0], [0.05, 0.14, 4.7], 'trim');
brush([0.05, 0, 0], [W, 0.14, 0.05], 'trim');
brush([1.5, 0, D - 0.05], [6.2, 0.14, D], 'trim');

const elevation = (30 * Math.PI) / 180;
const heading = 0.35;

export const LIGHTING_ROOM: RoomData = {
  name: 'lighting',
  brushes,
  lights: [
    // Direction the light travels: in through the windows, late in the day
    {
      kind: 'sun',
      dir: [Math.sin(heading) * Math.cos(elevation), -Math.sin(elevation), Math.cos(heading) * Math.cos(elevation)],
      color: [4.5, 3.85, 2.9],
      angle: 1.6,
    },
    { kind: 'point', pos: [8.3, 2.45, 5.75], color: [2.6, 1.68, 0.86] },
    { kind: 'point', pos: [0.6, 2.45, 5.6], color: [2.2, 1.42, 0.73] },
    { kind: 'area', corner: [3.5, 3.05, 4.3], edgeU: [1.3, 0, 0], edgeV: [0, 0, 0.22], color: [8, 8.7, 7.8] },
  ],
  sky: { zenith: [6, 6.6, 6.8], horizon: [8.2, 8.7, 8.3], ground: [1.4, 1.5, 1.3] },
  air: [
    { min: [-wall, 0, -wall], max: [sx, H, D] },
    { min: [sx, 0, 1.1], max: [sx + 2.7, 2.5, 4.9] },
  ],
  probes: { min: [0.4, 0.3, 0.4], max: [11.9, 3.1, 6.1], step: 0.7 },
  cubemaps: [[2.2, 1.6, 3], [7.4, 1.6, 2.6], [10.6, 1.4, 3]],
  spawn: { pos: [1.9, 0.01, 4.2], yaw: -1.05 },
  props: [
    { id: 'crate', pos: [4.4, 0.34, 2.4], yaw: 0.4 },
    { id: 'smallCrate', pos: [4.45, 0.88, 2.4], yaw: 0.1 },
    { id: 'barrel', pos: [7.9, 0.45, 1.1] },
    { id: 'fullBarrel', pos: [8.35, 0.45, 1.75] },
    { id: 'can', pos: [0.55, 0.86, 5.1] },
    { id: 'saw', pos: [0.95, 0.77, 5.7] },
    { id: 'cinder', pos: [3.1, 0.11, 4.9], yaw: 0.8 },
    { id: 'cinder', pos: [3.6, 0.11, 5.3], yaw: 1.7 },
    { id: 'radiator', pos: [2.2, 0.33, 6.25] },
    { id: 'tire', pos: [6.9, 0.11, 2.9] },
    { id: 'pump', pos: [7.7, 0.75, 5.6], yaw: 0.3 },
    { id: 'crate', pos: [10.9, 0.34, 4.2], yaw: 0.2 },
  ],
  decals: [
    { id: 'leak', pos: [4.4, 2.3, 6.5], dir: [0, 0, 1], size: [0.9, 2.1] },
    { id: 'leak', pos: [0, 2.2, 2.6], dir: [-1, 0, 0], size: [1.1, 2.3] },
    { id: 'crack', pos: [7.4, 2.2, 6.5], dir: [0, 0, 1], size: [1.3, 1.3], turn: 0.4 },
    { id: 'grime', pos: [4.6, 0.35, 6.5], dir: [0, 0, 1], size: [3.4, 0.7] },
    { id: 'grime', pos: [0, 0.35, 2.3], dir: [-1, 0, 0], size: [4.6, 0.7] },
    { id: 'soot', pos: [8.45, 2.9, 6.5], dir: [0, 0, 1], size: [1.2, 1.2] },
    { id: 'number', pos: [9, 1.75, 4.6], dir: [1, 0, 0], size: [0.7, 0.7] },
    { id: 'stripes', pos: [7.6, 0.22, 4.6], dir: [0, 0, 1], size: [2.4, 0.3], depth: 0.2 },
    { id: 'moss', pos: [2.4, 0, 0.5], dir: [0, -1, 0], size: [1.8, 1.1] },
  ],
  fog: { color: [0.31, 0.35, 0.325], near: 8, far: 170 },
  skyView: 0.067,
};
