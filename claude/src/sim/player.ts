import { Vector3 } from 'three';
import { TICK, TUNING } from '../config/tuning';
import { RAPIER, type Physics } from './physics';
import type { Prop } from './prop';

export interface MoveInput {
  forward: number;
  right: number;
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
}

/** Gap kept between the hull and any surface, so sweeps never start in contact. */
const SKIN = 0.004;
const GROUND_PROBE = 0.05;
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = new Vector3(0, -1, 0);

interface SweepHit {
  fraction: number;
  normal: Vector3;
  point: Vector3;
  prop: Prop | null;
}

/**
 * Box hull moved by sweep and slide, with ground friction and capped air acceleration.
 * A kinematic body follows the hull so props bounce off the player.
 */
export class Player {
  /** Center of the feet. */
  readonly pos = new Vector3();
  readonly prevEye = new Vector3();
  readonly currEye = new Vector3();
  readonly vel = new Vector3();
  yaw = 0;
  pitch = 0;
  onGround = false;
  crouched = false;
  groundProp: Prop | null = null;
  /** Set by the gravity gun. Null when nothing is carried. */
  carriedMass: number | null = null;

  jumped = false;
  landedSpeed = 0;
  stepped = false;
  /** Depth of the feet under water. 0 when dry. */
  depth = 0;
  swimming = false;
  /** Speed when the player last hit the water, for one tick. */
  splashed = 0;

  private eyeHeight = TUNING.player.eye;
  private viewOffset = 0;
  private jumpHeld = false;
  private stride = 0;
  private hop = 0;
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private shape: RAPIER.Cuboid;

  constructor(private readonly physics: Physics) {
    const { halfWidth, height } = TUNING.player;
    this.shape = new RAPIER.Cuboid(halfWidth, height / 2, halfWidth);
    this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = physics.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfWidth, height / 2, halfWidth).setFriction(0.3),
      this.body,
    );
    physics.setPlayerCollider(this.collider);
  }

  get height(): number {
    return this.crouched ? TUNING.player.crouchHeight : TUNING.player.height;
  }

  eye(out = new Vector3()): Vector3 {
    return out.copy(this.pos).setY(this.pos.y + this.eyeHeight + this.viewOffset);
  }

  forward(out = new Vector3(), pitch = this.pitch): Vector3 {
    const c = Math.cos(pitch);
    return out.set(-Math.sin(this.yaw) * c, Math.sin(pitch), -Math.cos(this.yaw) * c);
  }

  teleport(pos: Vector3, yaw: number, pitch = 0): void {
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = pitch;
    this.viewOffset = 0;
    this.groundProp = null;
    this.onGround = false;
    this.hop = this.depth = 0;
    this.swimming = false;
    this.physics.groundProp = null;
    this.body.setTranslation(this.center(), true);
    this.eye(this.currEye);
    this.prevEye.copy(this.currEye);
  }

  maxSpeed(sprint: boolean): number {
    const p = TUNING.player;
    let s = sprint ? p.sprintSpeed : p.walkSpeed;
    if (this.carriedMass !== null) {
      s = p.walkSpeed + (p.carrySpeedHeavy - p.walkSpeed) * Math.min(this.carriedMass / p.carryMassHeavy, 1);
    }
    if (this.depth > 0.4) s *= TUNING.water.wadeScale;
    return this.crouched && this.onGround ? s * p.crouchSpeedScale : s;
  }

  tick(input: MoveInput): void {
    const p = TUNING.player;
    this.jumped = false;
    this.stepped = false;
    this.landedSpeed = 0;
    this.prevEye.copy(this.currEye);

    this.releaseGhosts();
    this.updateCrouch(input.crouch);
    this.depenetrate();

    const wish = new Vector3(
      -Math.sin(this.yaw) * input.forward + Math.cos(this.yaw) * input.right,
      0,
      -Math.cos(this.yaw) * input.forward - Math.sin(this.yaw) * input.right,
    );
    if (wish.lengthSq() > 1) wish.normalize();
    const wishSpeed = wish.length() * this.maxSpeed(input.sprint);
    if (wish.lengthSq() > 0) wish.normalize();

    if (input.jump && !this.jumpHeld && this.onGround) {
      this.vel.y = p.jumpVelocity + Math.max(0, this.baseVelocity().y);
      this.onGround = false;
      this.groundProp = null;
      this.jumped = true;
    }
    this.jumpHeld = input.jump;

    const wasGrounded = this.onGround;
    this.updateWater();
    if (this.swimming && this.hop <= 0) {
      this.swim(input);
    } else if (this.hop > 0) {
      this.hop -= TICK;
      const f = this.forward(new Vector3(), 0);
      this.vel.set(f.x * 2, this.vel.y - TUNING.world.gravity * TICK, f.z * 2);
      this.slideMove(TICK);
    } else if (this.onGround) {
      this.vel.y = 0;
      this.applyFriction();
      this.accelerate(wish, wishSpeed, wishSpeed, p.groundAccel);
      this.walkMove();
    } else {
      this.accelerate(wish, wishSpeed, Math.min(wishSpeed, p.airSpeedCap), p.airAccel);
      this.vel.y -= TUNING.world.gravity * TICK * 0.5;
      this.slideMove(TICK);
      this.vel.y -= TUNING.world.gravity * TICK * 0.5;
    }
    if (this.swimming) {
      this.onGround = false;
      this.groundProp = this.physics.groundProp = null;
    } else this.updateGround(wasGrounded && !this.jumped);
    this.applyWeight();

    const tau = Math.max(p.crouchTime / 3, 1e-3);
    this.eyeHeight += ((this.crouched ? p.crouchEye : p.eye) - this.eyeHeight) * (1 - Math.exp(-TICK / tau));
    this.viewOffset *= Math.exp(-TICK / 0.06);
    this.body.setNextKinematicTranslation(this.center());
    this.eye(this.currEye);

    if (this.onGround) {
      this.stride += Math.hypot(this.vel.x, this.vel.z) * TICK;
      if (this.stride > 2.1) {
        this.stride = 0;
        this.stepped = true;
      }
    }
  }

  private updateWater(): void {
    const s = this.physics.water?.surfaceAt(this.pos.x, this.pos.y, this.pos.z) ?? null;
    const before = this.depth;
    this.depth = s === null ? 0 : Math.max(0, s - this.pos.y);
    this.splashed = before === 0 && this.depth > 0 ? Math.max(0.5, -this.vel.y) : 0;
    this.swimming = this.depth > TUNING.water.swimDepth;
    if (this.depth === 0) this.hop = Math.min(this.hop, 0.25);
  }

  /** Swim where the view points. Jump rises, crouch dives. Without input the player drifts up and floats. */
  private swim(input: MoveInput): void {
    const w = TUNING.water;
    const surface = this.pos.y + this.depth;
    const above = this.eye().y - surface;
    const wish = this.forward().multiplyScalar(input.forward);
    wish.x += Math.cos(this.yaw) * input.right;
    wish.z -= Math.sin(this.yaw) * input.right;
    wish.y += Number(input.jump) - Number(input.crouch);
    const idle = wish.lengthSq() < 1e-4;
    if (idle && above < 0.05) wish.y = 0.35;
    if (!idle && wish.lengthSq() > 1) wish.normalize();
    // The head stays just above the surface.
    if (above > 0.1) wish.y = Math.min(wish.y, 0);

    this.vel.multiplyScalar(Math.max(0, 1 - w.swimFriction * TICK));
    const want = wish.multiplyScalar(w.swimSpeed);
    this.vel.add(want.sub(this.vel).clampLength(0, 14 * TICK));
    if (above > 0.1) this.vel.y -= TUNING.world.gravity * TICK * Math.min(1, (above - 0.1) * 3);

    const before = this.pos.clone();
    this.walkMove();
    const moved = Math.hypot(this.pos.x - before.x, this.pos.z - before.z);
    if (input.forward > 0 && above > -0.35 && moved < 0.35 * w.swimSpeed * TICK) this.tryHop(surface);
  }

  /** Climb out over a low edge straight ahead. */
  private tryHop(surface: number): void {
    const top = surface + TUNING.water.hopHeight + 0.06;
    const f = this.forward(new Vector3(), 0);
    const over = new Vector3(this.pos.x, top, this.pos.z);
    if (!this.fits(over, this.crouched)) return;
    over.addScaledVector(f, 0.55);
    if (!this.fits(over, this.crouched) || !this.sweep(over, new Vector3(0, -TUNING.water.hopHeight - 0.4, 0))) return;
    this.vel.set(0, Math.sqrt(2 * TUNING.world.gravity * (top - this.pos.y)) + 0.2, 0);
    this.hop = 0.8;
  }

  private center(at = this.pos): Vector3 {
    return new Vector3(at.x, at.y + this.height / 2, at.z);
  }

  private solid = (c: RAPIER.Collider): boolean => c.handle !== this.collider.handle && !this.physics.ghosts.has(c.handle);

  private sweep(from: Vector3, delta: Vector3): SweepHit | null {
    const len = delta.length();
    if (len < 1e-7) return null;
    const dir = delta.clone().divideScalar(len);
    const reach = len + SKIN * 4;
    const hit = this.physics.world.castShape(
      this.center(from), IDENTITY, dir, this.shape, 0, reach, false,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, this.solid,
    );
    if (!hit) return null;
    const normal = new Vector3().copy(hit.normal1 as Vector3);
    const into = -normal.dot(dir);
    if (into <= 1e-4) return null;
    const travel = Math.max(0, hit.time_of_impact - SKIN / Math.max(into, 0.1));
    if (travel >= len) return null;
    return {
      fraction: travel / len,
      normal,
      point: new Vector3().copy(hit.witness1 as Vector3),
      prop: this.physics.propOf(hit.collider),
    };
  }

  private applyFriction(): void {
    const p = TUNING.player;
    const speed = Math.hypot(this.vel.x, this.vel.z);
    if (speed < 0.02) {
      this.vel.x = this.vel.z = 0;
      return;
    }
    const drop = Math.max(speed, p.stopSpeed) * p.friction * TICK;
    const k = Math.max(0, speed - drop) / speed;
    this.vel.x *= k;
    this.vel.z *= k;
  }

  /** Adds speed only along the wish direction, up to `cap`. The cap is what gives air control. */
  private accelerate(dir: Vector3, wishSpeed: number, cap: number, accel: number): void {
    const add = cap - (this.vel.x * dir.x + this.vel.z * dir.z);
    if (add <= 0) return;
    const gain = Math.min(accel * wishSpeed * TICK, add);
    this.vel.x += dir.x * gain;
    this.vel.z += dir.z * gain;
  }

  private baseVelocity(): Vector3 {
    const g = this.groundProp;
    return g ? new Vector3().copy(g.body.velocityAtPoint(this.pos) as Vector3) : new Vector3();
  }

  /** Move along the ground, retrying from step height when something low is in the way. */
  private walkMove(): void {
    const base = this.baseVelocity();
    base.y = 0;
    this.vel.add(base);
    const startPos = this.pos.clone();
    const startVel = this.vel.clone();

    const blocker = this.slideMove(TICK);
    const canStep = blocker && (!blocker.prop || blocker.prop.mass > TUNING.player.blockStepMass);
    if (canStep) {
      const flatPos = this.pos.clone();
      const flatVel = this.vel.clone();
      const flatDist = Math.hypot(flatPos.x - startPos.x, flatPos.z - startPos.z);

      this.pos.copy(startPos);
      this.vel.copy(startVel);
      const up = new Vector3(0, TUNING.player.stepHeight, 0);
      const upHit = this.sweep(this.pos, up);
      const rise = up.y * (upHit?.fraction ?? 1);
      this.pos.y += rise;
      this.slideMove(TICK, false);
      const downHit = this.sweep(this.pos, new Vector3(0, -rise, 0));
      this.pos.y -= rise * (downHit?.fraction ?? 1);
      const stepDist = Math.hypot(this.pos.x - startPos.x, this.pos.z - startPos.z);
      if ((downHit && downHit.normal.y < TUNING.player.minGroundNormal) || stepDist <= flatDist + 1e-5) {
        this.pos.copy(flatPos);
        this.vel.copy(flatVel);
      } else {
        this.viewOffset -= this.pos.y - startPos.y;
        this.vel.y = 0;
      }
    }
    this.vel.sub(base);
  }

  /** Quake-style sweep and slide against up to four planes. Returns the first steep blocker. */
  private slideMove(dt: number, push = true): SweepHit | null {
    let left = dt;
    let first: SweepHit | null = null;
    const planes: Vector3[] = [];
    const original = this.vel.clone();
    const regained = new Vector3();

    for (let i = 0; i < 4 && left > 0; i++) {
      const delta = this.vel.clone().multiplyScalar(left);
      const hit = this.sweep(this.pos, delta);
      if (!hit) {
        this.pos.add(delta);
        break;
      }
      this.pos.addScaledVector(delta, hit.fraction);
      left *= 1 - hit.fraction;
      if (!first && hit.normal.y < TUNING.player.minGroundNormal) first = hit;

      if (push && hit.prop && Math.abs(hit.normal.y) < 0.7) {
        const into = -this.vel.dot(hit.normal);
        const kept = this.pushProp(hit.prop, hit.normal, into);
        regained.addScaledVector(hit.normal, -kept);
      }

      planes.push(hit.normal);
      this.clip(planes);
      if (this.vel.dot(original) <= 0) {
        this.vel.set(0, 0, 0);
        break;
      }
    }
    // Keep the speed the pushed prop is moving away with, so pushing feels continuous.
    this.vel.add(regained);
    return first;
  }

  private clip(planes: Vector3[]): void {
    const last = planes[planes.length - 1];
    this.vel.addScaledVector(last, -Math.min(0, this.vel.dot(last)));
    for (let i = 0; i < planes.length - 1; i++) {
      if (this.vel.dot(planes[i]) >= -1e-5) continue;
      if (planes.length > 2) {
        this.vel.set(0, 0, 0);
        return;
      }
      const crease = new Vector3().crossVectors(planes[i], last).normalize();
      this.vel.copy(crease.multiplyScalar(crease.dot(this.vel)));
    }
  }

  /** Shove a prop with a limited force. Returns the speed the player may keep toward it. */
  private pushProp(prop: Prop, normal: Vector3, into: number): number {
    if (into <= 0) return 0;
    const away = new Vector3(-normal.x, 0, -normal.z).normalize();
    const moving = away.dot(prop.body.linvel() as Vector3);
    const impulse = Math.min((into - moving) * prop.mass, TUNING.player.pushForce * TICK);
    if (impulse > 0) prop.body.applyImpulse(away.multiplyScalar(impulse), true);
    const after = moving + Math.max(0, impulse) / prop.mass;
    return Math.min(into, Math.max(0, after));
  }

  private updateGround(stick: boolean): void {
    const p = TUNING.player;
    const fallSpeed = -this.vel.y;
    const wasOnGround = this.onGround;
    this.onGround = false;
    this.groundProp = null;
    // Leaving the ground upward (a jump) must not snap back down.
    if (this.vel.y > 0.5 && !stick) {
      this.physics.groundProp = null;
      return;
    }
    const reach = stick ? p.stepHeight : GROUND_PROBE;
    const hit = this.sweep(this.pos, new Vector3(0, -reach, 0));
    if (hit && hit.normal.y >= p.minGroundNormal) {
      const drop = reach * hit.fraction;
      this.pos.addScaledVector(DOWN, drop);
      if (drop > 0.03) this.viewOffset += drop;
      this.onGround = true;
      this.hop = 0;
      this.groundProp = hit.prop;
      if (!wasOnGround) this.landedSpeed = fallSpeed;
      this.vel.y = 0;
    }
    this.physics.groundProp = this.groundProp;
  }

  /** The hull carries no solver weight, so press on the supporting prop directly. */
  private applyWeight(): void {
    const g = this.groundProp;
    if (!g) return;
    const j = TUNING.player.mass * (TUNING.world.gravity * TICK + Math.min(this.landedSpeed, 6) * 0.5);
    g.body.applyImpulseAtPoint({ x: 0, y: -j, z: 0 }, this.pos, true);
  }

  /** Push the hull out of anything that moved into it, such as a rising plank. */
  private depenetrate(): void {
    for (let i = 0; i < 4; i++) {
      const c = this.center();
      let moved = false;
      const near: RAPIER.Collider[] = [];
      this.physics.world.intersectionsWithShape(c, IDENTITY, this.shape, (o) => (near.push(o), true),
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, this.solid);
      for (const o of near) {
        const prop = this.physics.propOf(o);
        if (prop && prop !== this.groundProp && prop.mass < TUNING.player.blockStepMass) continue;
        const hit = o.contactShape(this.shape, this.center(), IDENTITY, 0);
        if (!hit || hit.distance >= 0) continue;
        this.pos.addScaledVector(hit.normal1 as Vector3, Math.min(-hit.distance + SKIN, 0.25));
        moved = true;
      }
      if (!moved) return;
    }
  }

  private updateCrouch(want: boolean): void {
    if (want === this.crouched) return;
    const p = TUNING.player;
    const diff = p.height - p.crouchHeight;
    if (want) {
      this.setHull(true);
      // In the air the feet come up instead of the head going down.
      if (!this.onGround) this.shiftFeet(diff);
      return;
    }
    const feet = this.onGround ? this.pos : this.pos.clone().setY(this.pos.y - diff);
    if (!this.fits(feet, false)) {
      if (this.onGround || !this.fits(this.pos, false)) return;
      this.setHull(false);
      return;
    }
    this.setHull(false);
    if (!this.onGround) this.shiftFeet(-diff);
  }

  private shiftFeet(dy: number): void {
    this.pos.y += dy;
    this.eyeHeight -= dy;
  }

  private setHull(crouched: boolean): void {
    this.crouched = crouched;
    const w = TUNING.player.halfWidth;
    this.shape = new RAPIER.Cuboid(w, this.height / 2, w);
    this.collider.setHalfExtents({ x: w, y: this.height / 2, z: w });
  }

  private fits(feet: Vector3, crouched: boolean): boolean {
    const p = TUNING.player;
    const h = crouched ? p.crouchHeight : p.height;
    const test = new RAPIER.Cuboid(p.halfWidth - 0.001, h / 2 - 0.001, p.halfWidth - 0.001);
    return !this.physics.world.intersectionWithShape(new Vector3(feet.x, feet.y + h / 2, feet.z), IDENTITY, test,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, this.solid);
  }

  /** The prop being carried stays a ghost. Others become solid once they clear the hull. */
  heldHandle = -1;
  private releaseGhosts(): void {
    for (const h of this.physics.ghosts) {
      if (h === this.heldHandle) continue;
      const c = this.physics.world.getCollider(h);
      const w = TUNING.player.halfWidth + SKIN * 2;
      const grown = new RAPIER.Cuboid(w, this.height / 2 + SKIN * 2, w);
      if (!c || !c.intersectsShape(grown, this.center(), IDENTITY)) this.physics.ghosts.delete(h);
    }
  }
}
