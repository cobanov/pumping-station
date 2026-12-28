import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadRoom } from '../../src/level/loadRoom';
import { STATION, SURFACE } from '../../src/level/station';
import { initPhysics } from '../../src/sim/physics';
import { Sim } from '../../src/sim/sim';
import { makeRng } from '../../tools/bake/tracer';
import { Bot } from './bot';

beforeAll(initPhysics);

function start(checkpoint = 0): { sim: Sim; bot: Bot } {
  const sim = new Sim(makeRng(7));
  loadRoom(sim, STATION);
  sim.restart(checkpoint);
  const bot = new Bot(sim);
  bot.wait(1);
  return { sim, bot };
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

const sections: ((sim: Sim, bot: Bot) => void)[] = [
  // Yard: throw a crate at the plate, then punch through the crates behind the shutter
  (sim, bot) => {
    const crate = bot.props('smallCrate')[0];
    bot.goto([[6, -2.5]]);
    bot.grab(crate);
    bot.goto([[9.5, -4.9]], { aim: v(15.9, 2.3, -4.9) });
    bot.wait(0.3);
    bot.look(v(15.9, 2.25, -4.9));
    bot.wait(0.2);
    bot.fire();
    bot.until(() => sim.level!.doors[0].t === 1, 6, {}, 'the shutter');
    bot.goto([[7.3, 1], [7.3, 4.8]]);
    for (let i = 0; i < 12 && sim.level!.checkpoint === 0; i++) {
      const block = [...bot.props('bigCrate'), ...bot.props('crate')]
        .filter((p) => p.pos.z > 5 && p.pos.z < 9 && Math.abs(p.pos.x - 7.3) < 1.6)
        .sort((a, b) => a.pos.z - b.pos.z)[0];
      if (block) {
        bot.look(block.pos);
        bot.wait(0.55);
        bot.look(block.pos);
        bot.fire();
        bot.wait(0.4);
      }
      for (let k = 0; k < 90 && sim.level!.checkpoint === 0; k++) bot.steer([7.3, 9], null);
    }
    expect(sim.level!.checkpoint).toBe(1);
  },
  // Pump hall: weigh the plank down, walk up, jump across
  (sim, bot) => {
    const plank = bot.props('seesaw')[0];
    const blocks = bot.props('cinder').filter((p) => p.pos.x < 12 && p.pos.z > 7.8);
    let i = 0;
    for (const b of blocks) {
      if (i === 6) break;
      // Lanes on both sides of the plank, which lies along z = 12
      const lane = b.pos.z > 12 ? 14.9 : 9.4;
      bot.goto([[4.2, 12], [4.2, lane], [Math.min(8.6, Math.max(3, b.pos.x - 1.8)), lane]], { near: 0.4 });
      // Crates from the doorway may lie in front of a block
      if (sim.physics.ray(sim.player.eye(), b.pos.clone().sub(sim.player.eye()).normalize(), 6)?.prop !== b) continue;
      bot.grab(b);
      bot.goto([[4.2, lane], [4.2, 12]], { near: 0.3 });
      const slot = v(5.95 + (Math.floor(i / 2) % 2) * 0.35, 0.5 + Math.floor(i / 4) * 0.2, 12.32 + (i % 2) * 0.3);
      bot.goto([[4.45, slot.z]], { aim: slot, near: 0.1 });
      for (let k = 0; k < 40; k++) {
        bot.look(slot);
        bot.tick();
      }
      bot.drop();
      bot.wait(0.6);
      i++;
    }
    bot.wait(0.5);
    const height = v(3, 0, 0).applyQuaternion(plank.rot).y;
    expect(height, 'the high end of the plank').toBeGreaterThan(0.9);
    // Up the free side of the plank
    bot.goto([[4.2, 11.62], [10.9, 11.62]], { near: 0.15, seconds: 8 });
    expect(v(3, 0, 0).applyQuaternion(plank.rot).y, 'the high end with the player on it').toBeGreaterThan(0.8);
    bot.jump([12.8, 12]);
    bot.goto([[14, 11.5], [17.2, 11.5]]);
    expect(sim.level!.checkpoint).toBe(2);
  },
  // Basin: swim drums under the deck until it floats
  (sim, bot) => {
    const deck = bot.props('lift')[0];
    const low = deck.pos.y;
    const slots: [number, number][] = [[24.4, 14], [25.4, 13.4], [25.4, 14.6], [24.4, 14.8]];
    const drums = bot.props('barrel').filter((p) => p.pos.x > 16.5 && p.pos.x < 27 && p.pos.z > 10);
    for (const d of drums) if (d.pos.z < 12.4) {
      bot.goto([[d.pos.x - 1.6, 11.6]]);
      bot.grab(d);
      bot.look(v(d.pos.x, 3, 16));
      bot.wait(0.5);
      bot.fire();
      bot.wait(1.2);
    }
    bot.goto([[17.4, 11.6], [17.4, 13]]);
    slots.forEach(([x, z], i) => {
      const d = drums.filter((p) => !(p.pos.x > 23.6 && p.pos.z < 15.4 && p.pos.y < low)).sort((a, b) => a.pos.x - b.pos.x)[0];
      if (!d) return;
      bot.goto([[Math.min(d.pos.x - 1.4, 21), Math.min(18.4, Math.max(14, d.pos.z))]], { aim: () => d.pos, near: 0.5 });
      bot.grab(d);
      // Dive, bring the drum in low, let go
      const goal = v(x, SURFACE - 1.75, z);
      bot.goto([[21.4, z]], { aim: goal, near: 0.5 });
      for (let k = 0; k < 400 && d.pos.distanceTo(goal) > 0.5; k++) {
        const eye = sim.player.eye();
        bot.steer([x - 1.75, z], v(x, eye.y, z), { crouch: false, jump: eye.y < SURFACE - 1.5, ...(eye.y > SURFACE - 1.35 ? { crouch: true } : {}) });
      }
      bot.drop();
      bot.wait(0.6);
      bot.goto([[21, 16]], { near: 0.6, jump: true });
      if (i >= 2 && deck.pos.y > low + 0.3) return;
    });
    bot.wait(2);
    expect(deck.pos.y, 'the deck').toBeGreaterThan(low + 0.35);
    bot.goto([[17.4, 15.6], [17.4, 11.6], [24.4, 11.6]], { near: 0.35 });
    bot.jump([24.4, 13.2]);
    bot.wait(1.5);
    bot.goto([[25.9, 14]]);
    bot.goto([[26.35, 14]], { near: 0.12 });
    bot.jump([27.6, 14]);
    bot.goto([[28, 15.75], [32, 15.75]]);
    expect(sim.level!.checkpoint).toBe(3);
  },
  // Cell room: pull the cell off its shelf, carry it to the socket
  (sim, bot) => {
    const cell = bot.props('cell')[0];
    bot.goto([[31.9, 16.2]], { near: 0.6 });
    for (let i = 0; i < 1500 && cell.pos.x > 41.8 && sim.gun.held === null; i++) {
      bot.look(cell.pos);
      bot.tick({ secondaryDown: true, secondaryPressed: i === 0 });
    }
    for (let i = 0; i < 600 && !sim.gun.held; i++) {
      bot.look(cell.pos);
      bot.tick({ secondaryDown: true });
    }
    expect(sim.gun.held?.prop.type.id).toBe('cell');
    bot.goto([[31.7, 15.4], [31.7, 9.9], [34, 10.6]]);
    bot.goto([[35.7, 11.4]], { aim: v(35.7, 1.35, 9.3), near: 0.2 });
    bot.goto([[35.7, 10.7]], { aim: v(35.7, 1.35, 9.3), near: 0.15 });
    bot.until(() => sim.level!.sockets[0].filled, 2, {}, 'the socket');
    bot.until(() => sim.level!.doors[1].t === 1, 4, {}, 'the gate');
    bot.goto([[37.9, 10.4], [37.9, 7.8]]);
    expect(sim.level!.checkpoint).toBe(4);
  },
  // Workshop: one drone, one blade
  (sim, bot) => {
    fight(sim, bot, () => sim.level!.encounters[0].state === 'done', [[37.9, 7.2], [36.8, 5.2]], 60);
    bot.until(() => sim.level!.doors[2].t === 1, 4, {}, 'the arena gate');
    if (sim.gun.held) bot.drop();
    bot.goto([[39, 5.4], [41, 5], [41, 2.8]]);
    expect(sim.level!.checkpoint).toBe(5);
  },
  // Arena: three waves, then the landing
  (sim, bot) => {
    bot.goto([[41, 1.2]]);
    fight(sim, bot, () => sim.level!.encounters[1].state === 'done', [[34, -2], [30, -2.6], [24, -2.6], [30, -2.6]], 240);
    bot.until(() => sim.level!.doors[3].t === 1, 6, {}, 'the landing gate');
    if (sim.gun.held) bot.drop();
    bot.goto([[Math.max(21, Math.min(sim.player.pos.x, 45)), -3.2], [21.5, -3.2], [18.4, -3.2]], { near: 0.5 });
    expect(sim.level!.won).toBe(true);
  },
];

/** Picks up the nearest loose thing, throws it at the nearest drone in sight, and keeps moving. */
function fight(sim: Sim, bot: Bot, done: () => boolean, path: [number, number][], seconds: number): void {
  let leg = 0;
  let cooldown = 0;
  for (let i = 0; i < seconds * 60; i++) {
    if (done()) return;
    const { player, gun, physics } = sim;
    // After a respawn the way back in is through the gate
    const [x, z] = player.pos.z > 2.8 && player.pos.z < 5.2 && sim.level!.checkpoint === 5 ? [41, 1.2] : path[leg % path.length];
    if (Math.hypot(player.pos.x - x, player.pos.z - z) < 0.6 || i % 240 === 239) leg++;
    const target = sim.drones.list.filter((d) => sim.drones.living(d.prop)).map((d) => d.prop)
      .sort((a, b) => a.pos.distanceTo(player.pos) - b.pos.distanceTo(player.pos))[0];
    cooldown--;
    const input: { primaryPressed?: boolean; secondaryDown?: boolean } = {};
    let aim: Vector3 | null = null;
    if (gun.held) {
      if (target) {
        const lead = target.pos.distanceTo(player.eye()) / 38;
        aim = target.pos.clone().addScaledVector(new Vector3().copy(target.body.linvel() as Vector3), lead);
        const eye = player.eye();
        const dir = aim.clone().sub(eye);
        aim.y += 0.5 * 15.24 * (dir.length() / 38) ** 2;
        const clear = physics.ray(eye, dir.normalize(), aim.distanceTo(eye) - 0.5, true) === null;
        if (clear && cooldown < 0 && gun.held.prop.pos.distanceTo(gun.targetPos) < 0.12) {
          input.primaryPressed = true;
          cooldown = 40;
        }
      }
    } else if (cooldown < 0) {
      const loose = physics.props.filter((p) => p.active && p.grabbable && !p.type.explosive && p.mass < 40 && p.pos.distanceTo(player.eye()) < 12
        && physics.ray(player.eye(), p.pos.clone().sub(player.eye()).normalize(), 20)?.prop === p)
        .sort((a, b) => a.pos.distanceTo(player.pos) - b.pos.distanceTo(player.pos))[0];
      if (loose) {
        aim = loose.pos.clone();
        input.secondaryDown = true;
      }
    }
    bot.steer([x, z], aim, input);
  }
  throw new Error(`The fight took too long. Health ${sim.health.toFixed(0)}, deaths ${sim.level!.deaths}`);
}

describe('the station', () => {
  sections.forEach((play, i) => {
    it(`can finish section ${i}, ${STATION.level!.checkpoints[i].name}, from its checkpoint`, () => {
      const { sim, bot } = start(i);
      play(sim, bot);
    }, 30_000);
  });

  it('can be played from start to end in one go', () => {
    const { sim, bot } = start(0);
    for (const play of sections) play(sim, bot);
    expect(sim.level!.won).toBe(true);
    process.stdout.write(`Finished in ${sim.level!.playTime.toFixed(0)} s with ${sim.level!.deaths} deaths\n`);
  }, 60_000);
});
