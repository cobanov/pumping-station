import type { CubeTexture, DataArrayTexture, Texture } from 'three/webgpu';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  attribute, cameraPosition, clamp, cross, cubeTexture, dot, float, Fn, max as tslMax, min as tslMin, mix, normalize, normalWorldGeometry, positionWorld,
  reflect, saturate, select, smoothstep, texture, uniform, uv, vec3, vec4,
} from 'three/tsl';
import { LAYER_BASIS, LAYER_FLAT, RNM_BASIS, type Vec3 } from '../shared/rnm';
import type { BlobShadows } from './blobShadows';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

/** Blend three directional light samples for a tangent-space normal. Mirrors rnmWeights() on the CPU. */
export const rnmDiffuse = Fn(([n, l0, l1, l2]: N[]) => {
  const w = saturate(vec3(
    dot(n, vec3(...RNM_BASIS[0])),
    dot(n, vec3(...RNM_BASIS[1])),
    dot(n, vec3(...RNM_BASIS[2])),
  )).toVar();
  w.assign(w.mul(w));
  return l0.mul(w.x).add(l1.mul(w.y)).add(l2.mul(w.z)).div(w.x.add(w.y).add(w.z));
});

/** Direction from the cubemap's position to where a reflected ray meets the walls. */
function toWalls(R: N, { pos, min, max }: { pos: Vec3; min: Vec3; max: Vec3 }): N {
  const p: N = clamp(positionWorld, vec3(...min), vec3(...max)).toVar();
  const far: N = tslMax(vec3(...max).sub(p).div(R), vec3(...min).sub(p).div(R)).toVar();
  return p.add(R.mul(tslMin(far.x, far.y, far.z))).sub(vec3(...pos));
}

/** Debug switches shared by every world material. */
export const worldDebug = {
  /** Brightness of the raw light views. */
  exposure: uniform(0.5),
  /** 1 shows baked light on plain grey. */
  lightmapOnly: uniform(0),
  /** 1 replaces every normal map with a flat one. */
  normalOff: uniform(0),
  /** 0, 1 or 2 shows one basis layer. -1 is off. */
  basisLayer: uniform(-1),
  /** 1 shows only the assigned cubemap reflection. */
  cubemapOnly: uniform(0),
  /** 0 while the cubemaps themselves are being captured. */
  specular: uniform(1),
};

export interface WorldTextures {
  base: Texture;
  /** Normal in RGB, specular mask in alpha. */
  normal: Texture;
  detail: Texture;
}

/** Second ground material, mixed in by the `blend` vertex attribute. */
export interface SecondLayer {
  textures: WorldTextures;
  /** Average brightness of the first base texture. Its dark gaps fill up first. */
  average: number;
}

export interface WorldMaterialOptions {
  textures: WorldTextures;
  lightmap: DataArrayTexture;
  /** Placeholder until setCubemap() is called. */
  cubemap: CubeTexture;
  /** Where the cubemap was taken and the walls around it. Without it reflections are infinitely far away. */
  cubeRoom?: { pos: Vec3; min: Vec3; max: Vec3 };
  shadows: BlobShadows;
  /** Detail tiles per base tile. */
  detailScale: number;
  f0: number;
  tint: [number, number, number];
  second?: SecondLayer;
}

export interface WorldMaterial {
  material: MeshBasicNodeMaterial;
  /** Swap the reflection. A cubemap cannot be read while it is being captured. */
  setCubemap(cube: CubeTexture): void;
}

/** Lightmapped world surface: radiosity normal mapping plus a masked cubemap reflection. */
export function createWorldMaterial(o: WorldMaterialOptions): WorldMaterial {
  const d = worldDebug;
  const lmUv = attribute<'vec2'>('lightmapUv', 'vec2');
  const layer = (i: number): N => (texture(o.lightmap, lmUv) as N).depth(i).rgb;

  let normalSample: N = texture(o.textures.normal, uv());
  let base: N = texture(o.textures.base, uv()).rgb;
  if (o.second) {
    const height = saturate(dot(base, vec3(1 / 3)).div(o.second.average * 2));
    const alpha: N = attribute<'float'>('blend', 'float');
    const k = smoothstep(height.mul(0.7), height.mul(0.7).add(0.3), alpha).toVar();
    base = mix(base, (texture(o.second.textures.base, uv()) as N).rgb, k);
    normalSample = mix(normalSample, texture(o.second.textures.normal, uv()), k);
  }
  const mapped = normalize(normalSample.xyz.mul(2).sub(1));
  const n: N = select(d.normalOff.greaterThan(0.5), vec3(0, 0, 1), mapped);

  const T: N = normalize(attribute<'vec3'>('frameT', 'vec3'));
  const Ng: N = normalize(normalWorldGeometry);
  const B: N = cross(Ng, T);
  const Nw: N = normalize(T.mul(n.x).add(B.mul(n.y)).add(Ng.mul(n.z)));

  const l0 = layer(LAYER_BASIS);
  const l1 = layer(LAYER_BASIS + 1);
  const l2 = layer(LAYER_BASIS + 2);
  const single = select(d.basisLayer.lessThan(0.5), l0, select(d.basisLayer.lessThan(1.5), l1, l2));
  const light: N = rnmDiffuse(n, l0, l1, l2);

  const detail: N = texture(o.textures.detail, uv().mul(o.detailScale)).rgb;
  const albedo = base.mul(detail).mul(2);
  const shade: N = o.shadows.factor(positionWorld, Ng);
  const diffuse = albedo.mul(light).mul(shade);

  const V: N = normalize(cameraPosition.sub(positionWorld));
  const R = reflect(V.negate(), Nw);
  const envNode: N = cubeTexture(o.cubemap, o.cubeRoom ? toWalls(R, o.cubeRoom) : R);
  const env: N = envNode.level(1).rgb;
  const fresnel = mix(float(o.f0), float(1), saturate(dot(Nw, V)).oneMinus().pow(5));
  const specular = env.mul(normalSample.a).mul(vec3(...o.tint)).mul(fresnel).mul(d.specular);

  let color: N = diffuse.add(specular);
  color = select(d.lightmapOnly.greaterThan(0.5), layer(LAYER_FLAT).mul(d.exposure).mul(shade), color);
  color = select(d.basisLayer.greaterThan(-0.5), single.mul(d.exposure), color);
  color = select(d.cubemapOnly.greaterThan(0.5), env, color);

  const m = new MeshBasicNodeMaterial();
  m.colorNode = vec4(color, 1);
  return { material: m, setCubemap: (cube) => void (envNode.value = cube) };
}
