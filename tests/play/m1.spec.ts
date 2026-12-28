import { expect, test } from '@playwright/test';
import { Driver } from './driver';

const SHAPE = 'const f = (v) => [v.x, v.y, v.z].map((n) => +n.toFixed(3));';

test('menu, pointer lock and mouse look', async ({ page }) => {
  await page.goto('/?room=greybox');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'shots/01-menu.png' });
  await page.getByRole('button', { name: 'Click to play' }).click();
  await page.waitForFunction(() => document.pointerLockElement !== null);
  await expect(page.locator('#menu')).toBeHidden();
  await page.keyboard.press('KeyP');
  await expect(page.locator('.lil-gui.lil-root')).toBeVisible();
  await page.screenshot({ path: 'shots/02-panel.png' });
});

test('mouse moves the view, keys move the player', async ({ page }) => {
  const d = new Driver(page);
  await d.open();
  const yaw = await d.eval<number>('return input.yaw');
  await page.mouse.move(740, 330, { steps: 4 });
  expect(await d.eval<number>('return input.yaw')).toBeCloseTo(yaw - 100 * 0.00115, 3);
  expect(await d.eval<number>('return input.pitch')).toBeCloseTo(30 * 0.00115, 3);
  await d.eval(`input.yaw = ${-Math.PI / 2}`);
  const x = await d.eval<number>('return player.pos.x');
  await d.hold('KeyW', 40);
  expect(await d.eval<number>('return player.pos.x')).toBeGreaterThan(x + 2);
  d.noErrors();
});

test('grab, carry, drop, launch', async ({ page }) => {
  const d = new Driver(page);
  await d.open();
  await d.at(-9, 0.01, 4.6, Math.PI);
  await d.aimProp('smallCrate');
  await d.ticks(20);
  await d.shot('10-target-in-range');
  await d.click('right');
  expect(await d.held()).toBe('smallCrate');
  await d.eval(`input.yaw = ${-Math.PI / 2}; input.pitch = 0;`);
  await d.ticks(30);
  await d.shot('11-holding');
  await d.hold('KeyW', 30);
  await d.click('right');
  expect(await d.held()).toBeNull();
  await d.ticks(40);
  await d.aimProp('smallCrate');
  await d.ticks(2);
  await d.click('right');
  await d.eval(`input.yaw = ${-Math.PI / 2}; input.pitch = 0.12;`);
  await d.ticks(20);
  // Sampled every frame, because a slow screenshot would let the crate land before its speed is read
  await d.eval(`const b = physics.props.find((p) => p.type.id === 'smallCrate').body; window.__peak = 0;
    const watch = () => { const v = b.linvel(); window.__peak = Math.max(window.__peak, Math.hypot(v.x, v.y, v.z)); requestAnimationFrame(watch); }; watch();`);
  await page.mouse.down({ button: 'left' });
  await d.ticks(3);
  await d.shot('12-launch');
  await page.mouse.up({ button: 'left' });
  const speed = await d.eval<number>('return window.__peak');
  expect(speed).toBeGreaterThan(30);
  await d.ticks(90);
  await d.shot('13-after-launch');
  d.noErrors();
});

test('pull a crate from across the room until it is caught', async ({ page }) => {
  const d = new Driver(page);
  await d.open();
  await d.at(-3, 0.01, 4.4, -Math.PI / 2);
  await d.aimProp('smallCrate', 3);
  await page.mouse.down({ button: 'right' });
  await d.ticks(10);
  expect(await d.held()).toBeNull();
  await d.shot('20-pulling');
  for (let i = 0; i < 60 && !(await d.held()); i++) await d.aimProp('smallCrate', 3);
  expect(await d.held()).toBe('smallCrate');
  await page.mouse.up({ button: 'right' });
  await d.ticks(20);
  await d.shot('21-caught');
  d.noErrors();
});

test('punt a drum', async ({ page }) => {
  const d = new Driver(page);
  await d.open();
  await d.at(-12.5, 0.01, -1.8);
  await d.aimProp('barrel', 2);
  await d.click('left');
  await d.ticks(8);
  await d.shot('30-punt');
  const v = await d.eval<number>(`return Math.max(...physics.props.map((p) => p.body.linvel().x))`);
  expect(v).toBeGreaterThan(12);
  d.noErrors();
});

test('carry a crate through the doorway', async ({ page }) => {
  const d = new Driver(page);
  await d.open();
  await d.eval(`physics.props.find((p) => p.type.id === 'crate').body.setTranslation({ x: -5, y: 0.4, z: -2.6 }, true)`);
  await d.at(-5, 0.01, 0);
  await d.aimProp('crate');
  await d.click('right');
  expect(await d.held()).toBe('crate');
  await d.eval('input.yaw = 0.03; input.pitch = -0.15;');
  await d.hold('KeyW', 45);
  await d.shot('40-doorway');
  await d.hold('KeyW', 45);
  expect(await d.held()).toBe('crate');
  const z = await d.eval<number>(`return gun.held.prop.pos.z`);
  expect(z).toBeLessThan(-5.5);
  await d.shot('41-through');
  d.noErrors();
});

test('press a crate into a wall, then too far', async ({ page }) => {
  const d = new Driver(page);
  await d.open();
  await page.keyboard.press('Digit7');
  await d.at(5, 0.01, 1.7, -Math.PI / 2);
  await d.eval(`physics.props.find((p) => p.type.id === 'crate').body.setTranslation({ x: 6.6, y: 0.4, z: 1.7 }, true)`);
  await d.ticks(5);
  await d.aimProp('crate');
  await d.click('right');
  await d.eval(`input.yaw = ${-Math.PI / 2}; input.pitch = -0.05;`);
  await d.ticks(60);
  // Rest 0.15 m short of the target, under the 0.3 m limit
  await d.eval('player.teleport({ x: 8 - 1.515 - 0.33 + 0.15, y: 0.01, z: 1.7 }, input.yaw, input.pitch)');
  await d.ticks(60);
  const xs = await page.evaluate(async () => {
    const { sim } = (window as any).__game;
    const out: number[] = [];
    for (let i = 0; i < 60; i++) {
      await new Promise(requestAnimationFrame);
      out.push(sim.gun.held?.prop.pos.x ?? NaN);
    }
    return out;
  });
  await d.shot('50-pressed-wall');
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.002);
  await d.eval('player.teleport({ x: 8 - 1.515 - 0.33 + 0.4, y: 0.01, z: 1.7 }, input.yaw, input.pitch)');
  await d.ticks(60);
  expect(await d.held()).toBeNull();
  d.noErrors();
});

test('seesaw, stairs, crouch hole and views', async ({ page }) => {
  const d = new Driver(page);
  await d.open();
  // Standing on the raised end tips the seesaw
  const end = await d.eval<number[]>(`${SHAPE} const p = physics.props.find((p) => p.type.id === 'plank'); return f({ x: p.pos.x, y: p.rot.z, z: p.pos.z })`);
  expect(Math.abs(end[1])).toBeGreaterThan(0.05);
  const side = Math.sign(end[1]);
  await d.at(end[0] + side * 1.7, 1.4, end[2], (side * Math.PI) / 2, -0.3);
  await d.ticks(60);
  const after = await d.eval<number>(`return physics.props.find((p) => p.type.id === 'plank').rot.z`);
  expect(Math.sign(after)).toBe(-side);
  await d.shot('60-seesaw');

  await d.at(7.4, 0.01, -8.8, -Math.PI / 2);
  await d.hold('KeyW', 80);
  expect(await d.eval<number>('return player.pos.y')).toBeCloseTo(2.4, 1);
  await d.eval('input.yaw = 1.05; input.pitch = -0.3');
  await d.ticks(10);
  await d.shot('61-platform');
  await page.keyboard.press('Digit6');
  await d.ticks(5);
  await d.shot('62-colliders');
  await page.keyboard.press('Digit6');

  await d.at(8, 0.01, -7.5, Math.PI / 2);
  await d.hold('KeyW', 40);
  expect(await d.eval<number>('return player.pos.x')).toBeGreaterThan(6.5);
  await page.keyboard.down('KeyC');
  await d.hold('KeyW', 110);
  await page.keyboard.up('KeyC');
  expect(await d.eval<number>('return player.pos.x')).toBeLessThan(5.5);
  d.noErrors();
});
