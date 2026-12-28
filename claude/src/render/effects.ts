import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, DstColorFactor, Group, Mesh, MeshBasicNodeMaterial,
  NormalBlending, PlaneGeometry, Quaternion, Vector3, ZeroFactor, type PerspectiveCamera, type Texture,
} from 'three/webgpu';
import { attribute, texture, uv, vec4 } from 'three/tsl';
import { fbm, step } from '../shared/noise';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;
type RGB = [number, number, number];

function sprite(paint: (u: number, v: number, r: number) => number): Texture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const [u, v] = [(x + 0.5) / S, (y + 0.5) / S];
    img.data.set([255, 255, 255, 255 * Math.min(1, Math.max(0, paint(u, v, Math.hypot(u - 0.5, v - 0.5) * 2)))], (y * S + x) * 4);
  }
  g.putImageData(img, 0, 0);
  return new CanvasTexture(c);
}

interface Particle {
  pos: Vector3;
  vel: Vector3;
  age: number;
  life: number;
  size: number;
  grow: number;
  spin: number;
  angle: number;
  gravity: number;
  drag: number;
  from: RGB;
  to: RGB;
  alpha: number;
  /** Length along the velocity, for sparks and drops. */
  stretch: number;
}

/** Camera-facing quads, rebuilt on the CPU each frame. One draw call per layer. */
class Layer {
  readonly mesh: Mesh;
  private readonly list: Particle[] = [];
  private readonly pos: BufferAttribute;
  private readonly tint: BufferAttribute;

  constructor(private readonly max: number, map: Texture, additive: boolean, depthTest = true) {
    const g = new BufferGeometry();
    this.pos = new BufferAttribute(new Float32Array(max * 12), 3);
    this.tint = new BufferAttribute(new Float32Array(max * 16), 4);
    const uvs = new Float32Array(max * 8);
    const idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) {
      uvs.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
      idx.set([0, 1, 2, 0, 2, 3].map((k) => k + i * 4), i * 6);
    }
    g.setAttribute('position', this.pos);
    g.setAttribute('tint', this.tint);
    g.setAttribute('uv', new BufferAttribute(uvs, 2));
    g.setIndex(new BufferAttribute(idx, 1));
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest, fog: false, blending: additive ? AdditiveBlending : NormalBlending });
    const t: N = attribute<'vec4'>('tint', 'vec4');
    m.colorNode = vec4(t.rgb, t.a.mul((texture(map, uv()) as N).a));
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
  }

  add(p: Partial<Particle> & { pos: Vector3 }): void {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({
      vel: new Vector3(), age: 0, life: 1, size: 0.2, grow: 0, spin: 0, angle: Math.random() * 6.3, gravity: 0, drag: 0,
      from: [1, 1, 1], to: p.from ?? [1, 1, 1], alpha: 1, stretch: 0, ...p,
    });
  }

  clear(): void {
    this.list.length = 0;
  }

  update(dt: number, camera: PerspectiveCamera): void {
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const a = new Vector3();
    const b = new Vector3();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if ((p.age += dt) >= p.life) this.list.splice(i, 1);
    }
    this.list.forEach((p, i) => {
      p.vel.y -= p.gravity * dt;
      p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      p.pos.addScaledVector(p.vel, dt);
      p.angle += p.spin * dt;
      const t = p.age / p.life;
      const size = p.size + p.grow * t;
      if (p.stretch > 0) {
        a.copy(p.vel).multiplyScalar(p.stretch);
        b.copy(p.pos).sub(camera.position).cross(a).normalize().multiplyScalar(size);
      } else {
        const [c, s] = [Math.cos(p.angle) * size, Math.sin(p.angle) * size];
        a.copy(right).multiplyScalar(c).addScaledVector(up, s);
        b.copy(right).multiplyScalar(-s).addScaledVector(up, c);
      }
      const fade = p.alpha * Math.min(1, t * 12) * (1 - t);
      for (let k = 0; k < 4; k++) {
        const [x, y] = [k === 1 || k === 2 ? 1 : -1, k > 1 ? 1 : -1];
        this.pos.setXYZ(i * 4 + k, p.pos.x + a.x * x + b.x * y, p.pos.y + a.y * x + b.y * y, p.pos.z + a.z * x + b.z * y);
        this.tint.setXYZW(i * 4 + k, ...(p.from.map((f, c) => f + (p.to[c] - f) * t) as RGB), fade);
      }
    });
    this.pos.needsUpdate = this.tint.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, this.list.length * 6);
    this.mesh.visible = this.list.length > 0;
  }
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const ball = (speed: number) => new Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(speed * Math.cbrt(Math.random()));
const SCORCHES = 14;

/** Sparks, smoke, fire, splashes and burn marks. */
export class Effects {
  readonly root = new Group();
  /** Camera shake, 0 to 1. */
  shake = 0;
  private readonly glow: Layer;
  private readonly puff: Layer;
  private readonly fire: Layer;
  /** Large flashes, drawn over everything so the ground does not cut them in a straight line. */
  private readonly flash: Layer;
  private readonly scorches: Mesh[] = [];
  private next = 0;

  constructor() {
    const soft = sprite((_u, _v, r) => (1 - step(0, 1, r)) ** 1.6);
    const cloud = sprite((u, v, r) => (1 - step(0.2, 0.95, r + (fbm(u, v, 4, 4, 77) - 0.5) * 1.1)) * (1 - step(0.7, 0.98, r)) * (0.2 + fbm(u, v, 5, 4, 12) * 1.1));
    this.glow = new Layer(400, soft, true);
    this.puff = new Layer(260, cloud, false);
    this.fire = new Layer(120, cloud, true);
    this.flash = new Layer(8, soft, true, false);
    this.root.add(this.puff.mesh, this.fire.mesh, this.glow.mesh, this.flash.mesh);

    const burn = sprite((u, v, r) => (1 - step(0.15, 0.95, r + (fbm(u, v, 6, 4, 5) - 0.5) * 0.7)) * (1 - step(0.75, 0.98, r)) * 0.85);
    const shape = new PlaneGeometry(1, 1);
    for (let i = 0; i < SCORCHES; i++) {
      // Multiplies what is under it, so burnt ground keeps its light
      const m = new MeshBasicNodeMaterial({ depthWrite: false, fog: false, transparent: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      m.blending = CustomBlending;
      m.blendSrc = DstColorFactor;
      m.blendDst = ZeroFactor;
      const k: N = (texture(burn, uv()) as N).a.oneMinus();
      m.colorNode = vec4(k, k, k, 1);
      const mesh = new Mesh(shape, m);
      mesh.visible = false;
      this.scorches.push(mesh);
      this.root.add(mesh);
    }
  }

  clear(): void {
    for (const l of [this.glow, this.puff, this.fire, this.flash]) l.clear();
    for (const s of this.scorches) s.visible = false;
    this.shake = 0;
  }

  update(dt: number, camera: PerspectiveCamera): void {
    this.shake = Math.max(0, this.shake - dt * 2.2);
    for (const l of [this.glow, this.puff, this.fire, this.flash]) l.update(dt, camera);
  }

  sparks(pos: Vector3, normal: Vector3 | null, count: number, speed = 5): void {
    for (let i = 0; i < count; i++) {
      const vel = ball(speed).addScaledVector(normal ?? new Vector3(), speed * 0.6);
      this.glow.add({ pos: pos.clone(), vel, life: rnd(0.2, 0.6), size: 0.012, stretch: 0.018, gravity: 12, drag: 1, from: [1, 0.85, 0.5], to: [1, 0.35, 0.08] });
    }
  }

  chips(pos: Vector3, dir: Vector3): void {
    for (let i = 0; i < 12; i++) {
      const vel = ball(2.4).addScaledVector(dir, -1.6);
      this.puff.add({ pos: pos.clone(), vel, life: rnd(0.4, 0.8), size: rnd(0.015, 0.035), stretch: 0.012, gravity: 12, from: [0.42, 0.3, 0.17] });
    }
    this.dust(pos, 3, [0.45, 0.38, 0.28]);
  }

  dust(pos: Vector3, count: number, color: RGB = [0.38, 0.38, 0.35], size = 0.18): void {
    for (let i = 0; i < count; i++) {
      this.puff.add({ pos: pos.clone().add(ball(size)), vel: ball(0.7), life: rnd(0.6, 1.2), size, grow: size * 2, drag: 2, alpha: 0.32, spin: rnd(-1, 1), from: color });
    }
  }

  smoke(pos: Vector3, size = 0.1): void {
    this.puff.add({ pos: pos.clone(), vel: new Vector3(rnd(-0.2, 0.2), rnd(0.6, 1.1), rnd(-0.2, 0.2)), life: rnd(0.9, 1.5), size, grow: 0.35, alpha: 0.4, spin: rnd(-1, 1), from: [0.1, 0.1, 0.1], to: [0.26, 0.27, 0.26] });
  }

  trail(pos: Vector3): void {
    this.glow.add({ pos: pos.clone(), life: 0.18, size: 0.11, grow: -0.08, from: [0.35, 0.75, 1], alpha: 0.7 });
  }

  flare(pos: Vector3, size: number, color: RGB, life = 0.12): void {
    this.glow.add({ pos: pos.clone(), life, size, from: color, alpha: 1.4 });
  }

  splash(pos: Vector3, strength: number): void {
    const n = Math.min(26, 5 + strength * 0.12);
    const power = Math.min(5, 1.6 + strength * 0.012);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.3;
      const vel = new Vector3(Math.cos(a) * rnd(0.3, 1.5), rnd(0.5, 1) * power, Math.sin(a) * rnd(0.3, 1.5));
      this.puff.add({ pos: pos.clone(), vel, life: rnd(0.4, 0.8), size: rnd(0.012, 0.03), stretch: 0.02, gravity: 13, alpha: 0.8, from: [0.6, 0.66, 0.6] });
    }
    for (let i = 0; i < 5; i++) {
      this.puff.add({ pos: pos.clone().add(ball(0.2).setY(0.05)), vel: ball(0.5).setY(0.5), life: rnd(0.4, 0.8), size: 0.16, grow: 0.4, alpha: 0.35, from: [0.55, 0.6, 0.56] });
    }
  }

  /** `ground` is the surface point below the blast, if there is one close by. `seen` is false behind a wall. */
  explosion(pos: Vector3, ground: Vector3 | null, eye: Vector3, seen: boolean): void {
    if (seen) this.flash.add({ pos: pos.clone(), life: 0.14, size: 3, from: [0.9, 0.6, 0.3], alpha: 0.9 });
    for (let i = 0; i < 20; i++) {
      this.fire.add({ pos: pos.clone().add(ball(0.5)), vel: ball(5.5).setY(rnd(0, 4.5)), life: rnd(0.35, 0.75), size: rnd(0.35, 0.7), grow: rnd(0.6, 1.3), drag: 4, spin: rnd(-2, 2), from: [1, 0.5, 0.16], to: [0.55, 0.07, 0.01], alpha: 0.55 });
    }
    for (let i = 0; i < 18; i++) {
      this.puff.add({ pos: pos.clone().add(ball(0.8)), vel: ball(3).setY(rnd(0.6, 3.2)), life: rnd(1.4, 2.8), size: rnd(0.4, 0.7), grow: rnd(1, 1.8), drag: 1.8, spin: rnd(-0.7, 0.7), from: [0.02, 0.02, 0.02], to: [0.2, 0.2, 0.19], alpha: 0.95 });
    }
    this.sparks(pos, new Vector3(0, 0.6, 0), 34, 12);
    this.shake = Math.max(this.shake, Math.min(1, 6 / (2 + pos.distanceTo(eye))));
    if (!ground) return;
    const m = this.scorches[this.next++ % SCORCHES];
    m.position.copy(ground).setY(ground.y + 0.012);
    m.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2).premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.random() * 6.3));
    m.scale.setScalar(rnd(2.6, 3.6));
    m.visible = true;
  }
}
