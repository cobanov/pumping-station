import {
  BufferAttribute, BufferGeometry, CustomBlending, DstColorFactor, Group, Mesh, MeshBasicNodeMaterial, SrcColorFactor,
  type DataArrayTexture, type Texture,
} from 'three/webgpu';
import { attribute, float, Fn, mix, normalize, normalWorldGeometry, positionView, positionWorld, select, smoothstep, texture, uv, vec3, vec4 } from 'three/tsl';
import { clipDecal } from '../shared/decals';
import { at, lightmapUv, type FaceLayout } from '../shared/faces';
import { LAYER_FLAT } from '../shared/rnm';
import type { DecalId, RoomData, RoomDecal } from '../shared/room';
import type { BlobShadows } from './blobShadows';
import { worldDebug } from './worldMaterial';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

/** Lit decals have their own color. The rest multiply what is under them, so the wall keeps its bumps and light. */
const LIT = new Set<DecalId>(['moss', 'stripes', 'number', 'gauge']);

export async function loadDecalTextures(
  decals: RoomDecal[], load: (name: string, color: boolean) => Promise<Texture>,
): Promise<Map<DecalId, Texture>> {
  const ids = [...new Set(decals.map((d) => d.id))];
  return new Map(await Promise.all(ids.map(async (id) => [id, await load(`decals/${id}`, LIT.has(id))] as const)));
}

/** All projected decals of a room, one mesh per decal texture. */
export class DecalViews {
  readonly root = new Group();

  constructor(room: RoomData, layout: FaceLayout, textures: Map<DecalId, Texture>, lightmap: DataArrayTexture, shadows: BlobShadows) {
    for (const [id, map] of textures) {
      const lit = LIT.has(id);
      const mesh = new Mesh(
        geometry((room.decals ?? []).filter((d) => d.id === id), layout),
        lit ? litMaterial(map, lightmap, shadows) : modulateMaterial(map, room.fog),
      );
      mesh.renderOrder = lit ? 1 : 2;
      this.root.add(mesh);
    }
  }
}

function geometry(decals: RoomDecal[], layout: FaceLayout): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const lm: number[] = [];
  const idx: number[] = [];
  for (const d of decals) {
    for (const f of layout.faces) {
      const poly = clipDecal(d, f);
      const o = pos.length / 3;
      for (const p of poly) {
        pos.push(...at(f, p.u, p.v));
        nor.push(...f.n);
        uvs.push(p.s, p.t);
        lm.push(...lightmapUv(f, layout, p.u, p.v));
      }
      for (let i = 2; i < poly.length; i++) idx.push(o, o + i - 1, o + i);
    }
  }
  const g = new BufferGeometry();
  const set = (name: string, data: number[], size: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(data), size));
  set('position', pos, 3);
  set('normal', nor, 3);
  set('uv', uvs, 2);
  set('lightmapUv', lm, 2);
  g.setIndex(idx);
  return g;
}

/** Settings shared by every decal: drawn just in front of the wall, without writing depth. */
function overlay(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.transparent = true;
  m.depthWrite = false;
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1;
  m.polygonOffsetUnits = -4;
  return m;
}

const debugView = (): N => {
  const d = worldDebug;
  return d.lightmapOnly.greaterThan(0.5).or(d.basisLayer.greaterThan(-0.5)).or(d.cubemapOnly.greaterThan(0.5));
};

/** result = wall * decal * 2, so 0.5 leaves the wall alone. */
function modulateMaterial(map: Texture, fog: RoomData['fog']): MeshBasicNodeMaterial {
  const m = overlay();
  m.fog = false;
  m.blending = CustomBlending;
  m.blendSrc = DstColorFactor;
  m.blendDst = SrcColorFactor;
  m.colorNode = Fn(() => {
    // 8 bits have no exact 0.5: 128 / 255 is scaled back to it
    const c: N = (texture(map, uv()) as N).rgb.mul(255 / 256);
    // Fog has already been added to the wall, so the decal fades out with it
    const far = smoothstep(fog.near, fog.far, positionView.z.negate());
    return vec4(select(debugView(), vec3(0.5), mix(c, vec3(0.5), far)), 1);
  })();
  return m;
}

function litMaterial(map: Texture, lightmap: DataArrayTexture, shadows: BlobShadows): MeshBasicNodeMaterial {
  const m = overlay();
  const c: N = texture(map, uv());
  const light: N = (texture(lightmap, attribute<'vec2'>('lightmapUv', 'vec2')) as N).depth(LAYER_FLAT).rgb;
  m.colorNode = c.rgb.mul(light).mul(shadows.factor(positionWorld, normalize(normalWorldGeometry)));
  m.opacityNode = select(debugView(), float(0), c.a);
  return m;
}
