import type { XYZ, Spec } from '../physics/room.ts'

export const sectors = ['Induction', 'Counterweight', 'Float chamber', 'Switchgear', 'Spillway']
export const gates: XYZ[] = [
  [-1.35, 0, -5.91],
  [0, 2.2, -28],
  [0, 3.1, -50],
  [0, 3.1, -71],
  [0, 3.1, -97],
]
export const spawns: XYZ[] = [
  [0.8, 0, 5.45],
  [-1.35, 0, -7.75],
  [0, 2.2, -29.8],
  [0, 3.1, -51.7],
  [0, 3.1, -73.25],
]
export const pivot: XYZ = [0, 1.04, -18]
export const tilt = 0.201
export const waterline = 1.98
export const socket: XYZ = [4.35, 4.45, -70.18]
export const boards: XYZ[] = [
  [-6, 4.58, -87],
  [6, 4.58, -87],
  [0, 4.58, -93.4],
]
export const supplies: Spec[] = []
function prop(
  kind: Spec['kind'],
  mass: number,
  size: XYZ,
  x: number,
  z: number,
  y: number,
  yaw = 0,
  paint = 0,
) {
  supplies.push({ kind, mass, size, at: [x, y + size[1] / 2 + 0.005, z], yaw, paint })
}
for (const [x, z, yaw] of [
  [-4, -9, 0.32],
  [-3.72, -10.8, -0.16],
  [3, -8.5, -0.3],
  [4.2, -11.5, 0.36],
  [2.6, -13.1, -0.14],
  [-4.36, -15, 0.24],
])
  prop('brick', 32, [0.84, 0.4, 0.46], x, z, 0, yaw, 2)
for (const x of [-4, 4, -2.3, 2.3])
  prop('drum', 24, [0.88, 1.34, 0.88], x, x * x > 12 ? -31.6 : -33.4, 2.2, 0, 2)
prop('cell', 18, [0.66, 0.88, 0.55], 4.5, -53.5, 3.87)
for (const x of [-1, 1]) {
  prop('crate', 33, [1.12, 1.12, 1.12], x * 4.6, -78, 3.1, x * 0.3)
  prop('crate', 24, [1, 1, 1], x * 7.6, -90.5, 3.1, -x * 0.18)
  prop('drum', 46, [0.88, 1.34, 0.88], x * 2.76, -76.9, 3.1, 0, 3)
  prop('drum', 46, [0.88, 1.34, 0.88], x * 5.62, -85.5, 3.1, 0, 3)
  prop('case', 67, [1.28, 0.78, 0.88], x * 2.6, -90, 3.1, 0.24)
  prop('brick', 25, [0.76, 0.32, 0.4], x * 1.82, -82.4, 3.1, 0.48)
  for (let j = 0; j < 2; j++) prop('blade', 8, [1.02, 0.065, 1.02], x * (1.2 + 1.23 * j), -75.45, 3.1)
  prop('blade', 8, [1.02, 0.065, 1.02], x * 7.12, -81.85, 3.1)
}
