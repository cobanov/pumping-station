import { describe, expect, it } from 'vitest';
import { AutoScale } from '../../src/render/autoScale';

/** Feeds a GPU whose frame time grows with the number of pixels, shown on a 60 Hz screen. */
function play(scale: AutoScale, seconds: number, fullMs: number, busyMs = 2): number[] {
  const seen: number[] = [];
  for (let t = 0; t < seconds * 1000; ) {
    const cost = Math.max(busyMs, 1 + fullMs * scale.scale ** 2);
    const ms = Math.ceil(cost / 16.67) * 16.67;
    scale.frame(ms, busyMs);
    seen.push(scale.scale);
    t += ms;
  }
  return seen;
}

describe('automatic resolution', () => {
  it('stays at full resolution when the GPU keeps up', () => {
    let changes = 0;
    const s = new AutoScale(() => changes++);
    play(s, 60, 9);
    expect(s.scale).toBe(1);
    expect(changes).toBe(0);
  });

  it('drops until 60 fps is reached, within a few seconds', () => {
    const s = new AutoScale(() => {});
    play(s, 8, 24);
    expect(1 + 24 * s.scale ** 2).toBeLessThan(16.7);
  });

  it('tries to go back up less and less often', () => {
    let changes = 0;
    const s = new AutoScale(() => changes++);
    play(s, 60, 24);
    const early = changes;
    play(s, 600, 24);
    expect(changes - early).toBeLessThan(18);
  });

  it('recovers after a slow spell', () => {
    const s = new AutoScale(() => {});
    play(s, 10, 30);
    expect(s.scale).toBeLessThan(1);
    play(s, 120, 8);
    expect(s.scale).toBe(1);
  });

  it('leaves the picture alone when the main thread is the slow part, and after single hitches', () => {
    const s = new AutoScale(() => {});
    play(s, 10, 5, 30);
    expect(s.scale).toBe(1);
    for (let i = 0; i < 600; i++) s.frame(i % 40 === 0 ? 90 : 16.7, 2);
    expect(s.scale).toBe(1);
  });

  it('goes back to full resolution when a battery saver caps the frame rate at 30', () => {
    const s = new AutoScale(() => {});
    let low = 0;
    for (let i = 0; i < 30 * 600; i++) {
      s.frame(33.3, 2);
      if (s.scale < 1) low++;
    }
    expect(s.scale).toBe(1);
    // It keeps checking, but the picture is only soft for a few seconds out of ten minutes
    expect(low / 30).toBeLessThan(45);
  });

  it('keeps the low resolution when it helps but does not reach 60', () => {
    const s = new AutoScale(() => {});
    play(s, 60, 80);
    expect(s.scale).toBe(0.55);
  });

  it('keeps a resolution picked by hand', () => {
    const s = new AutoScale(() => {});
    s.setFixed(0.75);
    play(s, 20, 60);
    expect(s.scale).toBe(0.75);
    s.setFixed(null);
    expect(s.scale).toBe(1);
  });
});
