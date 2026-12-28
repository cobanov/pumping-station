import { Quaternion, Vector3 } from 'three';
import { TUNING } from '../../src/config/tuning';
import { initPhysics, RAPIER } from '../../src/sim/physics';
import type { Prop, PropShape } from '../../src/sim/prop';
import { NO_INPUT, Sim, type SimInput } from '../../src/sim/sim';

export const DEFAULTS = structuredClone(TUNING);

export async function makeSim(opts: { gravity?: boolean; floor?: boolean; random?: () => number } = {}): Promise<Sim> {
  await initPhysics();
  for (const k of Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]) Object.assign(TUNING[k], DEFAULTS[k]);
  TUNING.world.gravity = opts.gravity === false ? 0 : DEFAULTS.world.gravity;
  const sim = new Sim(opts.random ?? (() => 0.5));
  if (opts.floor !== false) box(sim, [0, -0.5, 0], [40, 0.5, 40]);
  return sim;
}

export function box(sim: Sim, pos: number[], half: number[], rot = new Quaternion()) {
  return sim.physics.addStatic(
    RAPIER.ColliderDesc.cuboid(half[0], half[1], half[2]).setTranslation(pos[0], pos[1], pos[2]).setRotation(rot),
    'concrete',
  );
}

export function crate(sim: Sim, mass: number, pos: number[], half = 0.3): Prop {
  const shape: PropShape = { kind: 'box', half: [half, half, half] };
  return sim.physics.addProp({ id: `t${mass}`, name: 'test', mass, surface: 'wood', shape }, new Vector3(...pos));
}

export function run(sim: Sim, ticks: number, input: Partial<SimInput> = {}, each?: (i: number) => void): void {
  for (let i = 0; i < ticks; i++) {
    sim.tick({ ...NO_INPUT, ...input });
    each?.(i);
  }
}

/** Player at the origin, looking along -Z. */
export function begin(sim: Sim, settle = 5): void {
  sim.start(new Vector3(0, 0.01, 0), 0);
  run(sim, settle);
}

export const speed = (p: Prop) => new Vector3().copy(p.body.linvel() as Vector3).length();
export const spin = (p: Prop) => new Vector3().copy(p.body.angvel() as Vector3).length();
