/** Internal resolution steps, as a share of the full width and height. */
const STEPS = [1, 0.87, 0.75, 0.65, 0.55];
/** Slower than this for a whole window counts as struggling (60 Hz is 16.7 ms). */
const SLOW_MS = 18.5;
const FAST_MS = 17.2;
const WINDOW = 45;
/** Longer gaps are loading, a hidden tab or a breakpoint, not the GPU. */
const IGNORE_MS = 120;
/** The lowest step has 30% of the pixels, so a GPU at its limit gets at least this much faster. */
const WORTH_IT = 0.85;
/** Seconds before looking again after the frame rate turned out to be capped. */
const CAPPED_WAIT = 120;

/**
 * Drops the internal resolution when frames take too long, and carefully tries to raise it again.
 * Each failed attempt doubles the wait before the next one, so the picture does not keep switching.
 * When even the lowest step does not help, something else sets the pace (a 30 fps battery saver, a slow display),
 * and it goes back to full resolution.
 */
export class AutoScale {
  /** A share picked by the player, or null to adapt. */
  private fixed: number | null = null;
  private step = 0;
  private readonly times: number[] = [];
  private calm = 0;
  private wait = 8;
  private raised = false;
  /** Frame time when the current descent began. */
  private before = 0;
  private hold = 0;

  constructor(private readonly onChange: () => void) {}

  get scale(): number {
    return this.fixed ?? STEPS[this.step];
  }

  setFixed(share: number | null): void {
    if (share === this.fixed) return;
    this.fixed = share;
    this.times.length = 0;
    this.onChange();
  }

  /** @param ms Time since the previous frame. @param busyMs Main thread time, because fewer pixels do not help a slow CPU. */
  frame(ms: number, busyMs: number): void {
    if (this.fixed !== null || ms > IGNORE_MS) return;
    this.times.push(ms);
    if (this.times.length < WINDOW) return;
    const sorted = this.times.sort((a, b) => a - b);
    // The median ignores single hitches
    const typical = sorted[WINDOW >> 1];
    const seconds = sorted.reduce((a, b) => a + b, 0) / 1000;
    this.times.length = 0;
    this.hold = Math.max(0, this.hold - seconds);

    if (typical > SLOW_MS && busyMs < typical * 0.7) {
      this.calm = 0;
      if (this.hold > 0) return;
      if (this.raised) this.wait = Math.min(240, this.wait * 2);
      this.raised = false;
      if (this.step === 0) this.before = typical;
      if (this.step < STEPS.length - 1) return this.go(this.step + 1);
      if (typical > this.before * WORTH_IT) {
        this.hold = CAPPED_WAIT;
        this.go(0);
      }
    } else if (typical < FAST_MS && this.step > 0) {
      this.calm += seconds;
      if (this.calm < this.wait) return;
      this.calm = 0;
      this.raised = true;
      this.go(this.step - 1);
    } else {
      this.calm += seconds;
      // Held for a while after going up: that attempt worked
      if (this.calm > 5) this.raised = false;
    }
  }

  private go(step: number): void {
    this.step = step;
    this.onChange();
  }
}
