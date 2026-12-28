import { expect, test } from '@playwright/test';
import { Driver } from './driver';

const KEYS = { lightmap: ['1'], flat: ['2'], basis0: ['3'], probes: ['4'], cubemaps: ['5'] };

for (const backend of ['webgpu', 'webgl']) {
  const query = `&room=lighting${backend === 'webgl' ? '&webgl' : ''}`;

  test(`lit room views on ${backend}`, async ({ page }) => {
    const d = new Driver(page);
    await d.open(query);
    await d.at(1.2, 0.05, 1.4);
    await d.aim(8.2, 1.1, 5.6);
    await d.ticks(40);
    await d.shot(`m2-${backend}-normal`);
    for (const [name, keys] of Object.entries(KEYS)) {
      for (const k of keys) await page.keyboard.press(k);
      await d.ticks(12);
      await d.shot(`m2-${backend}-${name}`);
      // Basis view steps through three layers before switching off
      for (const k of keys) for (let i = 0; i < (k === '3' ? 3 : 1); i++) await page.keyboard.press(k);
    }
    d.noErrors();
  });
}

test('other corners of the lit room', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=lighting');
  const views: [string, number[], number[]][] = [
    ['long', [8.4, 0.05, 2.0], [1.5, 1.0, 4.6]],
    ['windows', [4.5, 0.05, 5.4], [4.5, 1.4, 0]],
    ['doorway', [3.2, 0.05, 3.2], [9.5, 1.0, 3.0]],
    ['wall', [2.4, 0.05, 5.0], [0, 1.7, 5.4]],
  ];
  for (const [name, at, to] of views) {
    await d.at(at[0], at[1], at[2]);
    await d.aim(to[0], to[1], to[2]);
    await d.ticks(40);
    await d.shot(`m2-${name}`);
  }
  expect(await d.eval<number>('return sim.physics.props.length')).toBeGreaterThan(5);
  d.noErrors();
});

test('props cast one soft shadow that fades with height', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=lighting');
  await d.eval(`let i = 0; for (const p of physics.props) if (['crate_small', 'crate_large'].includes(p.type.id)) { p.body.setTranslation({ x: 3.4 + i++ * 1.3, y: 0.7, z: 4.6 }, true); }`);
  await d.at(4.6, 0.05, 6.1);
  await d.aim(4.6, 0.2, 3.6);
  await d.ticks(90);
  await d.shot('m2-shadow-rest');
  // Hold the props still at rising heights
  await d.eval(`let i = 0; for (const p of physics.props.slice(0, 4)) { p.body.setBodyType(2, true); p.body.setTranslation({ x: 3.2 + i * 1.0, y: 0.45 + i * 0.4, z: 3.9 }, true); i++; }`);
  await d.ticks(30);
  await d.shot('m2-shadow-heights');
  d.noErrors();
});

test('close-up of the brick with normal maps on, off and lightmap only', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=lighting');
  await d.at(1.0, 0.05, 4.1);
  await d.aim(0, 1.9, 5.3);
  await d.ticks(40);
  await d.shot('m2-close-normal');
  await page.keyboard.press('2');
  await d.ticks(10);
  await d.shot('m2-close-flat');
  await page.keyboard.press('2');
  await page.keyboard.press('1');
  await d.ticks(10);
  await d.shot('m2-close-lightmap');
  d.noErrors();
});

test('menu links to both rooms', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#menu a')).toHaveCount(2);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'shots/m2-menu.png' });
});
