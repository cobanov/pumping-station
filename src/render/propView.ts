import {
  BoxGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, Quaternion, SphereGeometry,
  Shape, ExtrudeGeometry, Path, TorusGeometry, Vector2, Vector3, type BufferGeometry, type Camera, type Material, type Object3D,
} from 'three/webgpu';
import { PROPS } from '../level/propCatalog';
import { mergeParts } from './mergeParts';
import type { Drones } from '../sim/drones';
import type { Prop, PropType } from '../sim/prop';
import { concreteTexture, crateTexture, paintedMetal, woodTexture } from './textures';

const once = <T>(make: () => T) => {
  let v: T | undefined;
  return () => (v ??= make());
};
const lambert = (map: MeshLambertMaterial['map'], color = 0xffffff) => new MeshLambertMaterial({ map, color });
const shiny = (map: MeshPhongMaterial['map'], color = 0xffffff) =>
  new MeshPhongMaterial({ map, color, specular: 0x30322e, shininess: 28 });

const MAT = {
  crate: once(() => lambert(crateTexture(5, 11))),
  smallCrate: once(() => lambert(crateTexture(3, 21), 0xd8d4c4)),
  bigCrate: once(() => lambert(crateTexture(7, 31), 0xb9bda8)),
  wood: once(() => lambert(woodTexture(4))),
  concrete: once(() => lambert(concreteTexture(5))),
  steel: once(() => shiny(paintedMetal('#7b7f7d', 6, 0.35))),
  blue: once(() => shiny(paintedMetal('#3f5a66', 7, 0.6))),
  green: once(() => shiny(paintedMetal('#4d6148', 8, 0.5))),
  cream: once(() => shiny(paintedMetal('#a29b82', 9, 0.6))),
  grey: once(() => shiny(paintedMetal('#6a716f', 10, 0.4))),
  can: once(() => shiny(paintedMetal('#8d9490', 12, 0.15))),
  yellow: once(() => shiny(paintedMetal('#9a7f33', 13, 0.1))),
  red: once(() => shiny(paintedMetal('#7c3a2c', 14, 0.15))),
  fuel: once(() => shiny(paintedMetal('#93301f', 15, 0.35))),
  band: once(() => shiny(paintedMetal('#c9bd96', 16, 0.3))),
  rubber: once(() => new MeshLambertMaterial({ color: 0x2b2d2c })),
  dark: once(() => new MeshLambertMaterial({ color: 0x2c2f2e })),
};

function mesh(geo: BufferGeometry, mat: Material, pos: [number, number, number] = [0, 0, 0]): Mesh {
  const m = new Mesh(geo, mat);
  m.position.set(...pos);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const group = (...parts: Object3D[]) => new Group().add(...parts);
const boxGeo = (x: number, y: number, z: number) => new BoxGeometry(x * 2, y * 2, z * 2);

/** A pressure hull in a guard ring, with one lens. Faces +z. */
function drone(): Group {
  const hull = mesh(new SphereGeometry(0.2, 24, 16).scale(1, 0.72, 1.05), MAT.cream());
  const ring = mesh(new TorusGeometry(0.245, 0.022, 8, 32).rotateX(Math.PI / 2), MAT.dark());
  const parts: Object3D[] = [hull, ring];
  for (const a of [0.6, Math.PI - 0.6, Math.PI + 0.6, -0.6]) {
    const strut = mesh(boxGeo(0.03, 0.008, 0.012), MAT.steel(), [Math.cos(a) * 0.215, 0, Math.sin(a) * 0.215]);
    strut.rotation.y = -a;
    parts.push(strut);
  }
  parts.push(mesh(new CylinderGeometry(0.1, 0.13, 0.05, 20), MAT.steel(), [0, 0.135, 0]));
  parts.push(mesh(new CylinderGeometry(0.05, 0.075, 0.07, 14), MAT.dark(), [0, -0.155, 0.02]));
  const socket = mesh(new CylinderGeometry(0.085, 0.095, 0.08, 20).rotateX(Math.PI / 2), MAT.dark(), [0, 0, 0.19]);
  // Its own material, because each drone's eye shows its own state
  const eye = new Mesh(new SphereGeometry(0.058, 18, 12), new MeshBasicMaterial({ color: 0x000000, fog: false }));
  eye.position.set(0, 0, 0.215);
  eye.name = 'eye';
  const rotor = new Group();
  rotor.name = 'rotor';
  rotor.position.y = 0.168;
  for (const a of [0, Math.PI / 2]) {
    const blade = mesh(boxGeo(0.16, 0.003, 0.014), MAT.dark());
    blade.rotation.y = a;
    rotor.add(blade);
  }
  parts.push(socket, eye, rotor, mesh(new CylinderGeometry(0.005, 0.005, 0.16, 6), MAT.dark(), [-0.09, 0.17, -0.12]));
  for (const x of [-0.11, 0.11]) parts.push(mesh(boxGeo(0.012, 0.03, 0.05), MAT.red(), [x, 0.06, 0.12]));
  return group(...parts);
}

function cell(): Group {
  const glow = new Mesh(new CylinderGeometry(0.125, 0.125, 0.3, 20), new MeshBasicMaterial({ color: 0x86d8b4, fog: false }));
  const parts: Object3D[] = [glow];
  for (const y of [-0.225, 0.225]) {
    parts.push(mesh(new CylinderGeometry(0.17, 0.17, 0.11, 20), MAT.yellow(), [0, y, 0]));
    parts.push(mesh(new CylinderGeometry(0.15, 0.15, 0.035, 20), MAT.dark(), [0, y * 0.72, 0]));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    parts.push(mesh(boxGeo(0.018, 0.2, 0.018), MAT.steel(), [Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14]));
  }
  return group(...parts);
}

/** Fuel drum: red, with a pale band. */
function explosive(): Group {
  const d = drum(MAT.fuel());
  d.add(mesh(new CylinderGeometry(0.2835, 0.2835, 0.16, 24, 1, true), MAT.band()));
  return d;
}

function lift(type: PropType): Group {
  const parts = [mesh(boxGeo(1.6, 0.06, 1.4), MAT.grey())];
  type.extra!.forEach(({ half, at }, i) => parts.push(mesh(boxGeo(...half), i < 4 ? MAT.yellow() : MAT.steel(), at)));
  // Painted edges, so the deck reads through murky water
  for (const [x, y, z, w, d] of [[-1.58, 0.066, 0, 0.03, 1.4], [0.33, 0.345, 0, 0.03, 1.4], [0.93, 0.625, 0, 0.03, 1.4]]) parts.push(mesh(boxGeo(w, 0.004, d), MAT.yellow(), [x, y, z]));
  return group(...parts);
}

function drum(mat: Material): Group {
  const r = 0.29;
  const h = 0.44;
  const p = [
    [0, -h + 0.02], [r - 0.02, -h + 0.02], [r - 0.02, -h], [r, -h], [r, -h + 0.03], [r - 0.01, -h + 0.04],
    [r - 0.01, -0.17], [r, -0.15], [r - 0.01, -0.13], [r - 0.01, 0.13], [r, 0.15], [r - 0.01, 0.17],
    [r - 0.01, h - 0.04], [r, h - 0.03], [r, h], [r - 0.02, h], [r - 0.02, h - 0.02], [0, h - 0.02],
  ].map(([x, y]) => new Vector2(x, y));
  return group(
    mesh(new LatheGeometry(p, 24), mat),
    mesh(new CylinderGeometry(0.03, 0.03, 0.02, 10), MAT.dark(), [0.17, h - 0.012, 0]),
  );
}

function sawBlade(): Mesh {
  const s = new Shape();
  const teeth = 28;
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const b = ((i + 0.75) / teeth) * Math.PI * 2;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 0.235, Math.sin(a) * 0.235);
    s.lineTo(Math.cos(b) * 0.27, Math.sin(b) * 0.27);
  }
  s.closePath();
  s.holes.push(new Path().absarc(0, 0, 0.035, 0, Math.PI * 2, true));
  const g = new ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -0.004, 0);
  return mesh(g, new MeshPhongMaterial({ color: 0x8b9090, specular: 0x777b7b, shininess: 50 }));
}

function cinder(): Group {
  const m = MAT.concrete();
  const parts: Mesh[] = [];
  for (const x of [-0.185, 0, 0.185]) parts.push(mesh(boxGeo(0.015, 0.1, 0.1), m, [x, 0, 0]));
  for (const z of [-0.085, 0.085]) parts.push(mesh(boxGeo(0.2, 0.1, 0.015), m, [0, 0, z]));
  return group(...parts);
}

function pallet(): Group {
  const m = MAT.wood();
  const parts: Mesh[] = [];
  for (let i = 0; i < 6; i++) parts.push(mesh(boxGeo(0.075, 0.012, 0.5), m, [-0.52 + i * 0.208, 0.058, 0]));
  for (const z of [-0.45, 0, 0.45]) parts.push(mesh(boxGeo(0.6, 0.045, 0.05), m, [0, 0, z]));
  for (const x of [-0.5, 0, 0.5]) parts.push(mesh(boxGeo(0.075, 0.012, 0.5), m, [x, -0.058, 0]));
  return group(...parts);
}

function radiator(): Group {
  const m = MAT.cream();
  const parts: Mesh[] = [];
  for (let i = 0; i < 9; i++) parts.push(mesh(boxGeo(0.043, 0.3, 0.075), m, [-0.44 + i * 0.11, 0.01, 0]));
  for (const y of [-0.22, 0.24]) {
    const pipe = mesh(new CylinderGeometry(0.035, 0.035, 1, 10), m, [0, y, 0]);
    pipe.rotation.z = Math.PI / 2;
    parts.push(pipe);
  }
  for (const x of [-0.44, 0.44]) parts.push(mesh(boxGeo(0.04, 0.05, 0.08), m, [x, -0.27, 0]));
  return group(...parts);
}

function pump(): Group {
  const m = MAT.green();
  const body = mesh(new CylinderGeometry(0.24, 0.24, 0.5, 20), m, [-0.12, 0.02, 0]);
  body.rotation.z = Math.PI / 2;
  const flange = mesh(new CylinderGeometry(0.29, 0.29, 0.06, 20), MAT.grey(), [0.14, 0.01, 0]);
  flange.rotation.z = Math.PI / 2;
  const motor = mesh(new CylinderGeometry(0.17, 0.17, 0.26, 16), MAT.grey(), [0.29, 0.02, 0]);
  motor.rotation.z = Math.PI / 2;
  return group(
    body, flange, motor,
    mesh(boxGeo(0.42, 0.03, 0.27), MAT.dark(), [0, -0.27, 0]),
    mesh(new CylinderGeometry(0.09, 0.09, 0.12, 14), m, [-0.15, 0.24, 0]),
  );
}

function locker(): Group {
  const m = MAT.blue();
  const parts = [mesh(boxGeo(0.3, 0.85, 0.24), m), mesh(boxGeo(0.27, 0.8, 0.01), m, [0, 0, 0.245])];
  for (let i = 0; i < 4; i++) parts.push(mesh(boxGeo(0.12, 0.008, 0.004), MAT.dark(), [0, 0.6 - i * 0.045, 0.257]));
  parts.push(mesh(boxGeo(0.012, 0.06, 0.012), MAT.steel(), [0.2, 0, 0.258]));
  return group(...parts);
}

function weight(): Group {
  const ring = mesh(new TorusGeometry(0.075, 0.015, 8, 16), MAT.steel(), [0, 0.33, 0]);
  const parts: Object3D[] = [mesh(boxGeo(0.35, 0.34, 0.35), MAT.concrete(), [0, -0.01, 0]), ring];
  for (const y of [-0.24, 0.22]) parts.push(mesh(boxGeo(0.352, 0.03, 0.352), MAT.grey(), [0, y, 0]));
  return group(...parts);
}

function can(): Group {
  return group(
    mesh(new CylinderGeometry(0.087, 0.087, 0.19, 18), MAT.can()),
    mesh(new CylinderGeometry(0.0885, 0.0885, 0.11, 18, 1, true), MAT.yellow()),
    mesh(new CylinderGeometry(0.09, 0.09, 0.012, 18), MAT.steel(), [0, 0.094, 0]),
  );
}

function bucket(): Group {
  const p = [[0, -0.15], [0.115, -0.15], [0.145, 0.135], [0.15, 0.135], [0.15, 0.15], [0.137, 0.15], [0.107, -0.14], [0, -0.14]];
  return group(mesh(new LatheGeometry(p.map(([x, y]) => new Vector2(x, y)), 20), MAT.grey()));
}

function jug(): Group {
  const m = MAT.red();
  return group(
    mesh(boxGeo(0.17, 0.17, 0.09), m, [0, -0.05, 0]),
    mesh(boxGeo(0.12, 0.02, 0.025), m, [-0.02, 0.19, 0]),
    mesh(boxGeo(0.02, 0.035, 0.025), m, [-0.12, 0.15, 0]),
    mesh(boxGeo(0.02, 0.035, 0.025), m, [0.06, 0.15, 0]),
    mesh(new CylinderGeometry(0.03, 0.03, 0.07, 12), MAT.dark(), [0.13, 0.155, 0]),
  );
}

function tire(): Group {
  const t = mesh(new TorusGeometry(0.23, 0.1, 12, 26), MAT.rubber());
  t.rotation.x = Math.PI / 2;
  return group(t);
}

const BUILD: Record<string, () => Object3D> = {
  drone, cell, explosive, lift: () => lift(PROPS.lift),
  seesaw: () => {
    const p = mesh(boxGeo(3, 0.05, 0.85), MAT.wood());
    return group(p, ...[-2.6, 0.15, 2.6].map((x) => mesh(boxGeo(0.05, 0.03, 0.85), MAT.steel(), [x, -0.06, 0])));
  },
  can, bucket, jug, saw: sawBlade, tire, cinder, pallet, radiator, pump, locker, weight,
  smallCrate: () => mesh(boxGeo(0.2, 0.2, 0.2), MAT.smallCrate()),
  crate: () => mesh(boxGeo(0.33, 0.33, 0.33), MAT.crate()),
  bigCrate: () => mesh(boxGeo(0.5, 0.5, 0.5), MAT.bigCrate()),
  board: () => mesh(boxGeo(0.8, 0.03, 0.13), MAT.wood()),
  plank: () => mesh(boxGeo(2.2, 0.05, 0.5), MAT.wood()),
  barrel: () => drum(MAT.blue()),
  fullBarrel: () => drum(MAT.green()),
};

export class PropViews {
  readonly root = new Group();
  private readonly views: { prop: Prop; view: Object3D }[];
  private tilt = 0;

  constructor(props: Prop[]) {
    // Copies of a prop share their geometry
    const models = new Map<string, Object3D>();
    this.views = props.map((prop) => {
      const { id } = prop.type;
      if (!models.has(id)) models.set(id, mergeParts(BUILD[id]()));
      const view = models.get(id)!.clone();
      const eye = view.getObjectByName('eye') as Mesh | undefined;
      if (eye) eye.material = (eye.material as Material).clone();
      this.root.add(view);
      return { prop, view };
    });
  }

  update(alpha: number): void {
    for (const { prop, view } of this.views) {
      view.visible = prop.active;
      if (!prop.active) continue;
      view.position.lerpVectors(prop.prevPos, prop.pos, alpha);
      view.quaternion.slerpQuaternions(prop.prevRot as Quaternion, prop.rot as Quaternion, alpha);
    }
  }

  /**
   * A carried blade lies flat at eye height, where only its edge would show. This tips the picture of it toward the player.
   * The body stays level, so it still flies straight.
   */
  tiltBlade(held: Prop | null, camera: Camera, dt: number): void {
    const blade = held?.type.blade ? held : null;
    this.tilt = blade ? this.tilt + (0.3 - this.tilt) * Math.min(1, dt * 8) : 0;
    if (!blade) return;
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    this.viewOf(blade).quaternion.premultiply(new Quaternion().setFromAxisAngle(right, this.tilt));
  }

  /** Eyes brighten while a drone lines up a shot, and go dark when it is dead. */
  updateDrones(drones: Drones, time: number): void {
    drones.list.forEach((d, i) => {
      if (d.state === 'off') return;
      const view = this.viewOf(d.prop);
      const eye = view.getObjectByName('eye') as Mesh;
      const color = (eye.material as MeshBasicMaterial).color;
      const alive = d.state !== 'dead';
      if (!alive) color.setRGB(0.03, 0.03, 0.03);
      else if (d.state === 'stunned') color.setRGB(0.9, 0.5, 0.1).multiplyScalar(Math.random());
      else color.setRGB(0.95, 0.55 * (1 - d.charge) + 0.1, 0.12 + d.charge * 0.05);
      eye.scale.setScalar(1 + d.charge * 0.35);
      if (alive) view.getObjectByName('rotor')!.rotation.y = time * 31 + i;
    });
  }

  viewOf(prop: Prop): Object3D {
    return this.views[prop.index].view;
  }
}
