import type { PropType } from '../sim/prop';

const box = (x: number, y: number, z: number) => ({ kind: 'box' as const, half: [x, y, z] as [number, number, number] });
const cyl = (radius: number, halfHeight: number) => ({ kind: 'cylinder' as const, radius, halfHeight });

/** Sorted by mass. */
export const PROPS = {
  can: { id: 'can', name: 'Paint can', mass: 2, surface: 'metal', shape: cyl(0.09, 0.1) },
  bucket: { id: 'bucket', name: 'Bucket', mass: 3, surface: 'plastic', shape: cyl(0.15, 0.15) },
  jug: { id: 'jug', name: 'Fuel jug', mass: 4, surface: 'plastic', shape: box(0.17, 0.22, 0.09) },
  saw: { id: 'saw', name: 'Saw blade', mass: 6, surface: 'metal', shape: cyl(0.27, 0.015), blade: true, volume: 0.0008 },
  smallCrate: { id: 'smallCrate', name: 'Small crate', mass: 8, surface: 'wood', shape: box(0.2, 0.2, 0.2) },
  board: { id: 'board', name: 'Board', mass: 10, surface: 'wood', shape: box(0.8, 0.03, 0.13) },
  drone: { id: 'drone', name: 'Drone', mass: 12, surface: 'metal', shape: cyl(0.27, 0.15), volume: 0.008, puntable: true },
  tire: { id: 'tire', name: 'Tire', mass: 15, surface: 'rubber', shape: cyl(0.33, 0.1) },
  cinder: { id: 'cinder', name: 'Cinder block', mass: 18, surface: 'concrete', shape: box(0.2, 0.1, 0.1), volume: 0.007 },
  pallet: { id: 'pallet', name: 'Pallet', mass: 20, surface: 'wood', shape: box(0.6, 0.07, 0.5) },
  crate: { id: 'crate', name: 'Crate', mass: 25, surface: 'wood', shape: box(0.33, 0.33, 0.33) },
  cell: { id: 'cell', name: 'Power cell', mass: 30, surface: 'metal', shape: cyl(0.17, 0.28) },
  barrel: { id: 'barrel', name: 'Empty drum', mass: 35, surface: 'metal', shape: cyl(0.29, 0.44) },
  explosive: { id: 'explosive', name: 'Fuel drum', mass: 40, surface: 'metal', shape: cyl(0.29, 0.44), explosive: true, respawn: 14 },
  radiator: { id: 'radiator', name: 'Radiator', mass: 60, surface: 'metal', shape: box(0.5, 0.32, 0.08), volume: 0.03 },
  bigCrate: { id: 'bigCrate', name: 'Large crate', mass: 80, surface: 'wood', shape: box(0.5, 0.5, 0.5) },
  fullBarrel: { id: 'fullBarrel', name: 'Full drum', mass: 120, surface: 'metal', shape: cyl(0.29, 0.44) },
  locker: { id: 'locker', name: 'Locker', mass: 160, surface: 'metal', shape: box(0.3, 0.85, 0.25), volume: 0.05 },
  pump: { id: 'pump', name: 'Pump housing', mass: 200, surface: 'metal', shape: box(0.42, 0.3, 0.3), volume: 0.05 },
  weight: { id: 'weight', name: 'Counterweight', mass: 250, surface: 'concrete', shape: box(0.35, 0.35, 0.35), volume: 0.1 },
  // Moving parts of the level. Too big to grab.
  seesaw: { id: 'seesaw', name: 'Plank', mass: 45, surface: 'wood', shape: box(3, 0.05, 0.85) },
  lift: {
    id: 'lift', name: 'Lift deck', mass: 400, surface: 'metal', shape: box(1.6, 0.06, 1.4), volume: 0.05,
    extra: [
      // Skirt that keeps the drums underneath, then two steps on top
      { half: [1.6, 0.16, 0.04], at: [0, -0.22, -1.36] }, { half: [1.6, 0.16, 0.04], at: [0, -0.22, 1.36] },
      { half: [0.04, 0.16, 1.32], at: [-1.56, -0.22, 0] }, { half: [0.04, 0.16, 1.32], at: [1.56, -0.22, 0] },
      { half: [0.65, 0.14, 1.4], at: [0.95, 0.2, 0] }, { half: [0.35, 0.14, 1.4], at: [1.25, 0.48, 0] },
    ],
  },
} satisfies Record<string, PropType>;

export type PropId = keyof typeof PROPS;
