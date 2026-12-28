import type { PropType } from '../sim/prop';

const box = (x: number, y: number, z: number) => ({ kind: 'box' as const, half: [x, y, z] as [number, number, number] });
const cyl = (radius: number, halfHeight: number) => ({ kind: 'cylinder' as const, radius, halfHeight });

/** Sorted by mass. */
export const PROPS = {
  can: { id: 'can', name: 'Paint can', mass: 2, surface: 'metal', shape: cyl(0.09, 0.1) },
  bucket: { id: 'bucket', name: 'Bucket', mass: 3, surface: 'plastic', shape: cyl(0.15, 0.15) },
  jug: { id: 'jug', name: 'Fuel jug', mass: 4, surface: 'plastic', shape: box(0.17, 0.22, 0.09) },
  saw: { id: 'saw', name: 'Saw blade', mass: 6, surface: 'metal', shape: cyl(0.27, 0.015) },
  smallCrate: { id: 'smallCrate', name: 'Small crate', mass: 8, surface: 'wood', shape: box(0.2, 0.2, 0.2) },
  board: { id: 'board', name: 'Board', mass: 10, surface: 'wood', shape: box(0.8, 0.03, 0.13) },
  tire: { id: 'tire', name: 'Tire', mass: 15, surface: 'rubber', shape: cyl(0.33, 0.1) },
  cinder: { id: 'cinder', name: 'Cinder block', mass: 18, surface: 'concrete', shape: box(0.2, 0.1, 0.1) },
  pallet: { id: 'pallet', name: 'Pallet', mass: 20, surface: 'wood', shape: box(0.6, 0.07, 0.5) },
  crate: { id: 'crate', name: 'Crate', mass: 25, surface: 'wood', shape: box(0.33, 0.33, 0.33) },
  barrel: { id: 'barrel', name: 'Empty drum', mass: 35, surface: 'metal', shape: cyl(0.29, 0.44) },
  radiator: { id: 'radiator', name: 'Radiator', mass: 60, surface: 'metal', shape: box(0.5, 0.32, 0.08) },
  bigCrate: { id: 'bigCrate', name: 'Large crate', mass: 80, surface: 'wood', shape: box(0.5, 0.5, 0.5) },
  fullBarrel: { id: 'fullBarrel', name: 'Full drum', mass: 120, surface: 'metal', shape: cyl(0.29, 0.44) },
  locker: { id: 'locker', name: 'Locker', mass: 160, surface: 'metal', shape: box(0.3, 0.85, 0.25) },
  pump: { id: 'pump', name: 'Pump housing', mass: 200, surface: 'metal', shape: box(0.42, 0.3, 0.3) },
  weight: { id: 'weight', name: 'Counterweight', mass: 250, surface: 'concrete', shape: box(0.35, 0.35, 0.35) },
} satisfies Record<string, PropType>;

export type PropId = keyof typeof PROPS;
