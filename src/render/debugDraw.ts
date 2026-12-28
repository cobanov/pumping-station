import {
  BoxGeometry, BufferAttribute, BufferGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments,
} from 'three/webgpu';
import type { Sim } from '../sim/sim';

export class DebugDraw {
  readonly root = new Group();
  showColliders = false;
  showGun = false;
  private colliders: LineSegments;
  private readonly target: LineSegments;
  private readonly error: LineSegments;

  constructor() {
    this.colliders = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true, fog: false }));
    this.target = new LineSegments(new EdgesGeometry(new BoxGeometry(2, 2, 2)), new LineBasicMaterial({ color: 0x6fe0b8, depthTest: false, fog: false }));
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    this.error = new LineSegments(g, new LineBasicMaterial({ color: 0xff5a3c, depthTest: false, fog: false }));
    for (const l of [this.colliders, this.target, this.error]) {
      l.frustumCulled = false;
      l.visible = false;
      l.renderOrder = 10;
    }
    this.root.add(this.colliders, this.target, this.error);
  }

  update(sim: Sim): void {
    this.colliders.visible = this.showColliders;
    if (this.showColliders) this.drawColliders(sim);

    const held = sim.gun.held;
    this.target.visible = this.error.visible = this.showGun && !!held;
    if (this.showGun && held) {
      this.target.position.copy(sim.gun.targetPos);
      this.target.quaternion.copy(sim.gun.targetRot);
      this.target.scale.copy(held.prop.half);
      const a = this.error.geometry.attributes.position as BufferAttribute;
      a.setXYZ(0, ...held.prop.pos.toArray());
      a.setXYZ(1, ...sim.gun.targetPos.toArray());
      a.needsUpdate = true;
    }
  }

  private drawColliders(sim: Sim): void {
    const { vertices, colors } = sim.physics.world.debugRender();
    const n = vertices.length / 3;
    const g = this.colliders.geometry;
    const old = g.attributes.position as BufferAttribute | undefined;
    if (!old || old.count < n) {
      // Grow into a new geometry: GPU buffers cannot be resized in place.
      const next = new BufferGeometry();
      const room = Math.ceil(n * 1.5);
      next.setAttribute('position', new BufferAttribute(new Float32Array(room * 3), 3));
      next.setAttribute('color', new BufferAttribute(new Float32Array(room * 3), 3));
      g.dispose();
      this.colliders.geometry = next;
    }
    const { position, color } = this.colliders.geometry.attributes as Record<string, BufferAttribute>;
    position.array.set(vertices);
    for (let i = 0; i < n; i++) color.array.set(colors.subarray(i * 4, i * 4 + 3), i * 3);
    position.needsUpdate = color.needsUpdate = true;
    this.colliders.geometry.setDrawRange(0, n);
  }
}
