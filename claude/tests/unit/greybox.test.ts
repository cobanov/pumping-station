import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildGreybox } from '../../src/level/greybox';
import { makeSim, run } from './helpers';

async function room() {
  const sim = await makeSim({ floor: false });
  const level = buildGreybox(sim);
  return { sim, level };
}

describe('greybox room', () => {
  it('has 30 props from 2 to 250 kg, all at rest within 6 s', async () => {
    const { sim, level } = await room();
    const props = sim.physics.props.filter((p) => p !== level.seesaw);
    expect(props).toHaveLength(30);
    expect(Math.min(...props.map((p) => p.mass))).toBe(2);
    expect(Math.max(...props.map((p) => p.mass))).toBe(250);
    run(sim, 360);
    for (const p of props) {
      const v = p.body.linvel();
      expect(Math.hypot(v.x, v.y, v.z), p.type.id).toBeLessThan(0.05);
      expect(p.pos.distanceTo(p.spawnPos), p.type.id).toBeLessThan(0.15);
    }
  });

  it.each(['crate', 'cinder', 'barrel', 'pump'])('%s pressed against the thin wall stays still', async (id) => {
    for (const pitch of [-0.05, 0.1, -0.3]) {
      const { sim } = await room();
      const p = sim.physics.props.find((q) => q.type.id === id)!;
      sim.player.teleport(new Vector3(5, 0.01, 1.7), -Math.PI / 2, -0.4);
      p.body.setTranslation({ x: 6.6, y: 0.6, z: 1.7 }, true);
      run(sim, 1);
      sim.gun.grab(p);
      sim.player.pitch = pitch;
      run(sim, 70);
      const h = p.extentAlong(new Vector3(1, 0, 0));
      const x = 8 - (1.185 + h) * Math.cos(pitch) - h + 0.15;
      sim.player.teleport(new Vector3(x, 0.01, 1.7), -Math.PI / 2, pitch);
      run(sim, 100);
      expect(sim.gun.held?.prop).toBe(p);
      const lo = p.pos.clone();
      const hi = p.pos.clone();
      run(sim, 180, {}, () => {
        lo.min(p.pos);
        hi.max(p.pos);
      });
      expect(hi.distanceTo(lo), `pitch ${pitch}`).toBeLessThan(0.001);
    }
  });

  it('gives friction back on release', async () => {
    const { sim } = await room();
    const p = sim.physics.props.find((q) => q.type.id === 'crate')!;
    const before = p.collider.friction();
    p.body.setTranslation({ x: 0, y: 0.34, z: -2 }, true);
    sim.player.teleport(new Vector3(0, 0.01, 0), 0, -1.2);
    run(sim, 2);
    sim.gun.grab(p);
    run(sim, 30);
    expect(p.collider.friction()).toBe(0);
    sim.gun.release('button');
    expect(p.collider.friction()).toBe(before);
  });
});
