import {
  BoxGeometry,  BufferAttribute, BufferGeometry, Color, ConeGeometry, CubeCamera, CubeRenderTarget, DataArrayTexture, DataUtils, DoubleSide, Fog, Group, HalfFloatType,
  ImageBitmapLoader, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, RepeatWrapping,
  RGBAFormat, SphereGeometry, SRGBColorSpace, Texture, Vector3, type CubeTexture, type Object3D,
} from 'three/webgpu';
import { buildFaces, at, lightmapUv, TILE, type Face, type FaceLayout } from '../shared/faces';
import { evalCube, type ProbeGrid } from '../shared/probes';
import { groundAlpha } from '../shared/ground';
import { dot, type Vec3 } from '../shared/rnm';
import { roomHash, type DecalId, type RoomData, type WorldMaterialId } from '../shared/room';
import type { Sim } from '../sim/sim';
import { BlobShadows } from './blobShadows';
import { mergeParts } from './mergeParts';
import { LevelView } from './levelView';
import { WaterView } from './waterView';
import { DecalViews, loadDecalTextures } from './decalView';
import { localLights, PropLight } from './propLight';
import { lightWithProbes } from './propMaterial';
import type { PropViews } from './propView';
import type { View } from './renderer';
import { Skybox, SKYBOX_MATERIALS } from './skybox';
import { ANISOTROPY } from './textures';
import { createWorldMaterial, worldDebug, type WorldTextures } from './worldMaterial';

const CUBE_SIZE = 128;
/** Larger rooms move the shadow map with the player. */
const SHADOW_RADIUS = 14;

const SPEC: Record<WorldMaterialId, { f0: number; tint: Vec3; detail: number }> = {
  brick: { f0: 0.12, tint: [0.9, 0.9, 0.9], detail: 7 },
  plaster: { f0: 0.1, tint: [1, 1, 1], detail: 8 },
  floor: { f0: 0.16, tint: [0.95, 1, 1], detail: 9 },
  ceiling: { f0: 0.05, tint: [1, 1, 1], detail: 8 },
  plate: { f0: 0.34, tint: [0.95, 1, 0.97], detail: 10 },
  planks: { f0: 0.1, tint: [1, 0.95, 0.85], detail: 8 },
  trim: { f0: 0.18, tint: [0.9, 1, 0.92], detail: 9 },
  concrete: { f0: 0.08, tint: [1, 1, 1], detail: 8 },
  corrugated: { f0: 0.26, tint: [0.95, 1, 1], detail: 8 },
  mud: { f0: 0.12, tint: [1, 0.98, 0.94], detail: 9 },
  gravel: { f0: 0.08, tint: [1, 1, 1], detail: 9 },
  cobble: { f0: 0.12, tint: [0.96, 1, 1], detail: 8 },
};

interface BakeMeta {
  hash: string;
  width: number;
  height: number;
  layers: number;
  probes: { min: Vec3; step: number; dims: Vec3; valid: string };
}

/** Everything that draws a baked room: world meshes, cubemaps, probe-lit props, shadows and debug views. */
export class LitStage {
  readonly shadows: BlobShadows;
  underwater = false;
  private readonly world = new Group();
  private readonly decals: DecalViews;
  private readonly skybox: Skybox;
  private readonly probeView = new Group();
  private readonly cubeView = new Group();
  private readonly propLights: PropLight[] = [];
  private readonly gunLight: PropLight;
  private readonly cubes: CubeRenderTarget[] = [];
  private readonly followEye: boolean;
  private readonly waters: WaterView[] = [];
  private readonly levelView: LevelView | null;
  private readonly fog: Fog;
  private readonly probes: ProbeGrid;
  private probesBuilt = false;

  /** @param onProgress Called with the share of files that have arrived, 0 to 1. */
  static async create(view: View, sim: Sim, room: RoomData, props: PropViews, gun: Object3D, onProgress: (share: number) => void): Promise<LitStage> {
    const layout = buildFaces(room);
    const used = layout.faces.flatMap((f) => (f.blend ? [f.material, f.blend.material] : [f.material]));
    const materials = [...new Set([...used, ...SKYBOX_MATERIALS])];
    let done = 0;
    let total = 0;
    const track = <T>(p: Promise<T>): Promise<T> => {
      total++;
      return p.then((v) => (onProgress(++done / total), v));
    };
    const loadTexture = (name: string, color: boolean) => track(loadTextureFile(name, color));
    const [bake, detail, average, decals, ...sets] = await Promise.all([
      track(loadBake(room, layout)),
      loadTexture('detail', false),
      fetch('textures/average.json').then((r) => r.json() as Promise<Record<string, Vec3>>),
      loadDecalTextures(room.decals ?? [], loadTexture),
      ...materials.map(async (id) => {
        const [base, normal] = await Promise.all([loadTexture(`${id}_base`, true), loadTexture(`${id}_normal`, false)]);
        return { id, base, normal };
      }),
    ]);
    const textures = Object.fromEntries(sets.map((s) => [s.id, { base: s.base, normal: s.normal, detail }]));
    return new LitStage(view, sim, room, props, gun, layout, bake, textures, average, decals);
  }

  private constructor(
    private readonly view: View, private readonly sim: Sim, private readonly room: RoomData, private readonly props: PropViews, gun: Object3D,
    layout: FaceLayout, bake: { lightmap: DataArrayTexture; probes: ProbeGrid }, textures: Record<string, WorldTextures>,
    average: Record<string, Vec3>, decalTextures: Map<DecalId, Texture>,
  ) {
    const { scene, renderer } = view;
    worldDebug.exposure.value = room.debugExposure ?? 0.5;
    this.probes = bake.probes;
    const air = room.air;
    const lo = [0, 1, 2].map((i) => Math.min(...air.map((a) => a.min[i])));
    const hi = [0, 1, 2].map((i) => Math.max(...air.map((a) => a.max[i])));
    const radius = Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 2 + 1;
    this.followEye = radius > SHADOW_RADIUS;
    this.shadows = new BlobShadows(new Vector3((lo[0] + hi[0]) / 2, 0, (lo[2] + hi[2]) / 2), Math.min(radius, SHADOW_RADIUS));

    const makeCube = (size: number) => new CubeRenderTarget(size, {
      type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
    });
    for (let i = 0; i < room.cubemaps.length; i++) this.cubes.push(makeCube(CUBE_SIZE));
    const blank = makeCube(4).texture as CubeTexture;
    const assign: (() => void)[] = [];

    // One mesh per material and cubemap
    const groups = new Map<string, Face[]>();
    for (const f of layout.faces) {
      const c = at(f, f.width / 2, f.height / 2, 0.3);
      const d = room.cubemaps.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]));
      const key = `${f.material}|${d.indexOf(Math.min(...d))}|${f.blend?.material ?? ''}`;
      groups.set(key, [...(groups.get(key) ?? []), f]);
    }
    for (const [key, faces] of groups) {
      const [id, cube, second] = key.split('|') as [WorldMaterialId, string, WorldMaterialId | ''];
      const walls = room.cubeBoxes?.[+cube];
      const s = SPEC[id];
      const { material, setCubemap } = createWorldMaterial({
        textures: textures[id], lightmap: bake.lightmap, cubemap: blank,
        cubeRoom: walls ? { pos: room.cubemaps[+cube], ...walls } : undefined,
        shadows: this.shadows, detailScale: s.detail, f0: s.f0, tint: s.tint,
        second: second ? { textures: textures[second], average: average[id].reduce((a, b) => a + b, 0) / 3 } : undefined,
      });
      this.world.add(new Mesh(worldGeometry(faces, layout), material));
      assign.push(() => setCubemap(this.cubes[+cube].texture as CubeTexture));
    }
    this.world.add(fixtures(room));
    this.decals = new DecalViews(room, layout, decalTextures, bake.lightmap, this.shadows);
    this.world.add(this.decals.root);
    scene.add(this.world);
    // Walls never move
    this.world.updateMatrixWorld(true);
    this.world.traverse((o) => (o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false));
    scene.background = null;
    this.fog = new Fog(new Color(...room.fog.color), room.fog.near, room.fog.far);
    scene.fog = this.fog;
    this.skybox = new Skybox(room, textures);
    view.backdrop = this.skybox;

    const lights = localLights(room);
    const makeLight = () => new PropLight(bake.probes, lights, sim.physics);
    for (const p of sim.physics.props) {
      const light = makeLight();
      this.propLights.push(light);
      lightWithProbes(props.viewOf(p), light);
      this.shadows.addCaster(props.viewOf(p));
    }
    this.gunLight = makeLight();
    lightWithProbes(gun, this.gunLight);

    this.levelView = sim.level && new LevelView(sim.level, sim.drones, textures, makeLight);
    if (this.levelView) scene.add(this.levelView.root);
    this.levelView?.update(0, 1);

    this.captureCubemaps(room, renderer);
    for (const set of assign) set();
    for (const w of room.level?.water ?? []) {
      const at = [(w.min[0] + w.max[0]) / 2, w.max[1] + 1.5, (w.min[2] + w.max[2]) / 2];
      const d = room.cubemaps.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]));
      const v = new WaterView(w, this.cubes[d.indexOf(Math.min(...d))].texture as CubeTexture, makeLight());
      this.waters.push(v);
      scene.add(v.mesh);
    }
    this.cubeBalls();
  }

  /** Render the lit room from each hand-placed point. Reflections are off, so captures do not feed on themselves. */
  private captureCubemaps(room: RoomData, renderer: View['renderer']): void {
    const { scene } = this.view;
    this.props.root.visible = false;
    worldDebug.specular.value = 0;
    this.shadows.render(renderer, scene);
    this.skybox.enter(scene);
    renderer.autoClear = true;
    room.cubemaps.forEach((p, i) => {
      const cam = new CubeCamera(0.05, 1500, this.cubes[i]);
      cam.position.set(...p);
      cam.updateMatrixWorld();
      cam.update(renderer, scene);
    });
    this.skybox.leave();
    worldDebug.specular.value = 1;
    this.props.root.visible = true;
  }

  private cubeBalls(): void {
    this.room.cubemaps.forEach((p, i) => {
      const ball = new Mesh(new SphereGeometry(0.22, 32, 20), new MeshBasicMaterial({ envMap: this.cubes[i].texture, fog: false }));
      ball.position.set(...p);
      this.cubeView.add(ball);
    });
    this.probeView.visible = this.cubeView.visible = false;
    this.view.scene.add(this.probeView, this.cubeView);
  }

  /** Built on first use: a whole level has thousands of probes. */
  private buildProbeView(grid: ProbeGrid): void {
    this.probesBuilt = true;
    const proto = new SphereGeometry(0.07, 12, 8);
    const pos = proto.attributes.position;
    const nor = proto.attributes.normal;
    const count = grid.valid.reduce((a, b) => a + b, 0);
    const P = new Float32Array(count * pos.count * 3);
    const C = new Float32Array(count * pos.count * 3);
    const I = new Uint32Array(count * proto.index!.count);
    let k = 0;
    grid.valid.forEach((ok, i) => {
      if (!ok) return;
      const g = [i % grid.dims[0], Math.floor(i / grid.dims[0]) % grid.dims[1], Math.floor(i / (grid.dims[0] * grid.dims[1]))];
      const cube = grid.colors.subarray(i * 18, i * 18 + 18);
      for (let v = 0; v < pos.count; v++) {
        const o = (k * pos.count + v) * 3;
        P.set([0, 1, 2].map((a) => grid.min[a] + g[a] * grid.step + pos.getComponent(v, a)), o);
        C.set(evalCube(cube, [nor.getX(v), nor.getY(v), nor.getZ(v)]), o);
      }
      for (let j = 0; j < proto.index!.count; j++) I[k * proto.index!.count + j] = proto.index!.getX(j) + k * pos.count;
      k++;
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(P, 3));
    g.setAttribute('color', new BufferAttribute(C, 3));
    g.setIndex(new BufferAttribute(I, 1));
    this.probeView.add(new Mesh(g, new MeshBasicMaterial({ vertexColors: true, fog: false })));
  }

  /** Handles debug keys 1 to 5. Returns a line for the toast. */
  toggle(key: 1 | 2 | 3 | 4 | 5): string {
    const d = worldDebug;
    const flip = (u: { value: number }) => (u.value = u.value ? 0 : 1);
    const on = (v: unknown) => (v ? 'on' : 'off');
    switch (key) {
      case 1: return `Lightmap only ${on(flip(d.lightmapOnly))}`;
      case 2: return `Normal maps ${on(!flip(d.normalOff))}`;
      case 3:
        d.basisLayer.value = d.basisLayer.value >= 2 ? -1 : d.basisLayer.value + 1;
        return d.basisLayer.value < 0 ? 'Basis layers off' : `Basis layer ${d.basisLayer.value}`;
      case 4:
        if (!this.probesBuilt) this.buildProbeView(this.probes);
        return `Probes ${on((this.probeView.visible = !this.probeView.visible))}`;
      case 5:
        this.cubeView.visible = !this.cubeView.visible;
        d.cubemapOnly.value = this.cubeView.visible ? 1 : 0;
        return `Cubemaps ${on(this.cubeView.visible)}`;
    }
  }

  /** Call after prop views have moved, before the main render. */
  update(dt: number, eye: Vector3, alpha: number): void {
    this.sim.physics.props.forEach((p, i) => p.active && this.propLights[i].update(this.props.viewOf(p).position, dt));
    this.levelView?.update(dt, alpha);
    for (const w of this.waters) w.update(dt);
    if (this.followEye) this.shadows.center(eye);

    // Underwater the view closes in and turns green
    const surface = this.sim.physics.water?.surfaceAt(eye.x, eye.y, eye.z) ?? null;
    this.underwater = surface !== null && eye.y < surface;
    const { fog } = this.room;
    if (this.underwater) this.fog.color.setRGB(0.05, 0.075, 0.05);
    else this.fog.color.setRGB(...fog.color);
    this.fog.near = this.underwater ? 0 : fog.near;
    this.fog.far = this.underwater ? 11 : fog.far;
    this.gunLight.update(eye, dt);
    this.shadows.render(this.view.renderer, this.view.scene);
  }

  lightOf(index: number): PropLight {
    return this.propLights[index];
  }
}

async function loadTextureFile(name: string, color: boolean): Promise<Texture> {
  const loader = new ImageBitmapLoader();
  // Alpha carries the specular mask, so the browser must not premultiply. Row 0 is v = 0, so there is no flip.
  loader.setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'from-image' });
  const t = new Texture(await loader.loadAsync(`textures/${name}.png`));
  t.flipY = false;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = ANISOTROPY;
  if (color) t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

async function loadBake(room: RoomData, layout: FaceLayout): Promise<{ lightmap: DataArrayTexture; probes: ProbeGrid }> {
  const get = async (ext: string) => {
    const r = await fetch(`baked/${room.name}.${ext}`);
    if (!r.ok) throw new Error(`No baked light for "${room.name}". Run: npm run bake ${room.name}`);
    return r;
  };
  const [meta, data] = await Promise.all([
    get('json').then((r) => r.json() as Promise<BakeMeta>),
    get('bin').then((r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
  ]);
  if (meta.hash !== roomHash(room) || meta.width !== layout.width || meta.height !== layout.height) {
    throw new Error(`Baked light for "${room.name}" is out of date. Run: npm run bake ${room.name}`);
  }
  const half = new Uint16Array(data);
  const texels = meta.width * meta.height * 4 * meta.layers;
  const lightmap = new DataArrayTexture(half.subarray(0, texels), meta.width, meta.height, meta.layers);
  lightmap.format = RGBAFormat;
  lightmap.type = HalfFloatType;
  lightmap.minFilter = lightmap.magFilter = LinearFilter;
  lightmap.needsUpdate = true;
  const { min, step, dims, valid } = meta.probes;
  return {
    lightmap,
    probes: {
      min, step, dims,
      valid: Uint8Array.from(valid, Number),
      colors: Float32Array.from(half.subarray(texels), (h) => DataUtils.fromHalfFloat(h)),
    },
  };
}

/** Blended ground needs vertices to paint on. Everything else is one quad per face. */
const BLEND_CELL = 0.4;

export function worldGeometry(faces: Face[], layout: FaceLayout): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const tan: number[] = [];
  const uvs: number[] = [];
  const lm: number[] = [];
  const blend: number[] = [];
  const idx: number[] = [];
  for (const f of faces) {
    const o = pos.length / 3;
    const nx = f.blend ? Math.ceil(f.width / BLEND_CELL) : 1;
    const ny = f.blend ? Math.ceil(f.height / BLEND_CELL) : 1;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const [u, v] = [(i / nx) * f.width, (j / ny) * f.height];
        const p = at(f, u, v);
        pos.push(...p);
        nor.push(...f.n);
        tan.push(...f.t);
        uvs.push(dot(p, f.t) / TILE, dot(p, f.b) / TILE);
        lm.push(...lightmapUv(f, layout, u, v));
        blend.push(f.blend ? groundAlpha(f.blend, p[0], p[2]) : 0);
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = o + j * (nx + 1) + i;
        idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1);
      }
    }
  }
  const g = new BufferGeometry();
  const set = (name: string, data: number[], size: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
  set('position', pos, 3);
  set('normal', nor, 3);
  set('frameT', tan, 3);
  set('uv', uvs, 2);
  set('lightmapUv', lm, 2);
  if (faces.some((f) => f.blend)) set('blend', blend, 1);
  g.setIndex(idx);
  return g;
}

/** Simple visible lamps where the light comes from. */
function fixtures(room: RoomData): Object3D {
  const bulb = new MeshBasicMaterial({ color: new Color(1, 0.86, 0.6), fog: false });
  const shade = new MeshBasicMaterial({ color: new Color(0.035, 0.05, 0.042), side: DoubleSide });
  const tube = new MeshBasicMaterial({ color: new Color(0.92, 1, 0.92), fog: false });
  const tray = new MeshBasicMaterial({ color: new Color(0.06, 0.07, 0.062) });
  const all = new Group();
  const add = (g: BufferGeometry, m: MeshBasicMaterial, x: number, y: number, z: number) => {
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    all.add(mesh);
    return mesh;
  };
  for (const l of room.lights) {
    if (l.kind === 'point') {
      const [x, y, z] = l.pos;
      add(new SphereGeometry(0.045, 14, 10), bulb, x, y, z);
      add(new ConeGeometry(0.15, 0.12, 18, 1, true), shade, x, y + 0.07, z);
    }
    if (l.kind === 'area') {
      const [w, d] = [l.edgeU[0], l.edgeV[2]];
      const [x, y, z] = [l.corner[0] + w / 2, l.corner[1], l.corner[2] + d / 2];
      add(new PlaneGeometry(w, d), tube, x, y, z).rotation.x = Math.PI / 2;
      add(new BoxGeometry(w + 0.12, 0.07, d + 0.12), tray, x, y + 0.037, z);
    }
  }
  return mergeParts(all);
}
