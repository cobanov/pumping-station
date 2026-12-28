import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, DataTexture, Group, HalfFloatType, DataUtils, LinearFilter, Mesh,
  MeshBasicNodeMaterial, PerspectiveCamera, PlaneGeometry, RGBAFormat, RepeatWrapping, Scene, SphereGeometry, Vector3, type Object3D,
} from 'three/webgpu';
import {
  cameraPosition, dot, Fn, max, mix, normalize, normalWorldGeometry, positionWorld, saturate, smoothstep, texture, uniform, uv, vec3, vec4,
} from 'three/tsl';
import { fbm, step } from '../shared/noise';
import type { Vec3 } from '../shared/rnm';
import { skyRadiance, type RoomData, type WorldMaterialId } from '../shared/room';
import type { WorldTextures } from './worldMaterial';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

/** The backdrop is built in meters, then drawn this much smaller in its own pass. */
export const SKYBOX_SCALE = 1 / 16;
export const SKYBOX_MATERIALS: WorldMaterialId[] = ['brick', 'concrete', 'corrugated', 'cobble', 'mud', 'gravel', 'trim'];
const SPREAD = 3.25 * 1.9;
const WATER = -1.5;

/** The canal and far bank, seen past the edge of the level. Not lit by the baker, and never reached by the player. */
export class Skybox {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera();
  private readonly root = new Group();
  /** World meters per scene unit, so fog distances stay true at either size. */
  private readonly meters = uniform(1 / SKYBOX_SCALE);
  private readonly dome: Mesh;

  constructor(private readonly room: RoomData, private readonly textures: Record<string, WorldTextures>) {
    this.dome = this.buildDome();
    this.scene.add(this.root, this.dome);
    this.buildBank();
    this.root.scale.setScalar(SKYBOX_SCALE);
  }

  follow(eye: PerspectiveCamera): void {
    const c = this.camera;
    c.position.copy(eye.position).multiplyScalar(SKYBOX_SCALE);
    c.quaternion.copy(eye.quaternion);
    c.fov = eye.fov;
    c.aspect = eye.aspect;
    c.near = 0.05;
    c.far = 120;
    c.updateProjectionMatrix();
    this.dome.position.copy(c.position);
  }

  /** Join a full-size scene, for cubemap capture. */
  enter(scene: Scene): void {
    this.root.scale.setScalar(1);
    this.meters.value = 1;
    this.dome.position.set(0, 0, 0);
    this.dome.scale.setScalar(16);
    scene.add(this.root, this.dome);
  }

  leave(): void {
    this.root.scale.setScalar(SKYBOX_SCALE);
    this.meters.value = 1 / SKYBOX_SCALE;
    this.dome.scale.setScalar(1);
    this.scene.add(this.root, this.dome);
  }

  /** Overcast sky: the baker's gradient with soft cloud banks over it. */
  private buildDome(): Mesh {
    const { sky, skyView, fog } = this.room;
    const [W, H] = [512, 256];
    const px = new Uint16Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      const el = ((y + 0.5) / H - 0.5) * Math.PI;
      for (let x = 0; x < W; x++) {
        const u = (x + 0.5) / W;
        const a = u * Math.PI * 2;
        const c = skyRadiance(sky, [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)]);
        // Clouds flatten toward the horizon
        const v = 0.5 + Math.atan(Math.tan(Math.max(el, 0.02)) * 2.2) / Math.PI;
        const n = fbm(u, v % 1, 5, 5, 400, 1.6);
        const bank = 1 + (step(0.3, 0.72, n) - 0.5) * 0.34 * step(0, 0.35, el);
        const haze = 1 - step(0, 0.2, el);
        const o = (y * W + x) * 4;
        for (let k = 0; k < 3; k++) px[o + k] = DataUtils.toHalfFloat(c[k] * skyView * bank * (1 - haze) + fog.color[k] * haze * 1.12);
        px[o + 3] = DataUtils.toHalfFloat(1);
      }
    }
    const t = new DataTexture(px, W, H, RGBAFormat, HalfFloatType);
    t.wrapS = RepeatWrapping;
    t.minFilter = t.magFilter = LinearFilter;
    t.needsUpdate = true;
    const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
    m.colorNode = vec4((texture(t, uv()) as N).rgb, 1);
    const dome = new Mesh(new SphereGeometry(60, 48, 32), m);
    dome.renderOrder = -1;
    return dome;
  }

  private fogged(color: N): N {
    const { fog } = this.room;
    const d = cameraPosition.sub(positionWorld).length().mul(this.meters);
    return vec4(mix(color, vec3(...fog.color), smoothstep(fog.near, fog.far, d)), 1);
  }

  /** Sky from above plus a soft sun, matching the light on the real room. */
  private lit(id: WorldMaterialId, tint = 1): MeshBasicNodeMaterial {
    const { sky, lights } = this.room;
    const sun = lights.find((l) => l.kind === 'sun');
    // The indoor room uses a stronger sky to light through its windows. Bring both back to the same outdoors.
    const k = this.room.skyView / 0.26 * 0.82;
    const m = new MeshBasicNodeMaterial({ fog: false });
    m.colorNode = Fn(() => {
      const n: N = normalize(normalWorldGeometry);
      const up = n.y.mul(0.5).add(0.5);
      const mid = (a: Vec3, b: Vec3) => vec3(...(a.map((c, i) => ((c + b[i]) / 2) * k) as Vec3));
      let light: N = mix(mid(sky.ground, sky.horizon), mid(sky.zenith, sky.horizon), up);
      if (sun?.kind === 'sun') light = light.add(vec3(...sun.color).mul(max(dot(n, vec3(...sun.dir).negate()), 0)).mul(k));
      const map = this.textures[id].base;
      return this.fogged((texture(map, uv()) as N).rgb.mul(light).mul(tint));
    })();
    return m;
  }

  /** Flat murky water with a Fresnel reflection of the sky. The real water comes with the level. */
  private water(): MeshBasicNodeMaterial {
    const { sky, skyView } = this.room;
    const m = new MeshBasicNodeMaterial({ fog: false });
    m.colorNode = Fn(() => {
      const v: N = normalize(cameraPosition.sub(positionWorld));
      const f = saturate(v.y).oneMinus().pow(5).mul(0.9).add(0.06);
      const s = vec3(...(sky.horizon.map((c) => c * skyView * 0.72) as Vec3));
      return this.fogged(mix(vec3(0.035, 0.045, 0.036), s, f));
    })();
    return m;
  }

  private buildBank(): void {
    const parts = new Map<string, { m: MeshBasicNodeMaterial; g: BufferGeometry[] }>();
    const put = (key: string, make: () => MeshBasicNodeMaterial, g: BufferGeometry) => {
      if (!parts.has(key)) parts.set(key, { m: make(), g: [] });
      parts.get(key)!.g.push(g);
    };
    const add = (id: WorldMaterialId, g: BufferGeometry, tint = 1) => put(`${id}${tint}`, () => this.lit(id, tint), planar(g));
    const box = (id: WorldMaterialId, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, tint = 1) => {
      const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
      g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      add(id, g, tint);
    };
    const chimney = (x: number, z: number, h: number, r: number) => {
      const g = new CylinderGeometry(r * 0.72, r, h, 16);
      g.translate(x, h / 2, z);
      add('brick', g, 0.8);
      const rim = new CylinderGeometry(r * 0.84, r * 0.84, 1.1, 16);
      rim.translate(x, h - 1.4, z);
      add('concrete', rim, 0.7);
    };
    /** Warehouse facing the canal, with rows of dark windows and a ridged roof. */
    const warehouse = (x0: number, x1: number, h: number, z: number, deep: number, id: WorldMaterialId, tint: number) => {
      box(id, x0, x1, 0, h, z - deep, z, tint);
      box('concrete', x0 - 0.2, x1 + 0.2, h, h + 0.5, z - deep, z + 0.25, 0.8);
      const bay = 4.2;
      const n = Math.floor((x1 - x0 - 2) / bay);
      const start = (x0 + x1 - (n - 1) * bay) / 2;
      for (let i = 0; i < n; i++) {
        for (let y = 1.6; y + 2.2 < h; y += 3.7) box('mud', start + i * bay - 0.95, start + i * bay + 0.95, y, y + 2, z - 0.3, z + 0.03, 0.22);
      }
      for (let x = x0; x + 5.9 < x1 + 1; x += 6) {
        const ridge = new CylinderGeometry(3.4, 3.4, deep, 3);
        ridge.rotateX(Math.PI / 2).rotateZ(Math.PI / 2).scale(1, 0.42, 1).translate(x + 3, h + 1, z - deep / 2);
        add('gravel', ridge.toNonIndexed(), 0.9);
      }
    };

    // Near bank left and right of the level, water, far quay wall and its ground
    box('cobble', -260, 260, -4, -0.02, -8, 1);
    box('concrete', -260, 260, -4, 0.05, -8.4, -8, 0.8);
    const water = new PlaneGeometry(520, 24);
    water.rotateX(-Math.PI / 2).translate(0, WATER, -20);
    put('water', () => this.water(), planar(water));
    box('concrete', -260, 260, -4, 0.35, -34, -32, 0.62);
    box('mud', -260, 260, -4, 0.2, -260, -33);

    warehouse(-62, -34, 13, -42, 22, 'brick', 0.85);
    warehouse(-28, -8, 8.5, -39, 18, 'gravel', 1.5);
    warehouse(2, 30, 15.5, -46, 26, 'brick', 0.95);
    warehouse(37, 58, 9.5, -40, 18, 'concrete', 0.8);
    warehouse(66, 104, 14, -52, 24, 'brick', 0.8);
    warehouse(-118, -74, 11, -56, 24, 'concrete', 0.75);
    chimney(-3.5, -58, 38, 2.4);
    chimney(33.5, -66, 46, 2.8);
    chimney(-68, -74, 34, 2.2);

    // Quay crane: four legs, a cab and a boom over the water
    for (const x of [32, 37]) for (const z of [-35, -38.5]) box('trim', x - 0.2, x + 0.2, 0, 11, z - 0.2, z + 0.2, 0.9);
    box('trim', 31.4, 37.6, 11, 11.7, -39.2, -34.2, 0.9);
    box('trim', 33, 36, 11.7, 14.2, -38.6, -35.6, 1.2);
    box('trim', 34.2, 34.8, 13.4, 14, -38, -20, 0.5);
    box('trim', 34.45, 34.55, 5, 13.4, -21, -20.9, 0.4);
    // Pylons further back
    for (let i = 0; i < 6; i++) {
      const x = -110 + i * 46;
      for (const dx of [-1.6, 1.6]) {
        const leg = new BoxGeometry(0.35, 30, 0.35);
        leg.rotateZ(dx * 0.03).translate(x + dx * 0.62, 15, -110);
        add('trim', leg, 0.8);
      }
      for (const y of [22, 26]) box('trim', x - 5, x + 5, y, y + 0.35, -110.2, -109.8, 0.8);
    }

    for (const { m, g } of parts.values()) this.root.add(new Mesh(merge(g), m) as Object3D);
  }
}

/** Planar UVs along the dominant axis. Stretched, because the repeat shows on large distant walls. */
function planar(source: BufferGeometry): BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source;
  g.computeVertexNormals();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uvs = new Float32Array(p.count * 2);
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)));
    const [a, b] = v.y > v.x && v.y > v.z ? [p.getX(i), p.getZ(i)] : v.x > v.z ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uvs.set([a / SPREAD, b / SPREAD], i * 2);
  }
  g.setAttribute('uv', new BufferAttribute(uvs, 2));
  return g;
}

function merge(list: BufferGeometry[]): BufferGeometry {
  const out = new BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    const all = new Float32Array(list.reduce((s, g) => s + g.attributes[name].array.length, 0));
    let o = 0;
    for (const g of list) {
      all.set(g.attributes[name].array, o);
      o += g.attributes[name].array.length;
    }
    out.setAttribute(name, new BufferAttribute(all, size));
  }
  return out;
}
