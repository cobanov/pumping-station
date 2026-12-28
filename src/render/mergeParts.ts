import { BufferGeometry, Matrix4, Mesh, type Material, type Object3D } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Joins the meshes of a model into one per material, in place, because every mesh is a draw call and most are drawn twice.
 * An object with a name moves on its own: it stays, and only the parts under it are joined.
 */
export function mergeParts<T extends Object3D>(root: T): T {
  root.updateMatrixWorld(true);
  const owners: Object3D[] = [root];
  root.traverse((o) => void (o.name && o !== root && owners.push(o)));
  for (const owner of owners) {
    const toOwner = new Matrix4().copy(owner.matrixWorld).invert();
    const parts = new Map<Material, Mesh[]>();
    const visit = (o: Object3D) => {
      if (o.name && o !== owner) return;
      const m = o as Mesh;
      if (m.isMesh && m !== owner) parts.set(m.material as Material, [...(parts.get(m.material as Material) ?? []), m]);
      o.children.forEach(visit);
    };
    visit(owner);
    for (const [material, meshes] of parts) {
      const geometries = meshes.map((m) => {
        const flat = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
        const g = new BufferGeometry();
        for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, flat.getAttribute(a).clone());
        return g.applyMatrix4(new Matrix4().multiplyMatrices(toOwner, m.matrixWorld));
      });
      const joined = new Mesh(mergeGeometries(geometries), material);
      joined.castShadow = joined.receiveShadow = true;
      meshes.forEach((m) => m.removeFromParent());
      owner.add(joined);
    }
  }
  return root;
}
