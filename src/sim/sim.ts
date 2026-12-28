import { Vector3 } from 'three';
import type { Surface } from '../config/surfaces';
import { TICK, TUNING } from '../config/tuning';
import { Blades } from './blades';
import { Drones, type DroneEvent } from './drones';
import { GravityGun, type GunEvent, type GunInput } from './gravityGun';
import type { LevelEvent, LevelLogic } from './levelLogic';
import { Physics, type ContactForce } from './physics';
import { Player, type MoveInput } from './player';
import type { Prop } from './prop';

export type SimInput = MoveInput & GunInput;

export type SimEvent =
  | GunEvent
  | LevelEvent
  | DroneEvent
  | { type: 'impact'; prop: Prop; surface: Surface; other: Surface; impulse: number; speed: number }
  | { type: 'splash'; pos: Vector3; strength: number }
  | { type: 'stick'; prop: Prop }
  | { type: 'explode'; pos: Vector3 }
  | { type: 'hurt'; amount: number; from: Vector3 }
  | { type: 'death' }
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
  readonly drones: Drones;
  readonly spawn = { pos: new Vector3(), yaw: 0 };
  /** Set by rooms that are part of the game. */
  level: LevelLogic | null = null;
  health = TUNING.player.health;
  time = 0;
  ticks = 0;
  private readonly blades: Blades;
  private events: SimEvent[] = [];
  /** Drums about to go off, with the time at which they do. */
  private readonly fuses = new Map<Prop, number>();
  private readonly returning = new Map<Prop, number>();
  private lastHurt = -100;
  private respawnAt = 0;

  constructor(random: () => number = Math.random) {
    this.gun = new GravityGun(this.physics, this.player, (e) => {
      this.level?.flags.add(e.type);
      if (e.type === 'punt') this.onPunt(e.prop);
      this.emit(e);
    }, random);
    this.drones = new Drones(this.physics, this.player, (e) => this.emit(e), (n, from) => this.hurt(n, from), (p) => {
      if (p.type.explosive) this.light(p, 0.15);
    }, random);
    this.blades = new Blades(this.physics, (prop) => {
      this.level?.flags.add('stick');
      this.emit({ type: 'stick', prop });
    }, (_, target, v) => {
      const d = this.drones.living(target);
      if (!d) return;
      target.body.setLinvel(v.clone().multiplyScalar(0.25), true);
      target.body.setAngvel({ x: 9, y: 4, z: -7 }, true);
      this.drones.damage(d, 1000);
    }, (p) => this.drones.living(p) !== null);
  }

  get dead(): boolean {
    return this.health <= 0;
  }

  emit(e: SimEvent): void {
    this.events.push(e);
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
    const { player, physics } = this;
    if (this.dead) {
      input = NO_INPUT;
      if (this.time >= this.respawnAt) this.restart(this.level?.checkpoint ?? 0, true);
    }
    player.tick(input);
    if (player.jumped) this.emit({ type: 'jump' });
    if (player.landedSpeed > 1) this.emit({ type: 'land', speed: player.landedSpeed });
    if (player.stepped) this.emit({ type: 'step' });
    if (player.splashed) this.emit({ type: 'splash', pos: player.pos.clone().setY(player.pos.y + player.depth), strength: player.splashed * 40 });
    this.gun.tick(input);

    const held = this.gun.held?.prop ?? null;
    physics.water?.apply(physics.props, held, (p, vy) => {
      if (vy < -0.8) this.emit({ type: 'splash', pos: p.pos.clone(), strength: -vy * p.mass });
    });
    this.blades.update(held);
    this.drones.tick(!this.dead);
    physics.step(this.onForce);
    this.level?.tick();
    this.burn();
    this.housekeeping();
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  resetProps(): void {
    this.gun.release('reset');
    this.fuses.clear();
    this.returning.clear();
    const { physics } = this;
    for (const p of physics.props) {
      physics.setFree(p);
      if (!this.drones.list.some((d) => d.prop === p)) {
        if (!p.active) physics.setActive(p, true);
        p.grabbable = p.spawnGrabbable;
      }
      p.reset();
    }
    this.drones.reset();
  }

  /** Go back to a checkpoint, with every prop where it started. */
  restart(checkpoint: number, died = false): void {
    this.resetProps();
    this.health = TUNING.player.health;
    this.lastHurt = -100;
    if (this.level) {
      if (died) this.level.deaths++;
      this.level.restore(checkpoint);
    } else this.player.teleport(this.spawn.pos, this.spawn.yaw);
    this.emit({ type: 'respawn' });
  }

  hurt(amount: number, from: Vector3): void {
    if (this.dead || this.level?.won) return;
    this.health = Math.max(0, this.health - amount);
    this.lastHurt = this.time;
    this.emit({ type: 'hurt', amount, from: from.clone() });
    if (!this.dead) return;
    this.gun.release('reset');
    this.respawnAt = this.time + TUNING.player.respawnTime;
    this.emit({ type: 'death' });
  }

  private onPunt(prop: Prop): void {
    const d = this.drones.living(prop);
    if (d) this.drones.stagger(d);
  }

  private onForce = (f: ContactForce): void => {
    this.collide(f.prop, f.impulse);
    if (f.other) this.collide(f.other, f.impulse);
    this.level?.onForce(f);
    this.report(f.prop, f.otherSurface, f.impulse);
    if (f.other) this.report(f.other, f.prop.type.surface, f.impulse);
  };

  /** What a hard knock does to things that can break. */
  private collide(prop: Prop, impulse: number): void {
    if (this.gun.held?.prop === prop) return;
    const change = impulse / prop.mass;
    if (prop.type.explosive && change > TUNING.explosion.triggerSpeed) this.light(prop, 0);
    const d = this.drones.living(prop);
    if (d) this.drones.damage(d, (change - TUNING.drone.safeKnock) * TUNING.drone.knockDamage);
  }

  private light(prop: Prop, delay: number): void {
    const at = this.time + delay;
    if (prop.active) this.fuses.set(prop, Math.min(at, this.fuses.get(prop) ?? Infinity));
  }

  private burn(): void {
    for (const [prop, at] of [...this.fuses]) {
      if (this.time < at || !this.fuses.delete(prop)) continue;
      if (prop.active) this.explode(prop);
    }
    for (const [prop, at] of [...this.returning]) {
      if (this.time < at || this.player.pos.distanceTo(prop.spawnPos) < 2.5) continue;
      this.returning.delete(prop);
      this.physics.setActive(prop, true);
      prop.reset();
    }
  }

  private explode(prop: Prop): void {
    const x = TUNING.explosion;
    const { physics, player } = this;
    if (this.gun.held?.prop === prop) this.gun.release('reset');
    const pos = prop.pos.clone();
    physics.setActive(prop, false);
    if (prop.type.respawn) this.returning.set(prop, this.time + prop.type.respawn);
    this.level?.flags.add('explode');
    this.emit({ type: 'explode', pos });

    const reaches = (to: Vector3) => {
      const dir = to.clone().sub(pos);
      const dist = dir.length();
      if (dist > x.radius) return null;
      if (dist > 0.05 && physics.ray(pos, dir.divideScalar(dist), dist, true)) return null;
      return { dir, power: 1 - dist / x.radius };
    };
    for (const p of physics.props) {
      if (!p.active || p.fixed) continue;
      const r = reaches(p.pos);
      if (!r) continue;
      const push = x.push * r.power * Math.min(1, x.pushMass / p.mass);
      if (this.gun.held?.prop !== p) p.body.applyImpulse(r.dir.clone().setY(r.dir.y + 0.35).multiplyScalar(push * p.mass), true);
      if (p.type.explosive) this.light(p, 0.12 + 0.1 * (1 - r.power));
      const d = this.drones.living(p);
      if (d) this.drones.damage(d, x.damage * r.power);
    }
    const r = reaches(player.pos.clone().setY(player.pos.y + player.height * 0.6));
    if (!r) return;
    player.vel.addScaledVector(r.dir, x.playerPush * r.power);
    this.hurt(x.playerDamage * r.power, r.dir);
  }

  private report(prop: Prop, other: Surface, impulse: number): void {
    // A carried prop is 1 kg and is pressed into things all the time.
    if (this.gun.held?.prop === prop || this.time - prop.lastImpactTime < IMPACT_GAP) return;
    const speed = impulse / prop.mass;
    if (speed < 0.6) return;
    prop.lastImpactTime = this.time;
    this.emit({ type: 'impact', prop, surface: prop.type.surface, other, impulse, speed });
  }

  private housekeeping(): void {
    const slow = TUNING.props.ccdOffSpeed ** 2;
    for (const p of this.physics.props) {
      if (!p.active) continue;
      if (p.pos.y < -15) p.reset();
      if (p === this.gun.held?.prop || !p.body.isCcdEnabled()) continue;
      const v = p.body.linvel();
      if (v.x * v.x + v.y * v.y + v.z * v.z < slow) p.body.enableCcd(false);
    }
    const t = TUNING.player;
    if (!this.dead && this.health < t.health && this.time - this.lastHurt > t.regenDelay) {
      this.health = Math.min(t.health, this.health + t.regenRate * TICK);
    }
    if (this.player.pos.y < -15) {
      const c = this.level?.data.checkpoints[this.level.checkpoint];
      this.player.teleport(c ? new Vector3(...c.spawn) : this.spawn.pos, c?.yaw ?? this.spawn.yaw);
    }
  }
}
