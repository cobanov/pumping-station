import { Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { TUNING } from '../../src/config/tuning';
import { carve } from '../../src/level/carve';
import { loadRoom } from '../../src/level/loadRoom';
import { PROPS, type PropId } from '../../src/level/propCatalog';
import { ROOMS } from '../../src/level/rooms';
import { Water } from '../../src/sim/water';
import type { Sim } from '../../src/sim/sim';
import { begin, box, makeSim, run } from './helpers';

const add = (sim: Sim, id: PropId, x: number, y: number, z: number) => sim.physics.addProp(PROPS[id], new Vector3(x, y, z));

describe('water', () => {
  let sim: Sim;
  beforeEach(async () => {
    sim = await makeSim();
    sim.physics.water = new Water([{ min: [5, 0, -5], max: [15, 2, 5] }]);
    begin(sim);
  });

  it('floats an empty drum and a crate, and sinks a cinder block and a full pump', () => {
    const [drum, crate, cinder, pump] = [add(sim, 'barrel', 7, 3, 0), add(sim, 'crate', 9, 3, 0), add(sim, 'cinder', 11, 3, 0), add(sim, 'pump', 13, 3, 0)];
    run(sim, 480);
    expect(drum.pos.y).toBeGreaterThan(1.6);
    expect(drum.pos.y).toBeLessThan(2.4);
    expect(crate.pos.y).toBeGreaterThan(1.6);
    expect(cinder.pos.y).toBeLessThan(0.3);
    expect(pump.pos.y).toBeLessThan(0.6);
  });

  it('splashes when something falls in, and not while it floats', () => {
    add(sim, 'crate', 9, 4, 0);
    const splashes = (ticks: number) => {
      let n = 0;
      run(sim, ticks, {}, () => (n += sim.drainEvents().filter((e) => e.type === 'splash').length));
      return n;
    };
    expect(splashes(240)).toBeGreaterThan(0);
    expect(splashes(240)).toBe(0);
  });

  it('lets the player swim up to the surface and breathe there', () => {
    sim.player.teleport(new Vector3(10, 0.05, 0), 0);
    run(sim, 180, { jump: true });
    expect(sim.player.swimming).toBe(true);
    expect(sim.player.eye().y).toBeGreaterThan(2);
    expect(sim.player.pos.y).toBeLessThan(2);
  });
});

describe('saw blades', () => {
  const thrown = (sim: Sim) => {
    const saw = add(sim, 'saw', 0, 1.5, -2);
    saw.body.setLinvel({ x: 0, y: 1, z: -25 }, true);
    return saw;
  };

  it('stick in wood and can be pulled out again', async () => {
    const sim = await makeSim();
    sim.physics.addStatic((await import('../../src/sim/physics')).RAPIER.ColliderDesc.cuboid(2, 2, 0.2).setTranslation(0, 2, -6), 'wood');
    begin(sim);
    const saw = thrown(sim);
    run(sim, 60);
    expect(saw.fixed).toBe(true);
    const at = saw.pos.clone();
    run(sim, 60);
    expect(saw.pos.distanceTo(at)).toBeLessThan(0.001);
    const d = saw.pos.clone().sub(sim.player.eye()).normalize();
    sim.player.yaw = Math.atan2(-d.x, -d.z);
    sim.player.pitch = Math.asin(d.y);
    run(sim, 60, { secondaryDown: true });
    expect(saw.fixed).toBe(false);
    expect(sim.gun.held?.prop).toBe(saw);
  });

  it('bounce off concrete', async () => {
    const sim = await makeSim();
    box(sim, [0, 2, -6], [2, 2, 0.2]);
    begin(sim);
    const saw = thrown(sim);
    run(sim, 60);
    expect(saw.fixed).toBe(false);
  });
});

describe('fuel drums', () => {
  it('set each other off, push crates, and come back later', async () => {
    const sim = await makeSim();
    begin(sim);
    const [a, b, crate] = [add(sim, 'explosive', 0, 0.45, -12), add(sim, 'explosive', 2, 0.45, -12), add(sim, 'crate', -2, 0.34, -12)];
    run(sim, 30);
    a.body.setLinvel({ x: 0, y: 14, z: 0 }, true);
    let booms = 0;
    run(sim, 180, {}, () => (booms += sim.drainEvents().filter((e) => e.type === 'explode').length));
    expect(booms).toBe(2);
    expect([a.active, b.active]).toEqual([false, false]);
    expect(crate.pos.distanceTo(crate.spawnPos)).toBeGreaterThan(0.5);
    run(sim, 60 * 15);
    expect([a.active, b.active]).toEqual([true, true]);
    expect(a.pos.distanceTo(a.spawnPos)).toBeLessThan(0.1);
  });

  it('hurt a player who stands too close, but not through a wall', async () => {
    const health = async (wall: boolean) => {
      const sim = await makeSim();
      if (wall) box(sim, [0, 1.5, -1.2], [2, 1.5, 0.15]);
      begin(sim);
      const d = add(sim, 'explosive', 0, 2.5, -2.4);
      d.body.setLinvel({ x: 0, y: -12, z: 0 }, true);
      run(sim, 40);
      expect(d.active).toBe(false);
      return sim.health;
    };
    expect(await health(false)).toBeLessThan(80);
    expect(await health(true)).toBe(TUNING.player.health);
  });
});

describe('station', () => {
  it('carries the player up to the ledge only with three drums under the deck', async () => {
    const height = async (n: number) => {
      const sim = await makeSim({ floor: false });
      loadRoom(sim, ROOMS.station);
      sim.restart(2);
      const lift = sim.physics.props.find((p) => p.type.id === 'lift')!;
      const drums = sim.physics.props.filter((p) => p.type.id === 'barrel').slice(0, n);
      drums.forEach((d, i) => d.place(lift.pos.clone().add(new Vector3([-0.8, 0.8, 0][i], -0.62, [-0.6, -0.6, 0.6][i])), d.rot.clone().identity()));
      run(sim, 400);
      // The step is 0.62 m above the middle of the deck
      sim.player.teleport(lift.pos.clone().add(new Vector3(1.25, 0.7, 0)), 0);
      run(sim, 200);
      return sim.player.pos.y;
    };
    const [none, one, two, three] = [await height(0), await height(1), await height(2), await height(3)];
    // The ledge is at 3 m. A jump rises 0.54 m, and 0.46 m can be stepped up
    for (const h of [none, one, two]) expect(h).toBeLessThan(3 - 0.54);
    expect(three).toBeGreaterThan(3 - 0.46);
  });

  it('puts every prop and door back at a checkpoint', async () => {
    const sim = await makeSim({ floor: false });
    loadRoom(sim, ROOMS.station);
    for (const c of [0, 3, 5, 2]) {
      sim.restart(c);
      for (const p of sim.physics.props) if (p.active) p.body.applyImpulse({ x: p.mass * 3, y: p.mass * 4, z: 0 }, true);
      run(sim, 40);
      sim.restart(c);
      expect(sim.level!.checkpoint).toBe(c);
      expect(sim.health).toBe(TUNING.player.health);
      for (const p of sim.physics.props) if (p.active && !p.type.id.match(/seesaw|cell/)) expect(p.pos.distanceTo(p.spawnPos), `${p.type.id} at ${c}`).toBeLessThan(0.01);
    }
  });
});

describe('carve', () => {
  it('leaves the wall minus the holes, with no overlaps', () => {
    const holes = [{ min: [2, 0, -1], max: [3, 2, 1] }, { min: [5, 1, -1], max: [7, 2, 1] }] as Parameters<typeof carve>[1];
    const parts = carve({ min: [0, 0, 0], max: [10, 3, 0.5] }, holes);
    const volume = parts.reduce((v, b) => v + [0, 1, 2].reduce((k, i) => k * (b.max[i] - b.min[i]), 1), 0);
    expect(volume).toBeCloseTo((30 - 2 - 2) * 0.5, 6);
    for (const [i, a] of parts.entries()) for (const b of parts.slice(i + 1)) {
      expect([0, 1, 2].every((k) => a.min[k] < b.max[k] - 1e-9 && b.min[k] < a.max[k] - 1e-9)).toBe(false);
    }
  });
});
