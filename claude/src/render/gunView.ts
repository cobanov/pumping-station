import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, LineBasicMaterial,
  LineSegments, MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, SRGBColorSpace, SphereGeometry,
  Sprite, SpriteMaterial, TorusGeometry, Vector3, type BufferGeometry as Geo, type Material,
} from 'three/webgpu';
import type { GravityGun } from '../sim/gravityGun';
import type { Player } from '../sim/player';
import { paintedMetal, woodTexture } from './textures';
import { mergeParts } from './mergeParts';

const FINGERS = 4;
const { damp, clamp } = MathUtils;

function part(geo: Geo, mat: Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): Mesh {
  const m = new Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

/**
 * The lifting tool: a cast pump housing with copper field windings, a wooden grip,
 * four flat steel fingers and a load gauge that shows the weight being carried.
 */
export class GunView {
  readonly root = new Group();
  private readonly body = new Group();
  private readonly fingers: Group[] = [];
  private readonly needle: Mesh;
  private readonly core: Mesh;
  private readonly glow: Sprite;
  private readonly arcs: LineSegments;
  private readonly arcPos: Float32Array;
  private readonly cold = new Color(0x27453f);
  private readonly hot = new Color(0xa8f2d8);

  private open = 0;
  private power = 0;
  private recoil = 0;
  private bobPhase = 0;
  private bobAmount = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private swayX = 0;
  private swayY = 0;

  constructor() {
    const green = new MeshPhongMaterial({ map: paintedMetal('#56675a', 41, 0.35), specular: 0x3a3d38, shininess: 30 });
    const steel = new MeshPhongMaterial({ map: paintedMetal('#83898a', 42, 0.2), specular: 0x6a6e6e, shininess: 45 });
    const dark = new MeshPhongMaterial({ color: 0x262a29, specular: 0x222424, shininess: 20 });
    const copper = new MeshPhongMaterial({ color: 0x9a5c38, specular: 0x8a6048, shininess: 40 });
    const brass = new MeshPhongMaterial({ color: 0x9c8444, specular: 0x8a7a48, shininess: 40 });
    const wood = new MeshLambertMaterial({ map: woodTexture(43) });
    const alongZ = Math.PI / 2;

    // Housing
    this.body.add(
      part(new CylinderGeometry(0.052, 0.06, 0.2, 20), green, 0, 0, 0.06, alongZ),
      part(new CylinderGeometry(0.066, 0.066, 0.022, 20), steel, 0, 0, -0.045, alongZ),
      part(new CylinderGeometry(0.066, 0.066, 0.014, 24), steel, 0, 0, 0.163, alongZ),
      part(new CylinderGeometry(0.05, 0.05, 0.02, 24), green, 0, 0, 0.176, alongZ),
      part(new CylinderGeometry(0.034, 0.034, 0.012, 20), dark, 0, 0, 0.19, alongZ),
      part(new TorusGeometry(0.024, 0.0042, 8, 20), brass, 0, 0, 0.206),
      part(new CylinderGeometry(0.005, 0.005, 0.03, 8), brass, 0, 0, 0.196, alongZ),
      part(new BoxGeometry(0.046, 0.005, 0.005), brass, 0, 0, 0.206),
      part(new BoxGeometry(0.005, 0.046, 0.005), brass, 0, 0, 0.206),
      part(new BoxGeometry(0.05, 0.03, 0.24), green, 0, -0.062, 0.05),
      part(new BoxGeometry(0.018, 0.02, 0.21), dark, 0, 0.066, 0.055),
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      for (const z of [-0.058, 0.172]) {
        this.body.add(part(new CylinderGeometry(0.005, 0.005, 0.008, 6), brass, Math.cos(a) * 0.058, Math.sin(a) * 0.058, z, alongZ));
      }
    }
    // Field windings around an open neck
    for (let i = 0; i < 5; i++) this.body.add(part(new TorusGeometry(0.04, 0.0075, 8, 22), copper, 0, 0, -0.066 - i * 0.0145));
    this.body.add(
      part(new CylinderGeometry(0.03, 0.036, 0.09, 16), dark, 0, 0, -0.095, alongZ),
      part(new TorusGeometry(0.05, 0.009, 10, 24), steel, 0, 0, -0.148),
    );
    // Return pipe on the left and a cable on the right
    this.body.add(
      part(new CylinderGeometry(0.009, 0.009, 0.2, 10), brass, -0.066, 0.022, 0.05, alongZ),
      part(new CylinderGeometry(0.012, 0.012, 0.02, 10), steel, -0.066, 0.022, -0.045, alongZ),
      part(new CylinderGeometry(0.007, 0.007, 0.22, 8), dark, 0.062, -0.03, 0.05, alongZ, 0, 0.05),
    );
    // Rear grip and front handle
    this.body.add(
      part(new BoxGeometry(0.03, 0.11, 0.042), wood, 0, -0.12, 0.15, 0.32),
      part(new BoxGeometry(0.034, 0.012, 0.05), steel, 0, -0.175, 0.17, 0.32),
      part(new BoxGeometry(0.02, 0.05, 0.03), steel, -0.03, -0.07, -0.02),
      part(new CylinderGeometry(0.014, 0.014, 0.075, 12), wood, -0.068, -0.084, -0.02, 0, 0, alongZ - 0.35),
    );
    // Load gauge, tilted to face the player
    const gauge = new Group();
    gauge.position.set(-0.012, 0.079, 0.13);
    gauge.rotation.x = -0.35;
    gauge.scale.setScalar(0.68);
    const dial = new Mesh(new CylinderGeometry(0.027, 0.027, 0.002, 24), new MeshBasicMaterial({ map: dialTexture() }));
    dial.rotation.x = alongZ;
    dial.rotation.y = alongZ;
    dial.position.z = 0.009;
    this.needle = new Mesh(new BoxGeometry(0.0022, 0.021, 0.001).translate(0, 0.008, 0), new MeshBasicMaterial({ color: 0x7c2418 }));
    this.needle.position.z = 0.012;
    gauge.add(part(new CylinderGeometry(0.032, 0.032, 0.016, 24), brass, 0, 0, 0, alongZ), dial, this.needle);
    this.body.add(gauge);

    // Core
    this.core = new Mesh(new SphereGeometry(0.021, 16, 12), new MeshBasicMaterial({ color: this.cold }));
    this.core.position.z = -0.152;
    this.glow = new Sprite(new SpriteMaterial({ map: glowTexture(), color: 0x7fd8bc, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
    this.glow.position.z = -0.17;
    this.body.add(this.core, this.glow);

    // Fingers: two flat links each, hinged on the front ring
    for (let i = 0; i < FINGERS; i++) {
      const mount = new Group();
      mount.rotation.z = (i / FINGERS) * Math.PI * 2 + Math.PI / 4;
      const hinge = new Group();
      hinge.position.set(0, 0.052, -0.15);
      hinge.add(
        part(new CylinderGeometry(0.008, 0.008, 0.032, 10), brass, 0, 0, 0, 0, 0, Math.PI / 2),
        part(new BoxGeometry(0.022, 0.007, 0.075), green, 0, 0.003, -0.037),
      );
      const tip = new Group();
      tip.position.z = -0.075;
      tip.add(
        part(new CylinderGeometry(0.006, 0.006, 0.027, 10), brass, 0, 0.003, 0, 0, 0, Math.PI / 2),
        part(new BoxGeometry(0.018, 0.005, 0.05), steel, 0, 0.001, -0.026),
        part(new BoxGeometry(0.02, 0.012, 0.008), dark, 0, -0.004, -0.05),
      );
      hinge.add(tip);
      hinge.userData.tip = tip;
      mount.add(hinge);
      this.body.add(mount);
      this.fingers.push(hinge);
    }

    this.arcPos = new Float32Array(FINGERS * 5 * 2 * 3);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.arcPos, 3));
    this.arcs = new LineSegments(g, new LineBasicMaterial({ color: 0x9be8d0, transparent: true, blending: AdditiveBlending, depthWrite: false }));
    this.arcs.frustumCulled = false;
    this.body.add(this.arcs);

    this.body.scale.setScalar(0.86);
    this.root.add(this.body);
    // Named parts move on their own, the rest becomes one mesh per material
    for (const [name, o] of Object.entries({ needle: this.needle, core: this.core, glow: this.glow, arcs: this.arcs })) o.name = name;
    for (const f of this.fingers) f.name = 'hinge', (f.userData.tip as Group).name = 'tip';
    mergeParts(this.root);
  }

  fire(): void {
    this.recoil = 1;
    this.power = 1.6;
  }

  update(dt: number, gun: GravityGun, player: Player, yaw: number, pitch: number): void {
    const held = gun.held;
    const wantOpen = held ? 1 : gun.candidateInRange ? 0.72 : gun.cooling ? 0.35 : 0;
    this.open = damp(this.open, wantOpen, 16, dt);
    this.power = damp(this.power, held ? 1 : gun.candidateInRange ? 0.35 : 0.06, 9, dt);
    this.recoil = damp(this.recoil, 0, 9, dt);

    const shake = held ? 0.012 : 0;
    this.fingers.forEach((f, i) => {
      const jitter = Math.sin(performance.now() * 0.031 + i * 1.9) * shake;
      f.rotation.x = -0.22 + this.open * 0.85 + jitter;
      (f.userData.tip as Group).rotation.x = -0.35 - this.open * 0.35 + jitter * 2;
    });

    const flicker = held ? 0.92 + Math.random() * 0.16 : 1;
    (this.core.material as MeshBasicMaterial).color.lerpColors(this.cold, this.hot, clamp(this.power * flicker, 0, 1));
    this.glow.material.opacity = clamp(this.power * 0.5 * flicker, 0, 0.8);
    this.glow.scale.setScalar(0.09 + this.power * 0.07 * flicker);
    this.updateArcs(!!held);

    const load = held ? held.prop.mass / 250 : 0;
    this.needle.rotation.z = damp(this.needle.rotation.z, 2.1 - load * 4.2 + (held ? Math.sin(performance.now() * 0.02) * 0.03 : 0), 10, dt);

    // Sway behind the view, bob with the stride, kick back when fired
    const rate = dt > 0 ? 1 / dt : 0;
    const dy = Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw)) * rate;
    const dp = (pitch - this.lastPitch) * rate;
    this.lastYaw = yaw;
    this.lastPitch = pitch;
    this.swayX = damp(this.swayX, clamp(dy * 0.006, -0.03, 0.03), 10, dt);
    this.swayY = damp(this.swayY, clamp(dp * 0.006, -0.025, 0.025), 10, dt);
    const speed = player.onGround ? Math.hypot(player.vel.x, player.vel.z) : 0;
    this.bobAmount = damp(this.bobAmount, Math.min(speed / 8, 1), 8, dt);
    this.bobPhase += dt * (4 + speed * 1.1);
    const kick = this.recoil * this.recoil;
    this.root.position.set(
      0.2 + this.swayX + Math.sin(this.bobPhase) * 0.009 * this.bobAmount,
      -0.17 - this.swayY - Math.abs(Math.cos(this.bobPhase)) * 0.01 * this.bobAmount - Math.sin(pitch) * 0.012,
      -0.66 + kick * 0.09,
    );
    this.root.rotation.set(0.06 + kick * 0.16 - this.swayY, 0.2 + this.swayX * 1.5, 0);
  }

  private updateArcs(on: boolean): void {
    this.arcs.visible = on;
    if (!on) return;
    const from = new Vector3();
    const p = new Vector3();
    const q = new Vector3();
    const to = new Vector3(0, 0, -0.29);
    let o = 0;
    this.body.updateMatrixWorld();
    for (const f of this.fingers) {
      from.set(0, 0, -0.05);
      this.body.worldToLocal((f.userData.tip as Group).localToWorld(from));
      p.copy(from);
      for (let s = 1; s <= 5; s++) {
        q.lerpVectors(from, to, s / 5);
        if (s < 5) q.x += (Math.random() - 0.5) * 0.02, q.y += (Math.random() - 0.5) * 0.02;
        this.arcPos.set([p.x, p.y, p.z, q.x, q.y, q.z], o);
        o += 6;
        p.copy(q);
      }
    }
    this.arcs.geometry.attributes.position.needsUpdate = true;
    (this.arcs.material as LineBasicMaterial).opacity = 0.25 + Math.random() * 0.35;
  }
}

function dialTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#cfc9ac';
  x.fillRect(0, 0, 128, 128);
  x.translate(64, 64);
  for (let i = 0; i <= 10; i++) {
    const a = -2.1 + (i / 10) * 4.2;
    x.save();
    x.rotate(a);
    x.fillStyle = i >= 8 ? '#7c2418' : '#2b2a22';
    x.fillRect(-2, -56, 4, i % 5 === 0 ? 18 : 10);
    x.restore();
  }
  x.fillStyle = '#2b2a22';
  x.font = '600 18px Arial';
  x.textAlign = 'center';
  x.fillText('kg', 0, 38);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,.4)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}
