import { MathUtils, Quaternion, Vector3 } from 'three';
import { TICK, TUNING } from '../config/tuning';
import { RAPIER, type Physics, type TraceHit } from './physics';
import type { Player } from './player';
import type { Prop } from './prop';

export interface GunInput {
  /** Left mouse went down since the last tick. */
  primaryPressed: boolean;
  secondaryPressed: boolean;
  secondaryDown: boolean;
}

export type DropReason = 'button' | 'error' | 'stood-on' | 'reset';

export type GunEvent =
  | { type: 'grab'; prop: Prop }
  | { type: 'drop'; prop: Prop; reason: DropReason }
  | { type: 'launch'; prop: Prop }
  | { type: 'punt'; prop: Prop; point: Vector3 }
  | { type: 'pull'; prop: Prop }
  | { type: 'dry' };

interface Held {
  prop: Prop;
  /** Prop orientation relative to player yaw. */
  relRot: Quaternion;
  linearDamping: number;
  angularDamping: number;
  gravityScale: number;
  friction: number;
  /** Time left without friction after touching static geometry. */
  scrape: number;
  since: number;
  error: number;
  contactFactor: number;
  /** False until the first velocity has been set. */
  driven: boolean;
}

const UP = new Vector3(0, 1, 0);
const { degToRad, clamp } = MathUtils;

export function smoothstep(x: number, a: number, b: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function launchSpeed(mass: number): number {
  const l = TUNING.launch;
  return l.speedLight + (l.speedHeavy - l.speedLight) * smoothstep(mass, l.massLight, l.massHeavy);
}

export class GravityGun {
  held: Held | null = null;
  /** A prop that a right click would grab or pull right now. */
  candidate: Prop | null = null;
  candidateInRange = false;
  readonly targetPos = new Vector3();
  readonly targetRot = new Quaternion();
  rawError = 0;
  blocked = false;

  private time = 0;
  private readyAt = 0;
  private nextPull = 0;
  private needRelease = false;

  constructor(
    private readonly physics: Physics,
    private readonly player: Player,
    private readonly emit: (e: GunEvent) => void,
    private readonly random: () => number = Math.random,
  ) {}

  get cooling(): boolean {
    return this.time < this.readyAt;
  }

  tick(input: GunInput): void {
    this.time += TICK;
    if (!input.secondaryDown) this.needRelease = false;

    if (this.held) {
      if (input.primaryPressed) this.launch();
      else if (input.secondaryPressed) {
        this.release('button');
        this.needRelease = true;
      } else if (this.player.groundProp === this.held.prop) this.release('stood-on');
    } else if (!this.cooling) {
      if (input.primaryPressed) this.punt();
      else if (input.secondaryDown && !this.needRelease) this.tryGrab(input.secondaryPressed);
    }

    if (this.held) this.drive(this.held);
    this.updateCandidate();
  }

  // Finding a prop

  /** Ray, then a small box, then the nearest visible prop in a cone. */
  findTarget(): { prop: Prop; distance: number } | null {
    const g = TUNING.grab;
    const eye = this.player.eye();
    const dir = this.player.forward();
    let hit: TraceHit | null = this.physics.ray(eye, dir, g.traceRange);
    if (!hit?.prop) hit = this.physics.box(eye, dir, g.boxHalfExtent, g.traceRange);
    if (hit?.prop) return { prop: hit.prop, distance: hit.distance };

    let best: Prop | null = null;
    let bestDist = g.grabRange;
    const to = new Vector3();
    for (const p of this.physics.props) {
      if (!p.active || !this.canGrab(p)) continue;
      to.copy(p.pos).sub(eye);
      const d = to.length();
      if (d > bestDist || d < 1e-4) continue;
      to.divideScalar(d);
      if (to.dot(dir) <= g.coneDot) continue;
      if (this.physics.ray(eye, to, d)?.prop !== p) continue;
      best = p;
      bestDist = d;
    }
    return best && { prop: best, distance: bestDist };
  }

  private canGrab(p: Prop): boolean {
    return p.grabbable && p.mass <= TUNING.grab.maxMass && p !== this.player.groundProp;
  }

  private updateCandidate(): void {
    const t = this.held || this.cooling ? null : this.findTarget();
    this.candidate = t && this.canGrab(t.prop) ? t.prop : null;
    this.candidateInRange = !!this.candidate && t!.distance <= TUNING.grab.grabRange;
  }

  private tryGrab(justPressed: boolean): void {
    const g = TUNING.grab;
    const t = this.findTarget();
    if (!t || !this.canGrab(t.prop)) {
      if (justPressed) this.emit({ type: 'dry' });
      return;
    }
    if (t.distance <= g.grabRange) {
      this.grab(t.prop);
      return;
    }
    if (this.time < this.nextPull) return;
    this.nextPull = this.time + g.pullInterval - 1e-6;
    let j = g.pullImpulse;
    if (t.prop.mass < g.pullFullMass) j *= (t.prop.mass + g.pullMassBias) / g.pullFullMass;
    this.physics.setFree(t.prop);
    const toEye = this.player.eye().sub(t.prop.pos).normalize();
    t.prop.body.applyImpulse(toEye.multiplyScalar(j), true);
    limitSpeed(t.prop);
    this.emit({ type: 'pull', prop: t.prop });
  }

  // Holding

  grab(prop: Prop): void {
    const b = prop.body;
    this.physics.setFree(prop);
    this.held = {
      prop,
      // Blades are always carried flat.
      relRot: prop.type.blade ? new Quaternion() : this.yawRot().invert().multiply(prop.rot),
      linearDamping: b.linearDamping(),
      angularDamping: b.angularDamping(),
      gravityScale: b.gravityScale(),
      friction: prop.collider.friction(),
      scrape: 0,
      since: this.time,
      error: 0,
      contactFactor: 1,
      driven: false,
    };
    setMass(prop, TUNING.hold.mass);
    b.setLinearDamping(0);
    b.setAngularDamping(TUNING.hold.angularDamping);
    // The drive replaces velocity every step, so gravity would only show up as sag.
    b.setGravityScale(0, true);
    b.enableCcd(true);
    this.physics.ghosts.add(prop.collider.handle);
    this.player.heldHandle = prop.collider.handle;
    this.player.carriedMass = prop.mass;
    this.emit({ type: 'grab', prop });
  }

  private yawRot(): Quaternion {
    return new Quaternion().setFromAxisAngle(UP, this.player.yaw);
  }

  /** Where the prop center should be this step. */
  private updateTarget(h: Held): void {
    const c = TUNING.hold;
    const limit = degToRad(c.maxPitch);
    const dir = this.player.forward(new Vector3(), clamp(this.player.pitch, -limit, limit));
    const eye = this.player.eye();
    const r = c.radiusBase + h.prop.extentAlong(dir) + (h.prop.type.blade ? c.bladeExtra : 0);
    const ray = c.baseDistance + 2 * r;
    const hit = this.physics.ray(eye, dir, ray, true);
    this.blocked = !!hit && hit.distance < ray * 0.5;
    this.targetPos.copy(eye).addScaledVector(dir, this.blocked ? c.blockedScale * r : c.baseDistance + r);
    this.targetRot.copy(this.yawRot()).multiply(h.relRot);
  }

  private drive(h: Held): void {
    const c = TUNING.hold;
    const { body, collider } = h.prop;
    const contacts = this.physics.touching(collider);

    // What the last step failed to reach. Measuring against the new target would count view motion as error,
    // and a prop in open air is only catching up after a fast flick, so neither may drop it.
    if (h.driven) {
      this.rawError = h.prop.pos.distanceTo(this.targetPos);
      const e = contacts.length > 0 ? this.rawError : Math.min(this.rawError, h.error);
      h.error += (e - h.error) * Math.min(1, TICK / c.errorSmoothing);
    }
    if (this.time - h.since < c.dropGrace) h.error = Math.min(h.error, c.dropError);
    else if (h.error > c.dropError) {
      this.release('error');
      this.needRelease = true;
      return;
    }

    this.updateTarget(h);
    h.driven = true;
    const delta = this.targetPos.clone().sub(h.prop.pos);

    const heavy = contacts.some(({ collider: o }) => {
      const p = this.physics.propOf(o);
      return p ? p.mass > h.prop.mass : true;
    });
    const step = c.contactFactorRate * TICK;
    h.contactFactor = clamp(h.contactFactor + (heavy ? -step : step), c.contactFactorMin, 1);

    const v = delta.divideScalar(TICK).clampLength(0, c.maxSpeed);
    // Full drive speed into a wall makes friction stick and slip, and the prop rocks by centimeters.
    // Push hard at first, which twists long props through doorways, then lean gently once settled.
    const ease = (h.contactFactor - c.contactFactorMin) / (1 - c.contactFactorMin);
    const press = c.pressSpeed + (c.maxSpeed - c.pressSpeed) * ease;
    const walls = contacts.filter((t) => !this.physics.propOf(t.collider));
    for (const { normal } of walls) {
      const excess = -v.dot(normal) - press;
      if (excess > 0) v.addScaledVector(normal, excess);
    }
    h.scrape = walls.length > 0 ? c.scrapeTime : h.scrape - TICK;
    setFriction(h.prop, h.scrape > 0 ? 0 : h.friction);
    body.setLinvel(v, true);

    const q = this.targetRot.clone().multiply(h.prop.rot.clone().invert());
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const s = Math.hypot(q.x, q.y, q.z);
    const spin = new Vector3();
    if (s > 1e-6) {
      const rate = (2 * Math.atan2(s, q.w)) / TICK;
      const cap = degToRad(c.maxSpin) * h.contactFactor ** 3;
      spin.set(q.x, q.y, q.z).multiplyScalar(Math.min(rate, cap) / s);
    }
    body.setAngvel(spin, true);
  }

  /** Give the prop its own mass and damping back. */
  private letGo(): Prop {
    const h = this.held!;
    const b = h.prop.body;
    setMass(h.prop, h.prop.mass);
    setFriction(h.prop, h.friction);
    b.setLinearDamping(h.linearDamping);
    b.setAngularDamping(h.angularDamping);
    b.setGravityScale(h.gravityScale, true);
    this.held = null;
    this.rawError = 0;
    this.player.heldHandle = -1;
    this.player.carriedMass = null;
    return h.prop;
  }

  release(reason: DropReason): void {
    if (!this.held) return;
    const g = TUNING.grab;
    const prop = this.letGo();
    const v = new Vector3().copy(prop.body.linvel() as Vector3).clampLength(0, g.releaseMaxSpeed);
    const w = new Vector3().copy(prop.body.angvel() as Vector3).clampLength(0, degToRad(g.releaseMaxSpin));
    prop.body.setLinvel(v, true);
    prop.body.setAngvel(w, true);
    this.emit({ type: 'drop', prop, reason });
  }

  // Shooting

  private launch(): void {
    const prop = this.letGo();
    const max = degToRad(TUNING.launch.maxSpin);
    const spin = () => (this.random() * 2 - 1) * max;
    prop.body.setLinvel(this.player.forward().multiplyScalar(launchSpeed(prop.mass)), true);
    if (prop.type.blade) prop.body.setAngvel(UP.clone().applyQuaternion(prop.rot).multiplyScalar(degToRad(TUNING.blade.spin)), true);
    else prop.body.setAngvel({ x: spin(), y: spin(), z: spin() }, true);
    prop.body.enableCcd(true);
    this.readyAt = this.time + TUNING.feedback.cooldown;
    this.emit({ type: 'launch', prop });
  }

  private punt(): void {
    const c = TUNING.punt;
    const eye = this.player.eye();
    const dir = this.player.forward();
    const ray = this.physics.ray(eye, dir, c.range);
    const box = this.physics.box(eye, dir, c.boxHalfExtent, c.range);
    const canPunt = (p?: Prop | null) => !!p && (p.grabbable || !!p.type.puntable);
    const hit = canPunt(box?.prop) ? box : ray;
    const prop = hit?.prop;
    if (!hit || !prop || !canPunt(prop)) {
      this.emit({ type: 'dry' });
      return;
    }
    // A box face touches a flat side anywhere in the overlap. The view ray gives the true aim point.
    const point = ray?.prop === prop ? ray.point : hit.point;
    if (dir.y < 0) dir.y *= c.downwardScale;
    this.physics.setFree(prop);
    const b = prop.body;
    b.applyImpulse(dir.clone().multiplyScalar(c.centerImpulse), true);
    b.applyImpulseAtPoint(dir.multiplyScalar(c.pointImpulsePerKg * Math.min(prop.mass, c.pointMaxMass)), point, true);
    limitSpeed(prop);
    b.enableCcd(true);
    this.readyAt = this.time + TUNING.feedback.cooldown;
    this.emit({ type: 'punt', prop, point });
  }
}

function setMass(prop: Prop, mass: number): void {
  prop.collider.setMass(mass);
  prop.body.recomputeMassPropertiesFromColliders();
}

function setFriction(prop: Prop, friction: number): void {
  if (prop.collider.friction() === friction) return;
  prop.collider.setFriction(friction);
  prop.collider.setFrictionCombineRule(
    friction === 0 ? RAPIER.CoefficientCombineRule.Min : RAPIER.CoefficientCombineRule.Average,
  );
}

function limitSpeed(prop: Prop): void {
  const v = new Vector3().copy(prop.body.linvel() as Vector3);
  const max = TUNING.props.maxSpeed;
  if (v.lengthSq() > max * max) prop.body.setLinvel(v.setLength(max), true);
}
