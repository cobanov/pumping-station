/** Loaded in the browser by shader.spec.ts. Runs the game's real shader code and reads the pixels back. */
import {
  BackSide, DataArrayTexture, DataTexture, FloatType, HalfFloatType, Mesh, MeshBasicNodeMaterial, NearestFilter, OrthographicCamera,
  PerspectiveCamera, PlaneGeometry, RenderTarget, Scene, SphereGeometry, Vector3, WebGPURenderer, type Texture,
} from 'three/webgpu';
import { cameraPosition, cubeTexture, positionWorld, vec3, vec4 } from 'three/tsl';
import { LIGHTING_ROOM } from '../../src/level/lightingRoom';
import { BlobShadows } from '../../src/render/blobShadows';
import { worldGeometry } from '../../src/render/litStage';
import { createWorldMaterial, rnmDiffuse, worldDebug } from '../../src/render/worldMaterial';
import { at, buildFaces } from '../../src/shared/faces';

/* eslint-disable @typescript-eslint/no-explicit-any */
type V3 = [number, number, number];

async function lab(webgl: boolean) {
  const renderer = new WebGPURenderer({ forceWebGL: webgl });
  await renderer.init();
  return renderer;
}

async function pixel(renderer: WebGPURenderer, scene: Scene, camera: any): Promise<number[]> {
  const rt = new RenderTarget(1, 1, { type: FloatType });
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  return Array.from((await renderer.readRenderTargetPixelsAsync(rt, 0, 0, 1, 1)) as Float32Array).slice(0, 3);
}

/** rnmDiffuse on its own. */
export async function rnm(webgl: boolean, n: V3, l: [V3, V3, V3]): Promise<number[]> {
  const renderer = await lab(webgl);
  const m = new MeshBasicNodeMaterial();
  m.colorNode = vec4((rnmDiffuse as any)(vec3(...n), vec3(...l[0]), vec3(...l[1]), vec3(...l[2])), 1);
  const scene = new Scene();
  scene.add(new Mesh(new PlaneGeometry(2, 2), m));
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  cam.position.z = 1;
  return pixel(renderer, scene, cam);
}

/** The whole world material on one face per direction, with layers colored grey, red, green and blue. */
export async function world(webgl: boolean, n: V3): Promise<number[][]> {
  const renderer = await lab(webgl);
  const layout = buildFaces(LIGHTING_ROOM);
  const tex = (px: number[]) => {
    const t = new DataTexture(new Uint8Array(px), 1, 1);
    t.needsUpdate = true;
    return t as Texture;
  };
  const texels = layout.width * layout.height;
  const lm = new Float32Array(texels * 16);
  [[0.5, 0.5, 0.5], [1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((c, k) => {
    for (let i = 0; i < texels; i++) lm.set([...c, 1], (k * texels + i) * 4);
  });
  const lightmap = new DataArrayTexture(lm, layout.width, layout.height, 4);
  lightmap.type = FloatType;
  lightmap.minFilter = lightmap.magFilter = NearestFilter;
  lightmap.needsUpdate = true;
  const { CubeRenderTarget } = await import('three/webgpu');
  const { material } = createWorldMaterial({
    textures: {
      base: tex([255, 255, 255, 255]), detail: tex([128, 128, 128, 255]),
      normal: tex([...n.map((c) => Math.round((c * 0.5 + 0.5) * 255)), 0]),
    },
    lightmap, cubemap: new CubeRenderTarget(4, { type: HalfFloatType }).texture as any,
    shadows: new BlobShadows(new Vector3(), 5), detailScale: 1, f0: 0.1, tint: [1, 1, 1],
  });
  const out: number[][] = [];
  const seen = new Set<string>();
  for (const f of layout.faces) {
    if (seen.has(String(f.n))) continue;
    seen.add(String(f.n));
    const scene = new Scene();
    scene.add(new Mesh(worldGeometry([f], layout), material));
    const cam = new OrthographicCamera(-0.01, 0.01, 0.01, -0.01, 0.01, 2);
    cam.position.set(...(at(f, f.width / 2, f.height / 2, 1) as V3));
    if (Math.abs(f.n[1]) > 0.5) cam.up.set(0, 0, 1);
    cam.lookAt(new Vector3(...at(f, f.width / 2, f.height / 2)));
    cam.updateMatrixWorld();
    out.push(await pixel(renderer, scene, cam));
  }
  return out;
}

/** Average difference between a cubemap and the scene drawn directly, next to the same for a mirrored cubemap. */
export async function cubemaps(game: any): Promise<{ right: number; mirrored: number }[]> {
  const { view, stage } = game;
  const N = 48;
  const rt = new RenderTarget(N, N, { type: FloatType });
  const grab = async (scene: Scene, cam: any) => {
    // The game loop leaves this off between its passes
    view.renderer.autoClear = true;
    view.renderer.setRenderTarget(rt);
    view.renderer.render(scene, cam);
    view.renderer.setRenderTarget(null);
    return (await view.renderer.readRenderTargetPixelsAsync(rt, 0, 0, N, N)) as Float32Array;
  };
  const diff = (a: Float32Array, b: Float32Array) => {
    let s = 0;
    let n = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (i % 4 !== 3) (s += Math.abs(Math.min(a[i], 1) - Math.min(b[i], 1)), n++);
    return s / n;
  };
  const out = [];
  stage.skybox.enter(view.scene);
  for (let i = 0; i < LIGHTING_ROOM.cubemaps.length; i++) {
    const p = new Vector3(...LIGHTING_ROOM.cubemaps[i]);
    const ball = (flip: number) => {
      const m = new MeshBasicNodeMaterial();
      const d: any = positionWorld.sub(cameraPosition);
      m.colorNode = vec4((cubeTexture(stage.cubes[i].texture, d.mul(vec3(flip, 1, 1))) as any).level(0).rgb, 1);
      m.side = BackSide;
      const s = new Scene();
      const mesh = new Mesh(new SphereGeometry(5, 48, 32), m);
      mesh.position.copy(p);
      s.add(mesh);
      return s;
    };
    const [good, bad] = [ball(1), ball(-1)];
    const sum = { right: 0, mirrored: 0 };
    const dirs = [[1, 0.1, 0.4], [-1, 0.2, 0.3], [0.3, 0, -1], [-0.4, -0.2, 1], [0.2, 1, 0.1], [0.3, -1, 0.2]];
    for (const d of dirs) {
      const cam = new PerspectiveCamera(70, 1, 0.05, 1500);
      cam.position.copy(p);
      cam.lookAt(p.clone().add(new Vector3(d[0], d[1], d[2])));
      cam.updateMatrixWorld();
      game.view.scene.getObjectById(stage.props.root.id).visible = false;
      worldDebug.specular.value = 0;
      const truth = await grab(view.scene, cam);
      worldDebug.specular.value = 1;
      stage.props.root.visible = true;
      sum.right += diff(truth, await grab(good, cam)) / dirs.length;
      sum.mirrored += diff(truth, await grab(bad, cam)) / dirs.length;
    }
    out.push(sum);
  }
  stage.skybox.leave();
  return out;
}
