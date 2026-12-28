import type { SimInput } from './sim/sim';

/** Radians per mouse count. */
const SENSITIVITY = 0.0022;
const MAX_PITCH = (89 * Math.PI) / 180;

/** Keyboard and mouse. Presses are latched until a tick reads them, so none are lost between ticks. */
export class Input {
  yaw = 0;
  pitch = 0;
  sensitivity = 1;
  /** Skip the system's pointer acceleration. Precise on a gaming mouse, but far too slow on trackpads and low DPI mice. */
  raw = false;
  private readonly keys = new Set<string>();
  private buttons = 0;
  private primary = false;
  private secondary = false;
  private readonly onKey = new Map<string, () => void>();

  /** @param freeMouse Accept mouse input without pointer lock. Used by automated play. */
  constructor(private readonly canvas: HTMLElement, private readonly freeMouse: boolean, onLockChange: () => void) {
    addEventListener('keydown', (e) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
      if (typing) return;
      if (!e.repeat) this.onKey.get(e.code)?.();
      if (!this.active) return;
      this.keys.add(e.code);
      if (['Space', 'Tab', 'ControlLeft', 'KeyS', 'KeyD'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
    addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.active) {
        this.lock();
        return;
      }
      this.buttons = e.buttons;
      if (e.button === 0) this.primary = true;
      if (e.button === 2) this.secondary = true;
    });
    addEventListener('mouseup', (e) => (this.buttons = e.buttons));
    addEventListener('mousemove', (e) => {
      if (!this.active) return;
      this.yaw -= e.movementX * SENSITIVITY * this.sensitivity;
      this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch - e.movementY * SENSITIVITY * this.sensitivity));
    });
    document.addEventListener('pointerlockchange', () => {
      this.clear();
      onLockChange();
    });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  get active(): boolean {
    return this.freeMouse || this.locked;
  }

  bind(code: string, fn: () => void): void {
    this.onKey.set(code, fn);
  }

  async lock(): Promise<void> {
    try {
      await this.canvas.requestPointerLock({ unadjustedMovement: this.raw });
    } catch (e) {
      if ((e as DOMException).name === 'NotSupportedError') await Promise.resolve(this.canvas.requestPointerLock()).catch(() => {});
    }
  }

  private clear(): void {
    this.keys.clear();
    this.buttons = 0;
    this.primary = this.secondary = false;
  }

  /** Input for one tick. Clears the latched presses. */
  sample(): SimInput {
    const k = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    const axis = (plus: boolean, minus: boolean) => Number(plus) - Number(minus);
    const out: SimInput = {
      forward: axis(k('KeyW', 'ArrowUp'), k('KeyS', 'ArrowDown')),
      right: axis(k('KeyD', 'ArrowRight'), k('KeyA', 'ArrowLeft')),
      jump: k('Space'),
      sprint: k('ShiftLeft', 'ShiftRight'),
      crouch: k('ControlLeft', 'KeyC'),
      primaryPressed: this.primary,
      secondaryPressed: this.secondary,
      secondaryDown: (this.buttons & 2) !== 0 || this.secondary,
    };
    this.primary = this.secondary = false;
    return out;
  }
}
