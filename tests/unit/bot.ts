import { Vector3 } from 'three';
import { TICK } from '../../src/config/tuning';
import type { Prop } from '../../src/sim/prop';
import { NO_INPUT, type Sim, type SimEvent, type SimInput } from '../../src/sim/sim';

type XZ = [x: number, z: number];
type Aim = Vector3 | (() => Vector3) | null;

/** Plays through the same inputs as a person: view angles, keys and two mouse buttons. Never touches the world directly. */
export class Bot {
  readonly events: SimEvent[] = [];
  constructor(readonly sim: Sim, private readonly each?: () => void) {}

  tick(input: Partial<SimInput> = {}): void {
    this.sim.tick({ ...NO_INPUT, ...input });
    this.events.push(...this.sim.drainEvents());
    this.each?.();
  }

  wait(seconds: number, input: Partial<SimInput> = {}): void {
    for (let i = 0; i < seconds / TICK; i++) this.tick(input);
  }

  until(done: () => boolean, seconds: number, input: Partial<SimInput> = {}, what = 'condition'): void {
    for (let i = 0; i < seconds / TICK; i++) {
      if (done()) return;
      this.tick(input);
    }
    const p = this.sim.player.pos;
    throw new Error(`Timed out waiting for ${what}. Player at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`);
  }

  look(at: Vector3): void {
    const d = at.clone().sub(this.sim.player.eye());
    this.sim.player.yaw = Math.atan2(-d.x, -d.z);
    this.sim.player.pitch = Math.max(-1.54, Math.min(1.54, Math.atan2(d.y, Math.hypot(d.x, d.z))));
  }

  /** Steer toward a point. Keeps looking at `aim` when given, and strafes. */
  steer([x, z]: XZ, aim: Aim, extra: Partial<SimInput> = {}): void {
    const { player } = this.sim;
    if (aim) this.look(typeof aim === 'function' ? aim() : aim);
    else {
      player.yaw = Math.atan2(player.pos.x - x, player.pos.z - z);
      player.pitch = 0;
    }
    const dx = x - player.pos.x;
    const dz = z - player.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    const s = Math.min(1, l * 3) / l;
    this.tick({
      forward: (-Math.sin(player.yaw) * dx - Math.cos(player.yaw) * dz) * s,
      right: (Math.cos(player.yaw) * dx - Math.sin(player.yaw) * dz) * s,
      ...extra,
    });
  }

  goto(points: XZ[], { aim = null as Aim, near = 0.25, seconds = 15, ...extra }: { aim?: Aim; near?: number; seconds?: number } & Partial<SimInput> = {}): void {
    const { pos } = this.sim.player;
    for (const p of points) {
      let left = seconds / TICK;
      while (Math.hypot(p[0] - pos.x, p[1] - pos.z) > near) {
        if (left-- < 0) throw new Error(`Stuck on the way to ${p}: at ${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}`);
        this.steer(p, aim, extra);
      }
    }
  }

  props(id: string): Prop[] {
    return this.sim.physics.props.filter((p) => p.type.id === id && p.active);
  }

  /** Aim at a prop and hold the right button until it is carried. */
  grab(prop: Prop, seconds = 6): void {
    this.tick();
    for (let i = 0; i < seconds / TICK; i++) {
      this.look(prop.pos);
      this.tick({ secondaryDown: true, secondaryPressed: i === 0 });
      if (this.sim.gun.held?.prop === prop) return;
    }
    const p = this.sim.player.pos;
    throw new Error(`Could not grab ${prop.type.name} at ${prop.pos.toArray().map((v) => v.toFixed(2))} from ${p.toArray().map((v) => v.toFixed(2))}`);
  }

  drop(): void {
    this.tick({ secondaryPressed: true });
    this.wait(0.1);
  }

  fire(): void {
    this.tick({ primaryPressed: true });
  }

  jump(to: XZ, seconds = 1): void {
    this.steer(to, null, { jump: true });
    for (let i = 0; i < seconds / TICK; i++) {
      this.steer(to, null);
      if (this.sim.player.onGround && i > 5) return;
    }
  }
}
