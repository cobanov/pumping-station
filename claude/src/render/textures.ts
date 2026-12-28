import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';
import type { BrushMaterial } from '../level/greybox';

export const ANISOTROPY = 16;

type Ctx = CanvasRenderingContext2D;

/** Small seeded generator, so textures are the same on every load. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paint(w: number, h: number, draw: (c: Ctx, w: number, h: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!, w, h);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = ANISOTROPY;
  return t;
}

function speckle(c: Ctx, w: number, h: number, seed: number, amount: number, size = 1): void {
  const r = rng(seed);
  const n = (w * h) / (size * size * 5);
  for (let i = 0; i < n; i++) {
    const v = r() > 0.5 ? 255 : 0;
    c.fillStyle = `rgba(${v},${v},${v},${r() * amount})`;
    c.fillRect(r() * w, r() * h, size + r() * size, size + r() * size);
  }
}

/** Soft stains that wrap around the texture edges. */
function blotches(c: Ctx, w: number, h: number, seed: number, color: string, count: number, radius: number): void {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = radius * (0.4 + r());
    for (const dx of [-w, 0, w]) {
      for (const dy of [-h, 0, h]) {
        const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, s);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.fillRect(x + dx - s, y + dy - s, s * 2, s * 2);
      }
    }
  }
}

const GRID: Record<BrushMaterial, { base: string; line: string; fine: string }> = {
  floor: { base: '#6d7168', line: 'rgba(28,32,28,.55)', fine: 'rgba(28,32,28,.16)' },
  wall: { base: '#8f9488', line: 'rgba(48,56,48,.5)', fine: 'rgba(48,56,48,.13)' },
  trim: { base: '#565c58', line: 'rgba(20,24,24,.55)', fine: 'rgba(20,24,24,.18)' },
  accent: { base: '#7d6a4c', line: 'rgba(40,28,12,.5)', fine: 'rgba(40,28,12,.16)' },
};

/** Meters covered by one greybox tile. */
export const GRID_TILE = 4;

/** 1 m lines and 0.25 m fine lines, so distances can be read while testing. */
export function gridTexture(kind: BrushMaterial): CanvasTexture {
  const g = GRID[kind];
  return paint(1024, 1024, (c, w) => {
    c.fillStyle = g.base;
    c.fillRect(0, 0, w, w);
    blotches(c, w, w, 7, 'rgba(20,26,18,.045)', 26, 260);
    speckle(c, w, w, 3, 0.06, 2);
    const m = w / GRID_TILE;
    for (let i = 0; i <= GRID_TILE * 4; i++) {
      const major = i % 4 === 0;
      const t = major ? 4 : 2;
      c.fillStyle = major ? g.line : g.fine;
      c.fillRect((i * m) / 4 - t / 2, 0, t, w);
      c.fillRect(0, (i * m) / 4 - t / 2, w, t);
    }
  });
}

export function crateTexture(boards: number, seed: number): CanvasTexture {
  return paint(256, 256, (c, w) => {
    const r = rng(seed);
    const bh = w / boards;
    for (let i = 0; i < boards; i++) {
      const v = 0.8 + r() * 0.3;
      c.fillStyle = `rgb(${168 * v},${136 * v},${94 * v})`;
      c.fillRect(0, i * bh, w, bh);
      for (let k = 0; k < 26; k++) {
        c.fillStyle = `rgba(40,24,8,${r() * 0.16})`;
        c.fillRect(r() * w * 0.6, i * bh + r() * bh, w * (0.2 + r() * 0.8), 1 + r());
      }
      c.fillStyle = 'rgba(16,10,4,.8)';
      c.fillRect(0, i * bh - 1.5, w, 3);
    }
    const f = 30;
    c.fillStyle = 'rgb(142,114,78)';
    c.fillRect(0, 0, w, f);
    c.fillRect(0, w - f, w, f);
    c.fillRect(0, 0, f, w);
    c.fillRect(w - f, 0, f, w);
    c.strokeStyle = 'rgba(18,10,4,.75)';
    c.lineWidth = 3;
    c.strokeRect(1.5, 1.5, w - 3, w - 3);
    c.strokeRect(f, f, w - 2 * f, w - 2 * f);
    c.fillStyle = 'rgba(28,26,24,.9)';
    for (const x of [15, w - 15]) {
      for (const y of [15, w / 2, w - 15]) {
        c.beginPath();
        c.arc(x, y, 3.2, 0, 7);
        c.fill();
      }
    }
    blotches(c, w, w, seed + 1, 'rgba(20,16,8,.3)', 7, 70);
    speckle(c, w, w, seed + 2, 0.09);
  });
}

export function woodTexture(seed: number): CanvasTexture {
  return paint(256, 128, (c, w, h) => {
    const r = rng(seed);
    c.fillStyle = 'rgb(156,128,90)';
    c.fillRect(0, 0, w, h);
    for (let k = 0; k < 110; k++) {
      c.fillStyle = `rgba(${r() > 0.7 ? '190,160,110' : '44,28,10'},${r() * 0.2})`;
      c.fillRect(0, r() * h, w, 1 + r() * 1.5);
    }
    blotches(c, w, h, seed, 'rgba(20,16,8,.3)', 5, 50);
    speckle(c, w, h, seed, 0.07);
  });
}

/** Painted metal with rust and drips. */
export function paintedMetal(color: string, seed: number, rust = 0.5): CanvasTexture {
  return paint(256, 256, (c, w) => {
    const r = rng(seed);
    c.fillStyle = color;
    c.fillRect(0, 0, w, w);
    blotches(c, w, w, seed, `rgba(84,46,20,${rust * 0.75})`, 16, 34);
    for (let i = 0; i < 34 * rust; i++) {
      const x = r() * w;
      const y = r() * w * 0.7;
      const len = 20 + r() * 80;
      const g = c.createLinearGradient(0, y, 0, y + len);
      g.addColorStop(0, 'rgba(70,38,16,.5)');
      g.addColorStop(1, 'rgba(70,38,16,0)');
      c.fillStyle = g;
      c.fillRect(x, y, 1 + r() * 3, len);
    }
    speckle(c, w, w, seed + 1, 0.1);
  });
}

export function concreteTexture(seed: number): CanvasTexture {
  return paint(256, 256, (c, w) => {
    c.fillStyle = '#8b8c84';
    c.fillRect(0, 0, w, w);
    blotches(c, w, w, seed, 'rgba(40,44,36,.25)', 12, 60);
    speckle(c, w, w, seed + 1, 0.16, 1.5);
  });
}

export function targetTexture(): CanvasTexture {
  return paint(512, 512, (c, w) => {
    c.fillStyle = '#8c8674';
    c.fillRect(0, 0, w, w);
    ['#5c3027', '#a8a18c', '#5c3027', '#a8a18c', '#5c3027'].forEach((col, i) => {
      c.fillStyle = col;
      c.beginPath();
      c.arc(w / 2, w / 2, w * (0.46 - i * 0.09), 0, 7);
      c.fill();
    });
    blotches(c, w, w, 5, 'rgba(24,20,12,.35)', 14, 90);
    speckle(c, w, w, 6, 0.1, 2);
  });
}

/** White text on transparent, four times as wide as tall. */
export function labelTexture(text: string): CanvasTexture {
  return paint(256, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.font = '600 44px "Helvetica Neue", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(226,226,208,.85)';
    c.fillText(text, w / 2, h / 2 + 2, w - 8);
  });
}
