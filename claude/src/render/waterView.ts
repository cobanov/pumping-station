import { DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, PlaneGeometry, RGBAFormat, RepeatWrapping, type CubeTexture } from 'three/webgpu';
import { cameraPosition, cubeTexture, dot, mix, normalize, positionWorld, reflect, saturate, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Box } from '../shared/level';
import { byte, fbm } from '../shared/noise';
import { ambientCube } from './propMaterial';
import type { PropLight } from './propLight';
import { ANISOTROPY } from './textures';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

/** Tileable ripples as a normal map. */
function rippleTexture(): DataTexture {
  const S = 256;
  const height = (x: number, y: number) => fbm((((x % S) + S) % S) / S, (((y % S) + S) % S) / S, 7, 4, 91);
  const px = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (height(x + 1, y) - height(x - 1, y)) * 9;
    const dy = (height(x, y + 1) - height(x, y - 1)) * 9;
    const l = Math.hypot(dx, dy, 1);
    px.set([byte(0.5 - dx / l / 2), byte(0.5 - dy / l / 2), byte(0.5 + 0.5 / l), 255], (y * S + x) * 4);
  }
  const t = new DataTexture(px, S, S, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = ANISOTROPY;
  t.needsUpdate = true;
  return t;
}

let ripples: DataTexture | null = null;

/** Murky water: two scrolling ripple layers, a cubemap reflection by viewing angle, and lit green-brown body color. */
export class WaterView {
  readonly mesh: Mesh;
  private readonly time = uniform(0);

  constructor(volume: Box, cube: CubeTexture, private readonly light: PropLight) {
    ripples ??= rippleTexture();
    const g = new PlaneGeometry(volume.max[0] - volume.min[0], volume.max[2] - volume.min[2]);
    g.rotateX(-Math.PI / 2);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    const p: N = positionWorld.xz;
    const ripple = (scale: number, x: number, y: number): N =>
      (texture(ripples!, p.mul(scale).add(vec2(x, y).mul(this.time))) as N).xyz.mul(2).sub(1);
    const a = ripple(0.21, 0.013, 0.008);
    const b = ripple(0.43, -0.011, 0.017);
    const n: N = normalize(vec3(a.x.add(b.x), 2.6, a.y.add(b.y))).toVar();
    const v: N = normalize(cameraPosition.sub(positionWorld)).toVar();
    const facing = saturate(dot(n, v).abs()).toVar();
    const fresnel = facing.oneMinus().pow(4).mul(0.85).add(0.07).toVar();
    const up = ambientCube(vec3(0, 1, 0));
    const body = vec3(0.055, 0.072, 0.042).mul(up);
    const env = (cubeTexture(cube, reflect(v.negate(), n)) as N).level(1).rgb;
    m.colorNode = vec4(mix(body, env, fresnel), mix(0.55, 0.95, fresnel));
    this.mesh = new Mesh(g, m);
    this.mesh.position.set((volume.min[0] + volume.max[0]) / 2, volume.max[1], (volume.min[2] + volume.max[2]) / 2);
    this.mesh.userData.light = light;
    this.mesh.renderOrder = 3;
  }

  update(dt: number): void {
    this.time.value += dt;
    this.light.update(this.mesh.position, dt);
  }
}
