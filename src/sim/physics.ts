import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { SURFACES, type Surface } from '../config/surfaces';
import { TICK, TUNING } from '../config/tuning';
import { Prop, type PropType } from './prop';
import type { Water } from './water';

export { RAPIER };

export interface TraceHit {
  collider: RAPIER.Collider;
  prop: Prop | null;
  point: Vector3;
  normal: Vector3;
  distance: number;
}

export interface ContactForce {
  prop: Prop;
  other: Prop | null;
  otherSurface: Surface;
  otherCollider: RAPIER.Collider;
  impulse: number;
}

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const { EXCLUDE_KINEMATIC, ONLY_FIXED, EXCLUDE_SENSORS } = RAPIER.QueryFilterFlags;

let ready: Promise<void> | null = null;
export function initPhysics(): Promise<void> {
  return (ready ??= RAPIER.init());
}

/** Thin wrapper over the Rapier world: bodies, traces, contacts. */
export class Physics {
  readonly world: RAPIER.World;
  readonly props: Prop[] = [];
  /** Collider handles the player passes through: the held prop, and released props that still overlap. */
  readonly ghosts = new Set<number>();
  /** The prop under the player's feet. Its weight is applied by hand, so the solver skips the pair. */
  groundProp: Prop | null = null;
  water: Water | null = null;

  private readonly byCollider = new Map<number, Prop>();
  private readonly staticSurface = new Map<number, Surface>();
  private readonly events = new RAPIER.EventQueue(true);
  private readonly boxes = new Map<number, RAPIER.Cuboid>();
  private playerHandle = -1;

  private readonly hooks: RAPIER.PhysicsHooks = {
    filterContactPair: (a, b) => {
      const other = a === this.playerHandle ? b : a;
      if (this.ghosts.has(other) || (this.groundProp && this.byCollider.get(other) === this.groundProp)) return null;
      return RAPIER.SolverFlags.COMPUTE_IMPULSE;
    },
    filterIntersectionPair: () => true,
  };

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -TUNING.world.gravity, z: 0 });
    this.world.timestep = TICK;
    this.world.integrationParameters.maxCcdSubsteps = 4;
  }

  addStatic(desc: RAPIER.ColliderDesc, surface: Surface): RAPIER.Collider {
    const s = SURFACES[surface];
    const c = this.world.createCollider(desc.setFriction(s.friction).setRestitution(s.restitution));
    this.staticSurface.set(c.handle, surface);
    return c;
  }

  addProp(type: PropType, pos: Vector3, rot = new Quaternion(), grabbable = true): Prop {
    const s = type.shape;
    const surface = SURFACES[type.surface];
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setRotation(rot)
        .setLinearDamping(0)
        .setAngularDamping(0.4),
    );
    const desc =
      s.kind === 'box' ? RAPIER.ColliderDesc.cuboid(...s.half) : RAPIER.ColliderDesc.cylinder(s.halfHeight, s.radius);
    const collider = this.world.createCollider(
      desc
        .setMass(type.mass)
        .setFriction(surface.friction)
        .setRestitution(surface.restitution)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(type.mass * TUNING.world.gravity * 3 + 40),
      body,
    );
    body.recomputeMassPropertiesFromColliders();
    const prop = new Prop(this.props.length, type, body, collider, grabbable);
    this.props.push(prop);
    this.byCollider.set(collider.handle, prop);
    for (const { half, at } of type.extra ?? []) {
      const c = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(...half).setTranslation(...at).setDensity(0).setFriction(surface.friction).setRestitution(0), body,
      );
      this.byCollider.set(c.handle, prop);
    }
    return prop;
  }

  setActive(prop: Prop, active: boolean): void {
    if (!active) this.setFree(prop);
    prop.active = active;
    prop.body.setEnabled(active);
  }

  /** Nail a prop in place where it is. */
  setFixed(prop: Prop): void {
    prop.fixed = true;
    prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
  }

  /** Undo setFixed(), or pull a blade out of another prop. */
  setFree(prop: Prop): void {
    if (prop.joint) this.world.removeImpulseJoint(prop.joint, true);
    prop.joint = null;
    if (!prop.fixed) return;
    prop.fixed = false;
    prop.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
  }

  setPlayerCollider(c: RAPIER.Collider): void {
    this.playerHandle = c.handle;
    c.setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS);
  }

  propOf(c: RAPIER.Collider): Prop | null {
    return this.byCollider.get(c.handle) ?? null;
  }

  surfaceOf(c: RAPIER.Collider): Surface {
    return this.propOf(c)?.type.surface ?? this.staticSurface.get(c.handle) ?? 'concrete';
  }

  step(onForce: (f: ContactForce) => void): void {
    this.world.gravity.y = -TUNING.world.gravity;
    this.world.step(this.events, this.hooks);
    for (const p of this.props) if (p.active) p.sync();
    this.events.drainContactForceEvents((e) => {
      const impulse = e.totalForceMagnitude() * TICK;
      const a = this.world.getCollider(e.collider1());
      const b = this.world.getCollider(e.collider2());
      if (!a || !b) return;
      const pa = this.propOf(a);
      const pb = this.propOf(b);
      if (pa) onForce({ prop: pa, other: pb, otherSurface: this.surfaceOf(b), otherCollider: b, impulse });
      else if (pb) onForce({ prop: pb, other: null, otherSurface: this.surfaceOf(a), otherCollider: a, impulse });
    });
  }

  /** Ray against everything except the player. `dir` must be unit length. */
  ray(origin: Vector3, dir: Vector3, range: number, staticOnly = false): TraceHit | null {
    const flags = (staticOnly ? ONLY_FIXED : EXCLUDE_KINEMATIC) | EXCLUDE_SENSORS;
    const hit = this.world.castRayAndGetNormal(new RAPIER.Ray(origin, dir), range, true, flags);
    if (!hit) return null;
    return {
      collider: hit.collider,
      prop: this.propOf(hit.collider),
      point: origin.clone().addScaledVector(dir, hit.timeOfImpact),
      normal: new Vector3().copy(hit.normal as Vector3),
      distance: hit.timeOfImpact,
    };
  }

  /** Axis-aligned box swept along a ray, ignoring the player. */
  box(origin: Vector3, dir: Vector3, half: number, range: number): TraceHit | null {
    let shape = this.boxes.get(half);
    if (!shape) this.boxes.set(half, (shape = new RAPIER.Cuboid(half, half, half)));
    const hit = this.world.castShape(origin, IDENTITY, dir, shape, 0, range, true, EXCLUDE_KINEMATIC | EXCLUDE_SENSORS);
    if (!hit) return null;
    return {
      collider: hit.collider,
      prop: this.propOf(hit.collider),
      point: new Vector3().copy(hit.witness1 as Vector3),
      normal: new Vector3().copy(hit.normal1 as Vector3),
      distance: hit.time_of_impact,
    };
  }

  /** Colliders in actual contact with this one, each with the contact normal pointing toward `c`. */
  touching(c: RAPIER.Collider, slop = 0.01): { collider: RAPIER.Collider; normal: Vector3 }[] {
    const near: RAPIER.Collider[] = [];
    this.world.contactPairsWith(c, (o) => near.push(o));
    const out: { collider: RAPIER.Collider; normal: Vector3 }[] = [];
    for (const o of near) {
      if (o.handle === this.playerHandle) continue;
      this.world.contactPair(c, o, (m, flipped) => {
        for (let i = 0; i < m.numContacts(); i++) {
          if (m.contactDist(i) > slop) continue;
          const n = new Vector3().copy(m.normal() as Vector3);
          // The manifold normal points from shape 1 to shape 2.
          out.push({ collider: o, normal: flipped ? n : n.negate() });
          return;
        }
      });
    }
    return out;
  }
}
