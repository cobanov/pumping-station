import {
  Color, MeshBasicMaterial, MeshBasicNodeMaterial, MeshLambertMaterial, MeshPhongMaterial, Vector3, Vector4,
  type Material, type Mesh, type Object3D, type Texture,
} from 'three/webgpu';
import {
  cameraPosition, dot, Fn, max, mix, normalize, normalWorld, positionWorld, saturate, select, texture, uniform, uv, vec3, vec4,
} from 'three/tsl';
import { LIGHT_SLOTS, type PropLight } from './propLight';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

const lightOf = (frame: any): PropLight | undefined => frame.object?.userData.light;
const perObject = <T extends Vector3 | Vector4>(value: T, read: (l: PropLight) => T): N =>
  ((uniform as N)(value) as N).onObjectUpdate((frame: any, self: any) => {
    const l = lightOf(frame);
    return l ? self.value.copy(read(l)) : self.value;
  });

const cube = Array.from({ length: 6 }, (_, i) => perObject(new Vector3(), (l) => l.cube[i]));
const slots = Array.from({ length: LIGHT_SLOTS }, (_, i) => ({
  at: perObject(new Vector4(0, 1, 0, 0), (l) => l.slots[i].at),
  color: perObject(new Vector3(), (l) => l.slots[i].color),
}));

/** Squared normal components pick and blend three of the six sides. */
export const ambientCube = Fn(([n]: N[]) => {
  const s = n.mul(n);
  return select(n.x.greaterThanEqual(0), cube[0], cube[1]).mul(s.x)
    .add(select(n.y.greaterThanEqual(0), cube[2], cube[3]).mul(s.y))
    .add(select(n.z.greaterThanEqual(0), cube[4], cube[5]).mul(s.z));
});

function createPropMaterial(map: Texture | null, color: Color, specular: Color | null, shininess: number): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.colorNode = Fn(() => {
    const n: N = normalize(normalWorld).toVar();
    const v: N = normalize(cameraPosition.sub(positionWorld)).toVar();
    const light: N = ambientCube(n).toVar();
    const gloss: N = vec3(0).toVar();
    for (const s of slots) {
      const to: N = s.at.xyz.sub(positionWorld.mul(s.at.w)).toVar();
      const d2 = dot(to, to);
      const power = s.color.mul(mix(1, d2.add(0.01).reciprocal(), s.at.w)).toVar();
      const l: N = normalize(to).toVar();
      // Half-Lambert wraps light around the shaded side
      light.addAssign(power.mul(dot(n, l).mul(0.5).add(0.5).pow(2)));
      if (specular) gloss.addAssign(power.mul(max(dot(n, normalize(l.add(v))), 0).pow(shininess)).mul(saturate(dot(n, l).mul(4))));
    }
    let base: N = vec3(color.r, color.g, color.b);
    if (map) base = base.mul((texture(map, uv()) as N).rgb);
    let out: N = base.mul(light);
    if (specular) out = out.add(gloss.mul(vec3(specular.r, specular.g, specular.b)).mul(1.5));
    return vec4(out, 1);
  })();
  return m;
}

const converted = new Map<Material, Material>();

/** Swap an object's standard materials for ones lit by its own PropLight. */
export function lightWithProbes(root: Object3D, light: PropLight): void {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.userData.light = light;
    const src = mesh.material as Material;
    if (!(src instanceof MeshLambertMaterial || src instanceof MeshPhongMaterial) || src instanceof MeshBasicMaterial) return;
    let m = converted.get(src);
    if (!m) {
      const phong = src instanceof MeshPhongMaterial ? src : null;
      m = createPropMaterial(src.map, src.color, phong?.specular ?? null, phong?.shininess ?? 1);
      converted.set(src, m);
    }
    mesh.material = m;
  });
}
