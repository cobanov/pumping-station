import { Vector3 } from 'three';
import type { Surface } from '../config/surfaces';
import { TICK, TUNING } from '../config/tuning';
import { GravityGun, type GunEvent, type GunInput } from './gravityGun';
import { Physics, type ContactForce } from './physics';
import { Player, type MoveInput } from './player';
import type { Prop } from './prop';

export type SimInput = MoveInput & GunInput;

export type SimEvent =
  | GunEvent
  | { type: 'impact'; prop: Prop; surface: Surface; other: Surface; impulse: number; speed: number }
  | { type: 'jump' }
  | { type: 'land'; speed: number }
  | { type: 'step' };

export const NO_INPUT: SimInput = {
  forward: 0, right: 0, jump: false, sprint: false, crouch: false,
  primaryPressed: false, secondaryPressed: false, secondaryDown: false,
};

const IMPACT_GAP = 0.08;

/** One whole game world. Runs the same in the browser and in tests. */
export class Sim {
  readonly physics = new Physics();
  readonly player = new Player(this.physics);
  readonly gun: GravityGun;
  readonly spawn = { pos: new Vector3(), yaw: 0 };
  time = 0;
  ticks = 0;
  private events: SimEvent[] = [];

  constructor(random: () => number = Math.random) {
    this.gun = new GravityGun(this.physics, this.player, (e) => this.events.push(e), random);
  }

  /** Call once after the level is built, so the first traces see it. */
  start(pos: Vector3, yaw: number): void {
    this.spawn.pos.copy(pos);
    this.spawn.yaw = yaw;
    this.player.teleport(pos, yaw);
    this.physics.step(() => {});
  }

  tick(input: SimInput): void {
    this.time += TICK;
    this.ticks++;
    const { player } = this;
    player.tick(input);
    if (player.jumped) this.events.push({ type: 'jump' });
    if (player.landedSpeed > 1) this.events.push({ type: 'land', speed: player.landedSpeed });
    if (player.stepped) this.events.push({ type: 'step' });
    this.gun.tick(input);
    this.physics.step(this.onForce);
    this.housekeeping();
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  resetProps(): void {
    this.gun.release('reset');
    for (const p of this.physics.props) p.reset();
  }

  private onForce = (f: ContactForce): void => {
    this.report(f.prop, f.otherSurface, f.impulse);
    if (f.other) this.report(f.other, f.prop.type.surface, f.impulse);
  };

  private report(prop: Prop, other: Surface, impulse: number): void {
    // A carried prop is 1 kg and is pressed into things all the time.
    if (this.gun.held?.prop === prop || this.time - prop.lastImpactTime < IMPACT_GAP) return;
    const speed = impulse / prop.mass;
    if (speed < 0.6) return;
    prop.lastImpactTime = this.time;
    this.events.push({ type: 'impact', prop, surface: prop.type.surface, other, impulse, speed });
  }

  private housekeeping(): void {
    const slow = TUNING.props.ccdOffSpeed ** 2;
    for (const p of this.physics.props) {
      if (p.pos.y < -15) p.reset();
      if (p === this.gun.held?.prop || !p.body.isCcdEnabled()) continue;
      const v = p.body.linvel();
      if (v.x * v.x + v.y * v.y + v.z * v.z < slow) p.body.enableCcd(false);
    }
    if (this.player.pos.y < -15) this.player.teleport(this.spawn.pos, this.spawn.yaw);
  }
}
