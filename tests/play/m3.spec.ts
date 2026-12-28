import { expect, test } from '@playwright/test';
import { Driver } from './driver';

type View = [string, number[], number[]];
const YARD: View[] = [
  ['front', [9.6, 0.05, -5.8], [6.4, 1.6, 4]],
  ['canal', [5.2, 0.05, 1.6], [9.5, 2.6, -20]],
  ['shed', [6.2, 0.05, -3.2], [0.6, 1.0, 0.8]],
  ['dock', [9.4, 0.05, -4.6], [15.2, 1.1, 0.8]],
  ['ground', [6.4, 0.05, -7.0], [3.2, 0, -3.8]],
];
const ROOM: View[] = [
  ['room', [1.2, 0.05, 1.4], [8.2, 1.1, 5.6]],
  ['room-windows', [4.5, 0.05, 4.6], [4.6, 1.8, 0]],
];

async function tour(d: Driver, views: View[], tag: string): Promise<void> {
  for (const [name, at, to] of views) {
    await d.at(at[0], at[1], at[2]);
    await d.aim(to[0], to[1], to[2]);
    await d.ticks(30);
    await d.shot(`m3-${tag}${name}`);
  }
  d.noErrors();
}

test('canal yard', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=yard');
  await tour(d, YARD, '');
  await page.keyboard.press('1');
  await d.at(9.6, 0.05, -5.8);
  await d.aim(6.4, 1.6, 4);
  await d.ticks(20);
  await d.shot('m3-lightmap');
});

test('canal yard on webgl', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=yard&webgl');
  await tour(d, YARD.slice(0, 2), 'webgl-');
});

test('indoor room with converted textures', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=lighting');
  await tour(d, ROOM, '');
});

test('player stays on the quay', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=yard');
  await d.at(8, 0.05, -6);
  await d.eval('input.yaw = 0; input.pitch = 0');
  await d.hold('w', 90);
  const z = await d.eval<number>('return player.eye().z');
  expect(z).toBeGreaterThan(-8);
  expect(z).toBeLessThan(-7);
});

for (const webgl of ['', '&webgl']) {
  test(`the 1/16 skybox lines up with the world${webgl ? ' on webgl' : ''}`, async ({ page }) => {
    const d = new Driver(page);
    await d.open(`&room=yard${webgl}`);
    await d.at(3, 0.05, -5);
    await d.aim(14, 3, -40);
    await d.ticks(10);
    // A far point must land on the same pixel through either camera
    const [a, b] = await d.eval<number[][]>(`const V = view.camera.position.constructor; view.camera.updateMatrixWorld(); view.backdrop.camera.updateMatrixWorld();
      const p = new V(30, 10, -46); const q = p.clone().multiplyScalar(1 / 16);
      return [p.project(view.camera).toArray(), q.project(view.backdrop.camera).toArray()];`);
    expect(a[0]).toBeCloseTo(b[0], 4);
    expect(a[1]).toBeCloseTo(b[1], 4);
    d.noErrors();
  });
}
