import {
  Color, DirectionalLight, Fog, Group, HemisphereLight, NoToneMapping, PCFShadowMap, PerspectiveCamera, RenderPipeline, RenderTarget, Scene,
  SRGBColorSpace, UnsignedByteType, WebGPURenderer,
} from 'three/webgpu';
import { texture } from 'three/tsl';
import { AutoScale } from './autoScale';

/** Vertical field of view. Equals 90 degrees across at 16:9. */
export const WORLD_FOV = 58.7;
const GUN_FOV = 46;
const SKY = 0xa9b0a8;

/**
 * Up to three passes: the 1/16 scale skybox, the world, then the gun with its own field of view and a fresh depth buffer.
 * They share one MSAA target, which goes to the canvas once. Rendering each pass to the canvas would resolve and convert
 * the whole screen every time. Nothing here is brighter than white, so 8 bits with sRGB encoding are enough.
 */
export class View {
  readonly renderer: WebGPURenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(WORLD_FOV, 1, 0.05, 400);
  /** Drawn first, behind everything. Moves the given camera to match the eye. */
  backdrop: { scene: Scene; camera: PerspectiveCamera; follow(eye: PerspectiveCamera): void } | null = null;
  readonly gunScene = new Scene();
  /** Follows the eye, so the gun is lit in world space. */
  readonly gunMount = new Group();
  readonly gunCamera = new PerspectiveCamera(GUN_FOV, 1, 0.01, 10);
  /** Lowers the internal resolution when the GPU cannot keep up. */
  readonly autoScale = new AutoScale(() => this.resize());
  private readonly frame = new RenderTarget(1, 1, { samples: 4, type: UnsignedByteType, colorSpace: SRGBColorSpace, resolveDepthBuffer: false });
  private readonly output: RenderPipeline;

  constructor(canvas: HTMLCanvasElement, forceWebGL: boolean, studioLights: boolean) {
    this.renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NoToneMapping;
    this.output = new RenderPipeline(this.renderer, texture(this.frame.texture));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.gunScene.add(this.gunMount);
    addEventListener('resize', () => this.resize());
    if (studioLights) this.addStudioLights();
  }

  /** Plain realtime lights for the greybox room. Baked rooms bring their own. */
  private addStudioLights(): void {
    this.scene.background = new Color(SKY);
    this.scene.fog = new Fog(SKY, 18, 95);
    this.scene.add(new HemisphereLight(0xc3cdca, 0x6a6a5c, 2.9));
    const sun = new DirectionalLight(0xe9dfc4, 2.3);
    sun.position.set(-14, 22, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 5;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 17, bottom: -17, near: 1, far: 60 });
    this.scene.add(sun);

    this.gunScene.add(new HemisphereLight(0xc3cdca, 0x6a6a5c, 2.8));
    const key = new DirectionalLight(0xe9dfc4, 2.3);
    key.position.set(-1.5, 3, 1.2);
    this.gunMount.add(key, key.target);
  }

  async init(): Promise<void> {
    await this.renderer.init();
    this.resize();
  }

  get backend(): string {
    return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  }

  private resize(): void {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.setSize(innerWidth, innerHeight);
    const { width, height } = this.renderer.domElement;
    this.frame.setSize(Math.max(1, Math.round(width * this.autoScale.scale)), Math.max(1, Math.round(height * this.autoScale.scale)));
    for (const c of [this.camera, this.gunCamera]) {
      c.aspect = innerWidth / innerHeight;
      c.updateProjectionMatrix();
    }
  }

  render(): void {
    const r = this.renderer;
    this.gunCamera.position.copy(this.camera.position);
    this.gunCamera.quaternion.copy(this.camera.quaternion);
    this.gunMount.position.copy(this.camera.position);
    this.gunMount.quaternion.copy(this.camera.quaternion);
    r.setRenderTarget(this.frame);
    // Only the last pass needs its samples averaged. The WebGPU backend caches this switch, so it cannot change per pass there
    this.frame.resolveColorBuffer = this.backend === 'WebGPU';
    if (this.backdrop) {
      this.backdrop.follow(this.camera);
      r.render(this.backdrop.scene, this.backdrop.camera);
      r.autoClearColor = false;
    }
    // Every pass starts with fresh depth. Clearing it as part of the pass costs nothing, unlike clearDepth()
    r.render(this.scene, this.camera);
    r.autoClearColor = false;
    this.frame.resolveColorBuffer = true;
    r.render(this.gunScene, this.gunCamera);
    r.autoClearColor = true;
    r.setRenderTarget(null);
    this.output.render();
  }
}
