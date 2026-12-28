import { Quaternion, Vector3 } from 'three';
import { TICK, TUNING } from '../config/tuning';
import { inBox, type Box } from '../shared/level';
import type { Physics } from './physics';
import type { Player } from './player';
import type { Prop } from './prop';

export interface Bolt {
  pos: Vector3;
  prev: Vector3;
  vel: Vector3;
  life: number;
}

export interface Drone {
  prop: Prop;
  health: number;
  state: 'off' | 'flying' | 'stunned' | 'dead';
  /** 0 to 1 while lining up a shot. */
  charge: number;
  bounds: Box | null;
  stun: number;
  gap: number;
  angle: number;
}

export type DroneEvent =
  | { type: 'droneUp'; prop: Prop }
  | { type: 'charge'; prop: Prop }
  | { type: 'bolt'; pos: Vector3 }
  | { type: 'boltHit'; pos: Vector3; normal: Vector3 }
  | { type: 'droneHit'; prop: Prop }
  | { type: 'droneDown'; prop: Prop };

const UP = new Vector3(0, 1, 0);

/** Hovering drones: ordinary bodies without gravity, flown by impulses, so anything thrown at them shoves them about. */
export class Drones {
  readonly list: Drone[] = [];
  readonly bolts: Bolt[] = [];
  private readonly byProp = new Map<Prop, Drone>();
  private time = 0;

  constructor(
    private readonly physics: Physics,
    private readonly player: Player,
    private readonly emit: (e: DroneEvent) => void,
    private readonly hitPlayer: (damage: number, from: Vector3) => void,
    private readonly hitProp: (prop: Prop) => void,
    private readonly random: () => number,
  ) {}

  add(prop: Prop): void {
    const d: Drone = { prop, health: 0, state: 'off', charge: 0, bounds: null, stun: 0, gap: 0, angle: this.list.length * 2.4 };
    this.list.push(d);
    this.byProp.set(prop, d);
    this.physics.setActive(prop, false);
  }

  /** The drone behind a prop while it can still fight. */
  living(prop: Prop): Drone | null {
    const d = this.byProp.get(prop);
    return d && (d.state === 'flying' || d.state === 'stunned') ? d : null;
  }

  spawn(pos: Vector3, bounds: Box): Drone | null {
    const d = this.list.find((x) => x.state === 'off');
    if (!d) return null;
    Object.assign(d, { state: 'flying', health: TUNING.drone.health, charge: 0, bounds, stun: 0, gap: 1.2 + this.random() * 1.6 });
    this.physics.setActive(d.prop, true);
    d.prop.grabbable = false;
    d.prop.body.setGravityScale(0, true);
    d.prop.body.setAngularDamping(3);
    d.prop.place(pos, new Quaternion());
    this.emit({ type: 'droneUp', prop: d.prop });
    return d;
  }

  reset(): void {
    this.bolts.length = 0;
    for (const d of this.list) {
      d.state = 'off';
      d.charge = 0;
      this.physics.setActive(d.prop, false);
    }
  }

  damage(d: Drone, amount: number): void {
    if (amount <= 0 || (d.state !== 'flying' && d.state !== 'stunned')) return;
    d.health -= amount;
    d.charge = 0;
    if (d.health > 0) {
      this.stagger(d);
      this.emit({ type: 'droneHit', prop: d.prop });
      return;
    }
    // The wreck is an ordinary prop from here on.
    d.state = 'dead';
    d.prop.grabbable = true;
    d.prop.body.setGravityScale(1, true);
    d.prop.body.setAngularDamping(0.4);
    this.emit({ type: 'droneDown', prop: d.prop });
  }

  stagger(d: Drone): void {
    d.state = 'stunned';
    d.stun = TUNING.drone.stunTime;
    d.charge = 0;
    d.prop.body.setGravityScale(0.25, true);
  }

  /** Runs before the physics step. */
  tick(playerAlive: boolean): void {
    this.time += TICK;
    const charging = this.list.filter((d) => d.charge > 0).length;
    let free = TUNING.drone.maxShooters - charging;
    for (const d of this.list) {
      if (d.state === 'stunned' && (d.stun -= TICK) <= 0) {
        d.state = 'flying';
        d.prop.body.setGravityScale(0, true);
      }
      if (d.state !== 'flying') continue;
      this.fly(d);
      if (playerAlive && this.shoot(d, free > 0)) free--;
    }
    this.moveBolts();
  }

  private fly(d: Drone): void {
    const t = TUNING.drone;
    const { pos, body } = d.prop;
    const eye = this.player.currEye;
    d.angle += TICK * (this.list.indexOf(d) % 2 ? 0.3 : -0.3);
    const want = new Vector3(
      eye.x + Math.sin(d.angle) * t.distance,
      eye.y - 1.63 + t.height + Math.sin(this.time * 1.3 + d.angle * 3) * 0.35 + (this.list.indexOf(d) % 3) * 0.35,
      eye.z + Math.cos(d.angle) * t.distance,
    );
    const b = d.bounds!;
    want.set(...([want.x, want.y, want.z].map((c, i) => Math.min(b.max[i] - 0.7, Math.max(b.min[i] + 0.7, c))) as [number, number, number]));

    const v = want.sub(pos).multiplyScalar(1.6).clampLength(0, t.speed);
    for (const o of this.list) {
      if (o === d || o.state !== 'flying') continue;
      const gap = pos.clone().sub(o.prop.pos);
      const dist = gap.length();
      if (dist > 0.01 && dist < 1.8) v.addScaledVector(gap, ((1.8 - dist) * 3) / dist);
    }
    if (v.lengthSq() > 0.04) {
      const dir = v.clone().normalize();
      const wall = this.physics.ray(pos, dir, 1.5, true);
      if (wall) {
        // Slide past, and climb over what cannot be passed
        v.addScaledVector(wall.normal, Math.max(0, -v.dot(wall.normal)) + (1.5 - wall.distance) * 2);
        if (Math.abs(wall.normal.y) < 0.5) v.y += 2;
      }
    }
    const change = v.sub(body.linvel() as Vector3).clampLength(0, t.accel * TICK);
    body.applyImpulse(change.multiplyScalar(d.prop.mass), true);

    // Face the player
    const to = eye.clone().sub(pos);
    const goal = new Quaternion().setFromAxisAngle(UP, Math.atan2(to.x, to.z));
    goal.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.atan2(to.y, Math.hypot(to.x, to.z)) * 0.7));
    const q = goal.multiply(d.prop.rot.clone().invert());
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const s = Math.hypot(q.x, q.y, q.z);
    if (s > 1e-5) {
      const spin = new Vector3(q.x, q.y, q.z).multiplyScalar(Math.min(2 * Math.atan2(s, q.w) * 7, 7) / s);
      body.setAngvel(spin.lerp(body.angvel() as Vector3, 0.7), true);
    }
  }

  /** Returns true when this drone starts to line up a shot. */
  private shoot(d: Drone, mayStart: boolean): boolean {
    const t = TUNING.drone;
    const eye = this.player.currEye;
    const { pos } = d.prop;
    if (d.charge === 0) {
      d.gap -= TICK;
      if (d.gap > 0 || !mayStart || pos.distanceTo(eye) > 18 || !this.sees(pos, eye)) return false;
      d.charge = TICK / t.chargeTime;
      this.emit({ type: 'charge', prop: d.prop });
      return true;
    }
    d.charge += TICK / t.chargeTime;
    if (d.charge < 1) return false;
    d.charge = 0;
    d.gap = t.shotGap * (0.8 + this.random() * 0.6);
    const chest = eye.clone().setY(eye.y - 0.35);
    const lead = pos.distanceTo(chest) / t.shotSpeed;
    // Leads by half, so moving sideways works as a dodge
    chest.addScaledVector(new Vector3(this.player.vel.x, 0, this.player.vel.z), lead * 0.5);
    const dir = chest.sub(pos).normalize();
    const from = pos.clone().addScaledVector(dir, d.prop.half.x + 0.12);
    this.bolts.push({ pos: from, prev: from.clone(), vel: dir.multiplyScalar(t.shotSpeed), life: 3 });
    this.emit({ type: 'bolt', pos: from.clone() });
    return false;
  }

  private sees(from: Vector3, eye: Vector3): boolean {
    const dir = eye.clone().sub(from);
    const dist = dir.length();
    return this.physics.ray(from, dir.divideScalar(dist), dist, true) === null;
  }

  private moveBolts(): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.prev.copy(b.pos);
      b.life -= TICK;
      const step = b.vel.length() * TICK;
      const dir = b.vel.clone().normalize();
      const p = this.player;
      const w = TUNING.player.halfWidth + 0.05;
      const body: Box = { min: [p.pos.x - w, p.pos.y, p.pos.z - w], max: [p.pos.x + w, p.pos.y + p.height, p.pos.z + w] };
      const hit = this.physics.ray(b.pos, dir, step);
      const next = b.pos.clone().addScaledVector(dir, hit?.distance ?? step);
      if (inBox(body, next) || inBox(body, b.pos.clone().lerp(next, 0.5))) {
        this.hitPlayer(TUNING.drone.shotDamage, b.vel);
      } else if (hit) {
        this.emit({ type: 'boltHit', pos: hit.point, normal: hit.normal });
        if (hit.prop) {
          hit.prop.body.applyImpulseAtPoint(dir.multiplyScalar(12), hit.point, true);
          this.hitProp(hit.prop);
        }
      } else if (b.life > 0) {
        b.pos.copy(next);
        continue;
      }
      this.bolts.splice(i, 1);
    }
  }
}
