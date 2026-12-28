import { expect, test } from '@playwright/test';
import { Driver } from './driver';

/** Milestone 5: loading, settings, internal resolution and draw calls. */

test('the start button waits for the level and shows the progress', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/baked/station.bin', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/');
  const start = page.locator('#start');
  await expect(start).toHaveText(/^Loading \d+%$/, { timeout: 20_000 });
  await expect(start).toBeDisabled();
  await page.screenshot({ path: 'shots/m5-01-loading.png' });
  release();
  await expect(start).toHaveText('Click to play', { timeout: 30_000 });
  await expect(start).toBeEnabled();
  // The first hint belongs to the game, not behind the menu
  await expect(page.locator('#hint')).toBeHidden();
  await page.screenshot({ path: 'shots/m5-02-menu.png' });
});

test('mouse speed turns the view faster', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station');
  const swipe = async (speed: string) => {
    await page.locator('#set-sensitivity').evaluate((e: HTMLInputElement, v) => {
      e.value = v;
      e.dispatchEvent(new Event('input'));
    }, speed);
    await page.mouse.move(300, 300);
    const before = await d.eval<number>('return input.yaw');
    await page.mouse.move(700, 300, { steps: 10 });
    return ((before - (await d.eval<number>('return input.yaw'))) * 180) / Math.PI;
  };
  const one = await swipe('1');
  expect(one).toBeGreaterThan(45);
  expect(await swipe('3')).toBeCloseTo(one * 3, 0);
  expect(await swipe('10')).toBeCloseTo(one * 10, 0);
});

test('settings survive a reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#start')).toBeEnabled({ timeout: 30_000 });
  await page.locator('#set-sensitivity').fill('1.6');
  await page.locator('#set-volume').fill('35');
  await page.locator('#set-resolution').selectOption('0.75');
  await page.locator('#set-raw').selectOption('on');
  await expect(page.locator('#out-sensitivity')).toHaveText('1.60');
  await page.reload();
  await expect(page.locator('#start')).toBeEnabled({ timeout: 30_000 });
  await expect(page.locator('#out-sensitivity')).toHaveText('1.60');
  await expect(page.locator('#out-volume')).toHaveText('35%');
  await expect(page.locator('#set-resolution')).toHaveValue('0.75');
  await expect(page.locator('#set-raw')).toHaveValue('on');
});

for (const backend of ['', '&webgl']) {
  test(`every resolution draws the whole picture${backend ? ' on WebGL2' : ''}`, async ({ page }) => {
    const d = new Driver(page);
    await d.open(`&room=station&checkpoint=5${backend}`);
    await d.at(41, 0, 1.4, 1.2, 0);
    for (const share of [1, 0.75, 0.5]) {
      await d.eval(`view.autoScale.setFixed(${share})`);
      await d.ticks(10);
      const [target, canvas] = await d.eval<[number, number]>('return [view.frame.width, view.renderer.domElement.width]');
      expect(target).toBe(Math.round(canvas * share));
      await d.shot(`m5-scale-${share * 100}${backend ? '-gl' : ''}`);
    }
    d.noErrors();
  });
}

test('the frame stays cheap in draw calls', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station&checkpoint=5');
  await d.at(41, 0, 1.4, 1.2, 0);
  await d.ticks(10);
  const draws = await d.eval<number>(`const { info } = view.renderer; info.autoReset = false; const a = info.render.drawCalls; view.render(); return info.render.drawCalls - a;`);
  expect(draws).toBeGreaterThan(20);
  expect(draws).toBeLessThan(200);
  d.noErrors();
});

test('after the ending the menu offers a new run', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station&checkpoint=5');
  await d.eval(`const { min, max } = sim.level.data.exit; sim.player.teleport({ x: (min[0] + max[0]) / 2, y: Math.max(0, min[1]), z: (min[2] + max[2]) / 2 }, 0);`);
  await d.page.waitForFunction('window.__game.sim.level.won');
  await d.ticks(10);
  await expect(page.locator('#story')).toContainText('You made it out in');
  // Automated play has no pointer lock to lose, so show the menu the way losing it does
  await page.evaluate(() => {
    Object.defineProperty((window as unknown as { __game: { input: object } }).__game.input, 'active', { get: () => false, configurable: true });
    document.dispatchEvent(new Event('pointerlockchange'));
  });
  await expect(page.locator('#start')).toBeHidden();
  await expect(page.locator('#again')).toBeVisible();
  await page.screenshot({ path: 'shots/m5-03-finished.png' });
  d.noErrors();
});
