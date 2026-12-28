import { expect, test } from '@playwright/test';
import { rnmWeights, type Vec3 } from '../../src/shared/rnm';
import { Driver } from './driver';

const LAB = '/tests/play/shaderLab.ts';
const close = (got: number[], want: number[], eps: number) =>
  got.forEach((g, i) => expect(Math.abs(g - want[i]), `${got} vs ${want}`).toBeLessThan(eps));

for (const webgl of [false, true]) {
  test.describe(webgl ? 'webgl' : 'webgpu', () => {
    test('a flat normal returns the average of L0, L1 and L2', async ({ page }) => {
      await page.goto('/?test&room=greybox');
      const l: [Vec3, Vec3, Vec3] = [[0.9, 0.1, 0.4], [0.2, 0.7, 1.3], [0.4, 0.1, 0.4]];
      const got = await page.evaluate(async ([lab, gl, l]) => (await import(lab as string)).rnm(gl, [0, 0, 1], l), [LAB, webgl, l] as const);
      close(got, [0.5, 0.3, 0.7], 1e-4);
    });

    test('the world material weights the layers like the baker does', async ({ page }) => {
      await page.goto('/?test&room=greybox');
      for (const n of [[0, 0, 1], [0.6, 0, 0.8], [0, -0.6, 0.8]] as Vec3[]) {
        const got: number[][] = await page.evaluate(async ([lab, gl, n]) => (await import(lab as string)).world(gl, n), [LAB, webgl, n] as const);
        expect(got).toHaveLength(6);
        for (const px of got) close(px, rnmWeights(n), 0.02);
      }
    });

    test('cubemaps point the right way', async ({ page }) => {
      const d = new Driver(page);
      await d.open(`&room=lighting${webgl ? '&webgl' : ''}`);
      const got: { right: number; mirrored: number }[] = await page.evaluate(
        async (lab) => (await import(lab)).cubemaps((window as any).__game), LAB,
      );
      console.log(webgl ? 'webgl' : 'webgpu', JSON.stringify(got));
      for (const g of got) {
        expect(g.right).toBeLessThan(0.03);
        expect(g.mirrored).toBeGreaterThan(g.right * 3);
      }
      d.noErrors();
    });

    test('a prop darkens smoothly when it goes into shade', async ({ page }) => {
      const d = new Driver(page);
      await d.open(`&room=lighting${webgl ? '&webgl' : ''}`);
      const level = `const l = stage.lightOf(0); return l.cube.reduce((s, c) => s + c.x + c.y + c.z, 0)`;
      const put = (x: number, z: number) => d.eval(`const p = physics.props[0]; p.body.setTranslation({ x: ${x}, y: 0.5, z: ${z} }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);`);
      await put(4.5, 1.6);
      await d.ticks(120);
      const bright = await d.eval<number>(level);
      await put(10.8, 3);
      await d.ticks(4);
      const soon = await d.eval<number>(level);
      await d.ticks(120);
      const dark = await d.eval<number>(level);
      expect(dark).toBeLessThan(bright * 0.4);
      expect(soon).toBeGreaterThan(dark * 1.2);
      expect(soon).toBeLessThan(bright);
    });
  });
}
