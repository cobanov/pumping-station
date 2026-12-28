import { Quaternion, Vector3 } from 'three';
import type { Surface } from '../config/surfaces';
import { TICK } from '../config/tuning';
import { inBox, type DoorData, type EncounterData, type LevelData, type PlateData, type SocketData } from '../shared/level';
import type { Drone } from './drones';
import { RAPIER, type ContactForce } from './physics';
import type { Prop } from './prop';
import type { Sim } from './sim';

export type LevelEvent =
  | { type: 'door'; pos: Vector3; opening: boolean }
  | { type: 'plate'; pos: Vector3 }
  | { type: 'socket'; pos: Vector3 }
  | { type: 'checkpoint'; index: number; name: string }
  | { type: 'wave'; wave: number; of: number }
  | { type: 'cleared' }
  | { type: 'respawn' }
  | { type: 'win'; time: number; deaths: number };

export interface Door {
  data: DoorData;
  collider: RAPIER.Collider;
  center: Vector3;
  /** 0 is shut, 1 is open. */
  t: number;
  prevT: number;
  open: boolean;
}

interface Encounter {
  data: EncounterData;
  wave: number;
  state: 'waiting' | 'running' | 'done';
  drones: Drone[];
  pause: number;
}

const REACH = 0.85;
export const PLATE_RADIUS = 0.55;
const WAVE_PAUSE = 2;
/** Speed at which something has to hit a plate. */
const PLATE_SPEED = 6;

/** Doors, plates, sockets, checkpoints, fights and hints of one level. */
export class LevelLogic {
  readonly doors: Door[] = [];
  readonly plates: { data: PlateData; collider: RAPIER.Collider; hit: boolean }[] = [];
  readonly sockets: { data: SocketData; rot: Quaternion; filled: boolean }[] = [];
  readonly encounters: Encounter[] = [];
  /** Things that have happened since the last checkpoint. Hints read these. */
  readonly flags = new Set<string>();
  checkpoint = 0;
  /** Seconds played, without pauses. */
  playTime = 0;
  deaths = 0;
  won = false;

  constructor(private readonly sim: Sim, readonly data: LevelData, surfaces: Record<string, Surface>) {
    const { physics } = sim;
    for (const d of data.doors) {
      const half = [0, 1, 2].map((i) => (d.max[i] - d.min[i]) / 2) as [number, number, number];
      const center = new Vector3(d.min[0] + half[0], d.min[1] + half[1], d.min[2] + half[2]);
      const collider = physics.addStatic(RAPIER.ColliderDesc.cuboid(...half).setTranslation(center.x, center.y, center.z), surfaces[d.material]);
      this.doors.push({ data: d, collider, center, t: 0, prevT: 0, open: false });
    }
    for (const p of data.plates) {
      const rot = facingRotation(p.facing);
      const collider = physics.addStatic(
        RAPIER.ColliderDesc.cuboid(PLATE_RADIUS, PLATE_RADIUS, 0.06).setTranslation(...p.pos).setRotation(rot), 'metal',
      );
      this.plates.push({ data: p, collider, hit: false });
    }
    for (const s of data.sockets) this.sockets.push({ data: s, rot: facingRotation(s.facing), filled: false });
    for (const e of data.encounters) this.encounters.push({ data: e, wave: 0, state: 'waiting', drones: [], pause: 0 });
  }

  /** Put the whole level into the state it has when a checkpoint is reached. */
  restore(index: number): void {
    const { sim, data } = this;
    this.checkpoint = index;
    this.flags.clear();
    this.won = false;
    for (const d of this.doors) {
      d.open = index > d.data.section;
      d.t = d.prevT = d.open ? 1 : 0;
      this.moveDoor(d);
    }
    for (const p of this.plates) p.hit = index > p.data.section;
    for (const s of this.sockets) {
      s.filled = false;
      const cell = sim.physics.props.find((p) => p.type.id === 'cell');
      if (cell && index > s.data.section) this.insert(s, cell);
    }
    for (const e of this.encounters) Object.assign(e, { state: index > e.data.section ? 'done' : 'waiting', wave: 0, drones: [], pause: 0 });
    const c = data.checkpoints[index];
    sim.player.teleport(new Vector3(...c.spawn), c.yaw);
  }

  tick(): void {
    const { sim, data, flags } = this;
    const { player } = sim;
    if (!this.won) this.playTime += TICK;

    for (const d of this.doors) {
      d.prevT = d.t;
      const goal = d.open ? 1 : 0;
      if (d.t === goal) continue;
      const step = TICK / d.data.time;
      d.t = d.open ? Math.min(1, d.t + step) : Math.max(0, d.t - step);
      this.moveDoor(d);
    }

    const c = data.checkpoints;
    for (let i = c.length - 1; i > this.checkpoint; i--) {
      if (!inBox(c[i], player.pos)) continue;
      this.checkpoint = i;
      flags.clear();
      sim.emit({ type: 'checkpoint', index: i, name: c[i].name });
      break;
    }

    for (const s of this.sockets) {
      if (s.filled) continue;
      const cell = sim.physics.props.find((p) => p.type.id === 'cell' && p.active && p.pos.distanceTo(new Vector3(...s.data.pos)) < REACH);
      if (!cell) continue;
      if (sim.gun.held?.prop === cell) sim.gun.release('reset');
      this.insert(s, cell);
      flags.add('socket');
      this.setDoor(s.data.opens, true);
      sim.emit({ type: 'socket', pos: new Vector3(...s.data.pos) });
    }

    for (const e of this.encounters) this.runEncounter(e);

    if (!this.won && inBox(data.exit, player.pos)) {
      this.won = true;
      sim.emit({ type: 'win', time: this.playTime, deaths: this.deaths });
    }
  }

  onForce(f: ContactForce): void {
    for (const p of this.plates) {
      if (p.hit || f.otherCollider.handle !== p.collider.handle || f.impulse / f.prop.mass < PLATE_SPEED) continue;
      p.hit = true;
      this.flags.add('plate');
      this.setDoor(p.data.opens, true);
      this.sim.emit({ type: 'plate', pos: new Vector3(...p.data.pos) });
    }
  }

  hint(): string | null {
    const h = this.data.hints.find(
      (x) => inBox(x, this.sim.player.pos) && (!x.after || this.flags.has(x.after)) && !(x.done && this.flags.has(x.done)),
    );
    return h?.text ?? null;
  }

  private insert(s: LevelLogic['sockets'][number], cell: Prop): void {
    s.filled = true;
    this.sim.physics.setFree(cell);
    cell.place(new Vector3(...s.data.pos), s.rot);
    cell.grabbable = false;
    this.sim.physics.setFixed(cell);
  }

  private setDoor(id: string, open: boolean): void {
    const d = this.doors.find((x) => x.data.id === id);
    if (!d || d.open === open) return;
    d.open = open;
    this.sim.emit({ type: 'door', pos: d.center.clone(), opening: open });
  }

  private moveDoor(d: Door): void {
    const s = d.data.slide;
    d.collider.setTranslation({ x: d.center.x + s[0] * d.t, y: d.center.y + s[1] * d.t, z: d.center.z + s[2] * d.t });
    const near = Math.max(d.data.max[0] - d.data.min[0], d.data.max[1] - d.data.min[1], d.data.max[2] - d.data.min[2]) + 1;
    for (const p of this.sim.physics.props) if (p.active && !p.fixed && p.pos.distanceTo(d.center) < near) p.body.wakeUp();
  }

  private runEncounter(e: Encounter): void {
    const { sim } = this;
    const { data } = e;
    if (e.state === 'waiting' && this.checkpoint === data.section && inBox(data.trigger, sim.player.pos)) {
      e.state = 'running';
      e.pause = 0.6;
      if (data.closes) this.setDoor(data.closes, false);
      this.flags.add('fight');
    }
    if (e.state !== 'running') return;
    if (e.drones.some((d) => sim.drones.living(d.prop))) return;
    if (e.pause === 0) e.pause = e.wave >= data.waves.length ? 1.2 : WAVE_PAUSE;
    if ((e.pause -= TICK) > 0) return;
    e.pause = 0;
    if (e.wave >= data.waves.length) {
      e.state = 'done';
      this.flags.add('cleared');
      this.setDoor(data.opens, true);
      sim.emit({ type: 'cleared' });
      return;
    }
    e.drones = data.waves[e.wave].flatMap((p) => sim.drones.spawn(new Vector3(...p), data.bounds) ?? []);
    e.wave++;
    if (data.waves.length > 1) sim.emit({ type: 'wave', wave: e.wave, of: data.waves.length });
  }
}

/** Turns +z to face `dir`. */
export function facingRotation(dir: [number, number, number]): Quaternion {
  return new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(dir[0], dir[2]));
}
