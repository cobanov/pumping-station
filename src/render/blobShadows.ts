import {
  BackSide, HalfFloatType, LinearFilter, Matrix4, NodeMaterial, OrthographicCamera, RenderTarget, Vector3,
  type Object3D, type Scene, type WebGPURenderer,
} from 'three/webgpu';
import { dot, float, Fn, positionWorld, saturate, step, texture, uniform, vec2, vec4 } from 'three/tsl';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

/** Objects on this layer cast a projected shadow. */
const CASTER_LAYER = 1;
const SIZE = 1024;
const TAPS = 16;

/**
 * One soft shadow per dynamic prop, projected along a fixed direction.
 * It only darkens the baked world, and fades with the distance between the prop's underside and the surface.
 */
export class BlobShadows {
  readonly strength = uniform(0.72);
  readonly fade = uniform(2);
  readonly softness = uniform(0.12);
  private readonly target = new RenderTarget(SIZE, SIZE, {
    type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true,
  });
  private readonly camera: OrthographicCamera;
  private readonly matrix = uniform(new Matrix4());
  private readonly dir: N;
  private readonly caster = new NodeMaterial();
  private readonly span: number;

  /** @param radius Half-size of the covered square around `center`. */
  constructor(center: Vector3, radius: number, direction = new Vector3(0.28, -1, 0.5).normalize()) {
    this.span = radius * 2;
    this.camera = new OrthographicCamera(-radius, radius, radius, -radius, 0.1, 40);
    this.camera.position.copy(center).addScaledVector(direction, -20);
    this.camera.lookAt(center);
    this.camera.updateMatrixWorld();
    this.camera.layers.set(CASTER_LAYER);
    this.dir = uniform(direction);
    // Back faces are the undersides. Red is coverage, green is depth along the shadow direction.
    this.caster.side = BackSide;
    this.caster.fragmentNode = vec4(1, dot(positionWorld, this.dir), 0, 1);
  }

  addCaster(root: Object3D): void {
    root.traverse((o) => o.layers.enable(CASTER_LAYER));
  }

  render(renderer: WebGPURenderer, scene: Scene): void {
    this.matrix.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const { overrideMaterial, background, fog } = scene;
    const auto = renderer.autoClear;
    scene.overrideMaterial = this.caster;
    scene.background = scene.fog = null;
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(null);
    renderer.autoClear = auto;
    Object.assign(scene, { overrideMaterial, background, fog });
  }

  /** Light multiplier for a world surface. */
  factor(position: N, normal: N): N {
    return Fn(() => {
      const clip: N = this.matrix.mul(vec4(position, 1));
      const at = vec2(clip.x.mul(0.5).add(0.5), clip.y.mul(-0.5).add(0.5)).toVar();
      const depth = dot(position, this.dir).toVar();
      const radius = this.softness.div(this.span);
      const sum: N = float(0).toVar();
      for (let i = 0; i < TAPS; i++) {
        // Golden-angle spiral
        const r = Math.sqrt((i + 0.5) / TAPS);
        const a = i * 2.39996;
        const s: N = (texture(this.target.texture, at.add(vec2(Math.cos(a) * r, Math.sin(a) * r).mul(radius))) as N).level(0);
        const gap = depth.sub(s.g.div(s.r.max(0.001)));
        sum.addAssign(s.r.mul(step(-0.03, gap)).mul(saturate(gap.div(this.fade).oneMinus())));
      }
      const facing = saturate(dot(normal, this.dir).negate().mul(1.5));
      return sum.div(TAPS).mul(facing).mul(this.strength).oneMinus();
    })();
  }
}
