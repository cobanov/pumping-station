import { Vector3, Vector4 } from 'three/webgpu';
import type { Physics } from '../sim/physics';
import { sampleProbes, type ProbeGrid } from '../shared/probes';
import { pointFalloff, type RoomData } from '../shared/room';

export const LIGHT_SLOTS = 4;
/** Seconds for ambient and shadowing to catch up when a prop moves. */
const SMOOTH = 0.18;
/** Seconds without moving before a prop counts as settled. */
const REST = 1.2;
/** Lights weaker than this are not worth a ray. */
const FAINT = 0.008;

interface LocalLight {
  /** xyz is a position when w is 1, or the direction toward the light when w is 0. */
  at: Vector4;
  color: Vector3;
}

/** Sun and point lights of a room. Area lights are already in the probes. */
export function localLights(room: RoomData): LocalLight[] {
  const out: LocalLight[] = [];
  for (const l of room.lights) {
    if (l.kind === 'sun') out.push({ at: new Vector4(-l.dir[0], -l.dir[1], -l.dir[2], 0), color: new Vector3(...l.color) });
    if (l.kind === 'point') out.push({ at: new Vector4(...l.pos, 1), color: new Vector3(...l.color) });
  }
  return out;
}

const dir = new Vector3();

/** Lighting of one moving object: a smoothed ambient cube and its strongest visible local lights. */
export class PropLight {
  readonly cube = Array.from({ length: 6 }, () => new Vector3());
  readonly slots = Array.from({ length: LIGHT_SLOTS }, () => ({ at: new Vector4(0, 1, 0, 0), color: new Vector3() }));
  /** How much of each light gets through, 0 to 1, smoothed. */
  readonly seen: number[];
  private readonly current = new Float32Array(18);
  private readonly wanted = new Float32Array(18);
  private started = false;
  private readonly last = new Vector3(Infinity);
  private still = 0;
  /** Spreads the checks of resting props over time, so they do not all land in one frame. */
  private readonly phase = Math.random();

  constructor(private readonly grid: ProbeGrid, private readonly lights: LocalLight[], private readonly physics: Physics) {
    this.seen = lights.map(() => 0);
  }

  update(p: Vector3, dt: number): void {
    // Once a prop has settled its light only needs an occasional look, for doors that open nearby.
    this.still = this.last.distanceToSquared(p) > 1e-6 ? 0 : this.still + dt;
    this.last.copy(p);
    if (this.still > REST) {
      if (this.still < REST + 1 + this.phase) return;
      this.still = REST - 0.2;
    }
    const k = this.started ? 1 - Math.exp(-dt / SMOOTH) : 1;
    this.started = true;
    sampleProbes(this.grid, [p.x, p.y, p.z], this.wanted);
    for (let i = 0; i < 18; i++) this.current[i] += (this.wanted[i] - this.current[i]) * k;
    this.cube.forEach((c, i) => c.fromArray(this.current, i * 3));

    const ranked = this.lights.map((l, i) => {
      const far = l.at.w === 0;
      dir.set(l.at.x, l.at.y, l.at.z);
      if (!far) dir.sub(p);
      const dist = far ? 60 : dir.length();
      dir.normalize();
      const bright = (far ? 1 : pointFalloff(dist * dist)) * Math.max(l.color.x, l.color.y, l.color.z);
      const clear = bright > FAINT && this.physics.ray(p, dir, dist, true) === null ? 1 : 0;
      this.seen[i] += (clear - this.seen[i]) * k;
      return { l, i, power: this.seen[i] * bright };
    });
    ranked.sort((a, b) => b.power - a.power);
    this.slots.forEach((s, i) => {
      const r = ranked[i];
      if (!r) return;
      s.at.copy(r.l.at);
      s.color.copy(r.l.color).multiplyScalar(this.seen[r.i]);
    });
  }
}
