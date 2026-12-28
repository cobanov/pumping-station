import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { launchSpeed } from '../../src/sim/gravityGun';
import type { Prop } from '../../src/sim/prop';
import type { Sim } from '../../src/sim/sim';
import { begin, box, crate, makeSim, run, speed, spin } from './helpers';

const EYE = 1.63;

async function holding(mass: number, opts: Parameters<typeof makeSim>[0] = {}, dist = 2) {
  const sim = await makeSim(opts);
  const prop = crate(sim, mass, [0, EYE, -dist]);
  prop.body.setGravityScale(0, true);
  begin(sim, 2);
  run(sim, 1, { secondaryDown: true, secondaryPressed: true });
  prop.body.setGravityScale(0, true);
  expect(sim.gun.held?.prop).toBe(prop);
  run(sim, 40);
  expect(sim.gun.held?.prop).toBe(prop);
  return { sim, prop };
}

/** The eye rests a few millimeters above nominal height, and any downward aim triggers the hop. */
function levelWithEye(sim: Sim, prop: Prop): void {
  prop.body.setTranslation(sim.player.eye().setZ(prop.pos.z), true);
  run(sim, 1);
}

const grabs = (sim: Sim) => sim.drainEvents().map((e) => e.type);

describe('launch', () => {
  it.each([[20, 38.1], [250, 33.7]])('%i kg leaves at %f m/s', async (mass, want) => {
    const { sim, prop } = await holding(mass, { gravity: false });
    run(sim, 1, { primaryPressed: true });
    expect(speed(prop)).toBeCloseTo(want, 1);
    expect(prop.body.linvel().z).toBeCloseTo(-want, 1);
    expect(prop.body.mass()).toBeCloseTo(mass, 2);
    expect(prop.body.isCcdEnabled()).toBe(true);
  });

  it('follows the smoothstep to 600 kg', () => {
    expect(launchSpeed(100)).toBeCloseTo(38.1, 5);
    expect(launchSpeed(350)).toBeCloseTo((38.1 + 17.8) / 2, 5);
    expect(launchSpeed(600)).toBeCloseTo(17.8, 5);
  });

  it('spins at most 600 deg/s per axis', async () => {
    const { sim, prop } = await holding(20, { gravity: false, random: () => 1 });
    run(sim, 1, { primaryPressed: true });
    const max = (600 * Math.PI) / 180;
    expect(spin(prop)).toBeLessThanOrEqual(max * Math.sqrt(3) + 0.01);
    expect(spin(prop)).toBeGreaterThan(max);
  });

  it.each([0, 0.5, 1])('a 5 kg prop never passes a 0.1 m wall (spin %f)', async (r) => {
    for (const dist of [2.6, 3.1, 4, 5.3, 7.77, 12.5]) {
      const sim = await makeSim({ random: () => r });
      box(sim, [0, 3, -dist], [6, 3, 0.05]);
      const prop = crate(sim, 5, [0, EYE, -1.7], 0.15);
      begin(sim, 0);
      run(sim, 1, { secondaryDown: true, secondaryPressed: true });
      run(sim, 20);
      expect(sim.gun.held?.prop).toBe(prop);
      run(sim, 1, { primaryPressed: true });
      run(sim, 120, {}, () => expect(prop.pos.z).toBeGreaterThan(-dist));
    }
  });
});

describe('punt', () => {
  it.each([[20, 34.3], [250, 16.8]])('%i kg leaves at %f m/s', async (mass, want) => {
    const sim = await makeSim({ gravity: false });
    const prop = crate(sim, mass, [0, EYE, -3]);
    begin(sim, 40);
    levelWithEye(sim, prop);
    run(sim, 1, { primaryPressed: true });
    expect(speed(prop)).toBeCloseTo(want, 1);
    expect(spin(prop)).toBeLessThan(0.05);
    expect(prop.body.isCcdEnabled()).toBe(true);
  });

  it('spins the prop when hit off center', async () => {
    const sim = await makeSim({ gravity: false });
    const prop = crate(sim, 20, [0.2, EYE, -3]);
    begin(sim, 2);
    run(sim, 1, { primaryPressed: true });
    expect(spin(prop)).toBeGreaterThan(2);
  });

  it('hops the prop up when aiming down', async () => {
    const sim = await makeSim();
    const prop = crate(sim, 20, [0, 0.31, -2]);
    begin(sim, 10);
    sim.player.pitch = -0.6;
    run(sim, 1, { primaryPressed: true });
    expect(prop.body.linvel().y).toBeGreaterThan(5);
    expect(prop.body.linvel().z).toBeLessThan(-5);
  });

  it('has a 0.5 s cooldown and a dry fire', async () => {
    const sim = await makeSim();
    crate(sim, 20, [0, EYE, -3]);
    begin(sim, 0);
    run(sim, 1, { primaryPressed: true });
    run(sim, 25, { primaryPressed: true });
    expect(grabs(sim).filter((t) => t === 'dry' || t === 'punt')).toEqual(['punt']);
    run(sim, 8, { primaryPressed: true });
    expect(grabs(sim)).toContain('dry');
  });
});

describe('grab and pull', () => {
  it('grabs in range, pulls out of range, ignores over 250 kg', async () => {
    for (const [mass, dist, want] of [[20, 6, 'grab'], [20, 12, 'pull'], [251, 4, 'dry'], [250, 4, 'grab'], [20, 27, 'dry']] as const) {
      const sim = await makeSim({ gravity: false });
      crate(sim, mass, [0, EYE, -dist]);
      begin(sim, 1);
      grabs(sim);
      run(sim, 1, { secondaryDown: true, secondaryPressed: true });
      expect(grabs(sim), `${mass} kg at ${dist} m`).toContain(want);
    }
  });

  it('pulls with the right impulse every 0.1 s', async () => {
    const sim = await makeSim({ gravity: false });
    const prop = crate(sim, 20, [0, EYE, -15]);
    begin(sim, 1);
    run(sim, 1, { secondaryDown: true, secondaryPressed: true });
    const kick = (101.6 * 20.5) / 50 / 20;
    expect(speed(prop)).toBeCloseTo(kick, 1);
    run(sim, 12, { secondaryDown: true });
    expect(speed(prop)).toBeCloseTo(kick * 3, 0);
  });

  it('uses the cone when the traces miss, but not through walls', async () => {
    for (const wall of [false, true]) {
      const sim = await makeSim();
      const prop = crate(sim, 5, [0.7, EYE, -5], 0.1);
      prop.body.setGravityScale(0, true);
      if (wall) box(sim, [0.45, EYE, -3], [0.2, 0.5, 0.05]);
      begin(sim, 1);
      run(sim, 1, { secondaryDown: true, secondaryPressed: true });
      expect(sim.gun.held?.prop === prop).toBe(!wall);
    }
  });

  it('drops on the second right click and does not grab again while held', async () => {
    const { sim, prop } = await holding(20);
    run(sim, 1, { secondaryDown: true, secondaryPressed: true });
    expect(sim.gun.held).toBeNull();
    run(sim, 20, { secondaryDown: true });
    expect(sim.gun.held).toBeNull();
    expect(prop.body.mass()).toBeCloseTo(20, 3);
    expect(prop.body.angularDamping()).toBeCloseTo(0.4, 5);
    expect(prop.body.gravityScale()).toBe(0);
  });

  it('clamps release speed', async () => {
    const { sim, prop } = await holding(20, { gravity: false });
    for (let i = 0; i < 6; i++) {
      sim.player.yaw += 0.12;
      run(sim, 1);
    }
    expect(speed(prop)).toBeGreaterThan(8);
    sim.gun.release('button');
    expect(speed(prop)).toBeCloseTo(7.24, 1);
    expect(spin(prop)).toBeLessThanOrEqual((720 * Math.PI) / 180 + 0.01);
  });
});

describe('hold', () => {
  it('stays dynamic at 1 kg and sits at 0.61 + 0.575 + half-extent', async () => {
    const { prop } = await holding(100);
    expect(prop.body.isDynamic()).toBe(true);
    expect(prop.body.mass()).toBeCloseTo(1, 4);
    expect(prop.pos.distanceTo(new Vector3(0, EYE, -(0.61 + 0.575 + 0.3)))).toBeLessThan(0.01);
  });

  it('turns with yaw, not pitch', async () => {
    const { sim, prop } = await holding(20);
    sim.player.pitch = 0.8;
    run(sim, 60);
    expect(prop.rot.angleTo(prop.spawnRot)).toBeLessThan(0.02);
    sim.player.yaw = 0.7;
    run(sim, 60);
    expect(prop.rot.angleTo(prop.spawnRot)).toBeCloseTo(0.7, 1);
  });

  it('slows the player with weight and disables sprint', async () => {
    const { sim } = await holding(250);
    expect(sim.player.maxSpeed(true)).toBeCloseTo(3.81, 5);
    const light = await holding(2);
    expect(light.sim.player.maxSpeed(true)).toBeCloseTo(4.83, 1);
  });

  it('pressed into a wall: no jitter, eased contact factor, no tunneling', async () => {
    const { sim, prop } = await holding(20);
    // The wall takes 0.15 m from the resting place, which is under the drop limit.
    const face = -(1.485 + 0.3 - 0.15);
    box(sim, [0, 2, face - 0.05], [4, 2, 0.05]);
    run(sim, 90);
    const zs: number[] = [];
    const angles: number[] = [];
    run(sim, 180, {}, () => {
      zs.push(prop.pos.z);
      angles.push(prop.rot.angleTo(prop.spawnRot));
    });
    expect(sim.gun.held?.prop).toBe(prop);
    expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(0.002);
    expect(Math.max(...angles) - Math.min(...angles)).toBeLessThan(0.005);
    expect(Math.abs(prop.pos.z - 0.3 - face)).toBeLessThan(0.02);
    expect(sim.gun.held!.contactFactor).toBeCloseTo(0.1, 5);
  });

  it('pressed too far: drops after the error limit, not before the grace period', async () => {
    const sim = await makeSim();
    const prop = crate(sim, 20, [0, EYE, -1.0]);
    prop.body.setGravityScale(0, true);
    // 0.45 m short of the resting place.
    box(sim, [0, 2, -(1.485 + 0.3 - 0.45) - 0.05], [4, 2, 0.05]);
    begin(sim, 1);
    run(sim, 1, { secondaryDown: true, secondaryPressed: true });
    run(sim, 57);
    expect(sim.gun.held?.prop).toBe(prop);
    run(sim, 20);
    expect(sim.gun.held).toBeNull();
    expect(sim.drainEvents().some((e) => e.type === 'drop' && e.reason === 'error')).toBe(true);
  });

  it.each([
    ['corner first into a wall', 0.5, 0],
    ['into the floor', 0.3, -1.25],
    ['into a wall and the floor', 0.2, -0.6],
  ])('does not jitter pressed %s', async (_name, turn, pitch) => {
    const { sim, prop } = await holding(35);
    box(sim, [0, 2, -1.75], [4, 2, 0.05]);
    sim.gun.held!.relRot.setFromAxisAngle(new Vector3(0, 1, 0), turn);
    sim.player.pitch = pitch;
    run(sim, 100);
    expect(sim.gun.held?.prop).toBe(prop);
    let last = prop.pos.clone();
    let worst = 0;
    run(sim, 120, {}, () => {
      worst = Math.max(worst, last.distanceTo(prop.pos));
      last = prop.pos.clone();
    });
    expect(worst).toBeLessThan(0.002);
  });

  it.each([0.4, 1])('a 1.4 m board held crosswise twists through a 1.1 m doorway (speed %f)', async (fwd) => {
    const sim = await makeSim();
    box(sim, [-2.55, 1.5, -5], [2, 1.5, 0.15]);
    box(sim, [2.55, 1.5, -5], [2, 1.5, 0.15]);
    const board = sim.physics.addProp(
      { id: 'board', name: 'board', mass: 20, surface: 'wood', shape: { kind: 'box', half: [0.7, 0.05, 0.15] } },
      new Vector3(0, 1.2, -1.6),
    );
    board.body.setGravityScale(0, true);
    begin(sim, 1);
    sim.player.pitch = -0.25;
    run(sim, 1, { secondaryDown: true, secondaryPressed: true });
    run(sim, 40);
    const yaw = 0.2;
    sim.player.yaw = -yaw;
    let twist = 0;
    run(sim, Math.round((6.5 / fwd / 4.83) * 60), { forward: fwd * Math.cos(yaw), right: -Math.sin(yaw) * fwd }, () => {
      twist = Math.max(twist, board.rot.angleTo(board.spawnRot));
    });
    expect(sim.gun.held?.prop).toBe(board);
    expect(twist).toBeGreaterThan(1);
    expect(board.pos.z).toBeLessThan(-5.5);
  });

  it('survives a fast flick of the view', async () => {
    const { sim, prop } = await holding(20);
    run(sim, 30);
    for (let i = 0; i < 4; i++) {
      sim.player.yaw += Math.PI;
      run(sim, 15);
    }
    expect(sim.gun.held?.prop).toBe(prop);
  });

  it('does not touch the player, and becomes solid again once clear', async () => {
    const { sim, prop } = await holding(20);
    const h = prop.collider.handle;
    expect(sim.physics.ghosts.has(h)).toBe(true);
    const before = sim.player.pos.clone();
    sim.player.pitch = -1.4;
    run(sim, 60);
    expect(sim.player.pos.distanceTo(before)).toBeLessThan(0.02);
    sim.player.pitch = 0;
    run(sim, 30);
    sim.gun.release('button');
    run(sim, 3);
    expect(sim.physics.ghosts.has(h)).toBe(false);
  });
});
