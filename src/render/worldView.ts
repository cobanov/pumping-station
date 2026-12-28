import {
  BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Vector3,
} from 'three/webgpu';
import type { Brush, BrushMaterial, Level } from '../level/greybox';
import { GRID_TILE, gridTexture, labelTexture, targetTexture } from './textures';

const FACES: { n: [number, number, number]; u: [number, number, number]; v: [number, number, number] }[] = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];

/** All brushes of one material as a single mesh. UVs come from world position, so tiling runs on across brushes. */
function brushGeometry(brushes: Brush[], tile: number): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = new Vector3();
  const u = new Vector3();
  const v = new Vector3();
  const p = new Vector3();
  for (const b of brushes) {
    for (const f of FACES) {
      const base = pos.length / 3;
      n.set(...f.n);
      u.set(...f.u);
      v.set(...f.v);
      const c = n.clone().multiply(b.half);
      const hu = u.clone().multiply(b.half);
      const hv = v.clone().multiply(b.half);
      const wn = n.clone().applyQuaternion(b.rot);
      const wu = u.clone().applyQuaternion(b.rot);
      const wv = v.clone().applyQuaternion(b.rot);
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        p.copy(c).addScaledVector(hu, su).addScaledVector(hv, sv).applyQuaternion(b.rot).add(b.center);
        pos.push(p.x, p.y, p.z);
        nor.push(wn.x, wn.y, wn.z);
        uv.push(p.dot(wu) / tile, p.dot(wv) / tile);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

export function buildWorldView(level: Level): Group {
  const root = new Group();
  const kinds = new Set<BrushMaterial>(level.brushes.map((b) => b.material));
  for (const kind of kinds) {
    const mesh = new Mesh(
      brushGeometry(level.brushes.filter((b) => b.material === kind), GRID_TILE),
      new MeshLambertMaterial({ map: gridTexture(kind) }),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }
  for (const l of level.labels) {
    const m = new Mesh(
      new PlaneGeometry(l.size * 4, l.size),
      new MeshBasicMaterial({ map: labelTexture(l.text), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    m.position.copy(l.pos);
    m.rotation.y = l.yaw;
    root.add(m);
  }
  const target = new Mesh(new PlaneGeometry(2.6, 2.6), new MeshLambertMaterial({ map: targetTexture() }));
  target.position.set(15.79, 2, 4.2);
  target.rotation.y = -Math.PI / 2;
  target.receiveShadow = true;
  root.add(target);
  return root;
}
