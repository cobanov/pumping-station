import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { begin, box, crate, makeSim, run, speed } from './helpers';

const flat = (v: Vector3) => Math.hypot(v.x, v.z);

describe('player', () => {
  it('walks at 4.83, sprints at 8.13 and stops', async () => {
    const sim = await makeSim();
    begin(sim);
    run(sim, 60, { forward: 1 });
    expect(flat(sim.player.vel)).toBeCloseTo(4.83, 1);
    run(sim, 60, { forward: 1, sprint: true });
    expect(flat(sim.player.vel)).toBeCloseTo(8.13, 1);
    run(sim, 60);
    expect(flat(sim.player.vel)).toBe(0);
    expect(sim.player.onGround).toBe(true);
  });

  it('jumps about 0.54 m', async () => {
    const sim = await makeSim();
    begin(sim);
    let top = 0;
    const y0 = sim.player.pos.y;
    run(sim, 60, { jump: true }, () => (top = Math.max(top, sim.player.pos.y - y0)));
    expect(top).toBeCloseTo((4.06 * 4.06) / (2 * 15.24), 1);
    expect(sim.player.onGround).toBe(true);
  });

  it('steps up 0.45 m but not 0.5 m', async () => {
    for (const [h, climbs] of [[0.2, true], [0.45, true], [0.5, false]] as const) {
      const sim = await makeSim();
      box(sim, [0, h / 2, -4], [2, h / 2, 2]);
      begin(sim);
      run(sim, 60, { forward: 1 });
      expect(sim.player.pos.y > h - 0.02, `${h} m`).toBe(climbs);
    }
  });

  it('walks up and down a ramp without leaving the ground', async () => {
    const sim = await makeSim();
    box(sim, [0, 0, -6], [2, 0.2, 4], new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.4));
    begin(sim);
    let air = 0;
    let top = 0;
    run(sim, 112, { forward: 1 }, () => {
      if (!sim.player.onGround) air++;
      top = Math.max(top, sim.player.pos.y);
    });
    expect(top).toBeGreaterThan(1);
    sim.player.yaw = Math.PI;
    run(sim, 30);
    air = 0;
    run(sim, 60, { forward: 1 }, () => void (sim.player.onGround || air++));
    expect(air).toBe(0);
  });

  it('slides along walls and never gets inside', async () => {
    const sim = await makeSim();
    box(sim, [0, 2, -3], [5, 2, 0.1]);
    box(sim, [3, 2, 0], [0.1, 2, 5]);
    begin(sim);
    sim.player.yaw = -0.7;
    run(sim, 200, { forward: 1, sprint: true }, () => {
      expect(sim.player.pos.z).toBeGreaterThan(-2.9 + 0.399);
      expect(sim.player.pos.x).toBeLessThan(2.9 - 0.399);
    });
    expect(sim.player.pos.x).toBeGreaterThan(2.3);
  });

  it('crouches under 1.1 m and cannot stand up there', async () => {
    const sim = await makeSim();
    box(sim, [0, 1.6, -4], [3, 0.5, 2.5]);
    begin(sim);
    run(sim, 150, { forward: 1, crouch: true });
    expect(sim.player.pos.z).toBeLessThan(-2.5);
    run(sim, 10);
    expect(sim.player.crouched).toBe(true);
  });

  it('pushes light props, barely moves heavy ones', async () => {
    const moved: number[] = [];
    for (const m of [10, 250]) {
      const sim = await makeSim();
      const p = crate(sim, m, [0, 0.31, -1.5]);
      begin(sim);
      run(sim, 90, { forward: 1 });
      moved.push(-1.5 - p.pos.z);
    }
    expect(moved[0]).toBeGreaterThan(1.5);
    expect(moved[1]).toBeLessThan(0.3);
  });

  it('stands on a prop and cannot grab it', async () => {
    const sim = await makeSim();
    const p = crate(sim, 60, [0, 0.41, 0], 0.4);
    sim.start(new Vector3(0, 0.9, 0), 0);
    run(sim, 40);
    expect(sim.player.groundProp).toBe(p);
    expect(sim.player.pos.y).toBeCloseTo(0.8, 1);
    sim.player.pitch = -1.5;
    run(sim, 10, { secondaryDown: true, secondaryPressed: true });
    expect(sim.gun.held).toBeNull();
    expect(speed(p)).toBeLessThan(0.1);
  });
});
