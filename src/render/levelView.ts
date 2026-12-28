import {
  BoxGeometry, BufferAttribute, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, SphereGeometry, Vector3,
  type Texture,
} from 'three/webgpu';
import { TILE } from '../shared/faces';
import type { Drones } from '../sim/drones';
import { facingRotation, PLATE_RADIUS, type Door, type LevelLogic } from '../sim/levelLogic';
import { mergeParts } from './mergeParts';
import type { PropLight } from './propLight';
import { lightWithProbes } from './propMaterial';

const LAMP_OFF = new Color(0.5, 0.06, 0.03);
const LAMP_ON = new Color(0.35, 1, 0.45);
const BOLTS = 24;

/** Box with world-density UVs, like the baked brushes. */
function slab(size: Vector3): BoxGeometry {
  const g = new BoxGeometry(size.x, size.y, size.z);
  const [p, n, uv] = [g.attributes.position, g.attributes.normal, g.attributes.uv as BufferAttribute];
  for (let i = 0; i < p.count; i++) {
    const flat = Math.abs(n.getY(i)) > 0.5;
    const side = Math.abs(n.getX(i)) > 0.5;
    uv.setXY(i, (side ? p.getZ(i) : p.getX(i)) / TILE, (flat ? p.getZ(i) : p.getY(i)) / TILE);
  }
  return g;
}

/** Everything in the level that moves or changes: doors, strike plates, sockets and drone shots. */
export class LevelView {
  readonly root = new Group();
  private readonly doors: { door: Door; mesh: Mesh }[] = [];
  private readonly plates: { lamp: MeshBasicMaterial; face: Group }[] = [];
  private readonly sockets: { lamp: MeshBasicMaterial }[] = [];
  private readonly lights: { light: PropLight; at: Vector3 }[] = [];
  private readonly bolts: Mesh[] = [];

  constructor(private readonly level: LevelLogic, private readonly drones: Drones, textures: Record<string, { base: Texture }>, makeLight: () => PropLight) {
    const lit = (g: Group | Mesh, at: Vector3) => {
      const light = makeLight();
      lightWithProbes(g, light);
      this.lights.push({ light, at });
      this.root.add(g);
    };
    for (const door of level.doors) {
      const { min, max, material } = door.data;
      const mesh = new Mesh(slab(new Vector3(max[0] - min[0], max[1] - min[1], max[2] - min[2])), new MeshLambertMaterial({ map: textures[material].base }));
      this.doors.push({ door, mesh });
      // Lit from the side the player comes from: light inside a wall is meaningless
      lit(mesh, door.center.clone().addScaledVector(new Vector3(...door.data.front), 0.8));
    }

    const steel = new MeshPhongMaterial({ color: 0x6d746f, specular: 0x30322e, shininess: 24 });
    const dark = new MeshLambertMaterial({ color: 0x2a2e2b });
    const cream = new MeshLambertMaterial({ color: 0xb8b29a });
    const red = new MeshLambertMaterial({ color: 0x9b3322 });
    const disc = (r: number, depth: number, m: MeshLambertMaterial | MeshPhongMaterial | MeshBasicMaterial, z: number, x = 0, y = 0) => {
      const d = new Mesh(new CylinderGeometry(r, r, depth, 32), m);
      d.rotation.x = Math.PI / 2;
      d.position.set(x, y, z);
      return d;
    };
    for (const p of level.plates) {
      const lamp = new MeshBasicMaterial({ color: LAMP_OFF.clone(), fog: false });
      const face = new Group();
      const R = PLATE_RADIUS;
      face.add(disc(R, 0.04, steel, 0.06), disc(R * 0.9, 0.012, cream, 0.085), disc(R * 0.62, 0.012, red, 0.091), disc(R * 0.36, 0.012, cream, 0.097), disc(R * 0.14, 0.03, steel, 0.1));
      const g = new Group();
      g.add(face, disc(0.12, 0.08, dark, 0.0), disc(0.075, 0.07, dark, 0.02, 0, R + 0.16), disc(0.055, 0.03, lamp, 0.07, 0, R + 0.16));
      g.position.set(...p.data.pos);
      g.quaternion.copy(facingRotation(p.data.facing));
      this.plates.push({ lamp, face });
      face.name = 'face';
      mergeParts(g);
      lit(g, g.position.clone().add(new Vector3(...p.data.facing).multiplyScalar(0.5)));
    }
    for (const s of level.sockets) {
      const lamp = new MeshBasicMaterial({ color: LAMP_OFF.clone(), fog: false });
      const box = (x: number, y: number, z: number, px: number, py: number, pz: number, m: MeshLambertMaterial | MeshPhongMaterial | MeshBasicMaterial) => {
        const b = new Mesh(new BoxGeometry(x, y, z), m);
        b.position.set(px, py, pz);
        return b;
      };
      const g = new Group();
      const yellow = new MeshLambertMaterial({ color: 0x9a7f33 });
      g.add(
        box(0.56, 0.98, 0.1, 0, 0, -0.26, steel), box(0.07, 0.86, 0.3, -0.24, 0, -0.08, steel), box(0.07, 0.86, 0.3, 0.24, 0, -0.08, steel),
        box(0.56, 0.08, 0.4, 0, -0.36, -0.08, yellow), box(0.56, 0.08, 0.4, 0, 0.36, -0.08, yellow),
        box(0.2, 0.05, 0.2, 0, -0.31, 0, dark), box(0.2, 0.05, 0.2, 0, 0.31, 0, dark),
        box(0.12, 0.06, 0.03, 0, 0.46, -0.2, lamp), box(0.08, 1.4, 0.08, 0.18, 1.15, -0.27, dark), box(0.06, 0.8, 0.06, -0.18, -0.85, -0.27, dark),
      );
      g.position.set(...s.data.pos);
      g.quaternion.copy(s.rot);
      this.sockets.push({ lamp });
      mergeParts(g);
      lit(g, g.position.clone().add(new Vector3(...s.data.facing).multiplyScalar(0.4)));
    }
    const shot = new MeshBasicMaterial({ color: new Color(0.75, 0.95, 1), fog: false });
    const long = new SphereGeometry(0.05, 10, 8).scale(1, 1, 3.4);
    for (let i = 0; i < BOLTS; i++) {
      const b = new Mesh(long, shot);
      b.visible = false;
      this.bolts.push(b);
      this.root.add(b);
    }
  }

  update(dt: number, alpha: number): void {
    for (const { door, mesh } of this.doors) {
      const t = door.prevT + (door.t - door.prevT) * alpha;
      mesh.position.copy(door.center).addScaledVector(new Vector3(...door.data.slide), t);
    }
    this.level.plates.forEach((p, i) => {
      const v = this.plates[i];
      v.lamp.color.copy(p.hit ? LAMP_ON : LAMP_OFF);
      v.face.position.z += ((p.hit ? -0.05 : 0) - v.face.position.z) * Math.min(1, dt * 14);
    });
    this.level.sockets.forEach((s, i) => this.sockets[i].lamp.color.copy(s.filled ? LAMP_ON : LAMP_OFF));
    for (const l of this.lights) l.light.update(l.at, dt);
    this.bolts.forEach((m, i) => {
      const b = this.drones.bolts[i];
      m.visible = !!b;
      if (!b) return;
      m.position.lerpVectors(b.prev, b.pos, alpha);
      m.lookAt(m.position.clone().add(b.vel));
    });
  }
}
