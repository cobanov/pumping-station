import { expect, test } from '@playwright/test';
import { Driver } from './driver';

/** Milestone 4: the full level, with real key and mouse input at the points that matter. */

const flag = (d: Driver, name: string) => d.eval<boolean>(`return sim.level.flags.has('${name}')`);
const door = (d: Driver, id: string) => d.eval<number>(`return sim.level.doors.find((x) => x.data.id === '${id}').t`);
const until = (d: Driver, body: string, timeout = 8000) =>
  d.page.waitForFunction(`(() => { const { sim, sim: { physics } } = window.__game; ${body} })()`, null, { polling: 'raf', timeout });

/** Hold the right button on a prop until the gun has it. */
async function take(d: Driver, id: string, nth = 0): Promise<void> {
  await d.aimProp(id, nth);
  await d.page.mouse.down({ button: 'right' });
  // Follow it with the crosshair while it flies in, as a player does
  await d.page.waitForFunction(`(() => { const { sim, input } = window.__game; if (sim.gun.held) return true;
    const e = sim.player.eye(); const p = sim.physics.props.filter((p) => p.type.id === '${id}')[${nth}].pos;
    input.yaw = Math.atan2(e.x - p.x, e.z - p.z); input.pitch = Math.atan2(p.y - e.y, Math.hypot(e.x - p.x, e.z - p.z)); return false; })()`,
  null, { polling: 'raf', timeout: 8000 });
  await d.page.mouse.up({ button: 'right' });
  await d.ticks(30);
}

test('yard: a thrown crate on the strike plate opens the shutter', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station');
  await d.shot('m4-01-yard');
  await d.at(9.2, 0, -3.4);
  await take(d, 'smallCrate');
  const p = await d.eval<number[]>('return sim.level.plates[0].data.pos');
  await d.aim(p[0], p[1] + 0.15, p[2]);
  await d.ticks(25);
  await d.shot('m4-02-plate');
  await d.click('left');
  await until(d, 'return sim.level.plates[0].hit');
  await until(d, `return sim.level.doors.find((x) => x.data.id === 'shutter').t === 1`);
  expect(await door(d, 'shutter')).toBe(1);
  await d.at(7.4, 0, 0.6, Math.PI, 0.05);
  await d.shot('m4-03-shutter-open');
  d.noErrors();
});

test('hall: the plank carries the player only with weight on the low end', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station&checkpoint=1');
  await d.at(4.6, 0, 9.4, -2.4, -0.12);
  await d.shot('m4-04-hall');
  // Nothing on the low end: walking up tips it and the player ends up on the floor
  const low = await d.eval<number[]>(`const p = physics.props.find((p) => p.type.id === 'seesaw'); return [p.pos.x, p.pos.y, p.pos.z];`);
  await d.at(low[0] - 3.6, 0, low[2]);
  await d.aim(low[0] + 3, 2.4, low[2]);
  await d.hold('KeyW', 130);
  await d.shot('m4-05-tipped');
  expect(await d.eval<number>('return player.pos.y')).toBeLessThan(2);

  // Three blocks on the low end hold it
  await d.eval('sim.restart(1); sim.drainEvents();');
  await d.at(low[0] - 3.9, 0, low[2]);
  const blocks = await d.eval<number[]>(`return physics.props.map((p, i) => [p, i]).filter(([p]) => p.type.id === 'cinder' && Math.abs(p.pos.x - ${low[0]}) < 9 && Math.abs(p.pos.z - ${low[2]}) < 7).map(([, i]) => i);`);
  expect(blocks.length).toBeGreaterThanOrEqual(3);
  await d.eval(`[${blocks.slice(0, 4)}].forEach((i, k) => physics.props[i].place(physics.props[i].pos.clone().set(${low[0]} - 2.45 + (k >> 1) * 0.25, 0.75, ${low[2]} + (k & 1 ? 0.62 : -0.62)), physics.props[i].rot.clone().identity()));`);
  await d.ticks(60);
  await d.shot('m4-05b-weighted');
  await d.aim(low[0] + 3, 2.4, low[2]);
  await page.keyboard.down('KeyW');
  await until(d, 'return sim.player.pos.y > 2.3', 6000);
  await page.keyboard.up('KeyW');
  await d.shot('m4-05c-mezzanine');
  d.noErrors();
});

test('basin: swimming, diving and floating drums', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station&checkpoint=2');
  await d.at(18, 2.4, 11.4, -1.9, -0.15);
  await d.shot('m4-06-basin');
  await d.at(24, 1.5, 16.5, 1.2, -0.1);
  await page.keyboard.down('Space');
  await d.ticks(60);
  expect(await d.eval('return player.swimming')).toBe(true);
  await d.shot('m4-07-swimming');
  await page.keyboard.up('Space');
  await d.hold('KeyC', 50);
  await d.shot('m4-08-underwater');
  expect(await d.eval('return stage.underwater')).toBe(true);
  d.noErrors();
});

test('cell room: the power cell opens the gate', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station&checkpoint=3');
  await d.ticks(20);
  await d.shot('m4-09-cell-room');
  await take(d, 'cell');
  await d.shot('m4-10-cell-held');
  const s = await d.eval<{ pos: number[]; facing: number[] }>('const s = sim.level.sockets[0].data; return { pos: s.pos, facing: s.facing }');
  await d.at(s.pos[0] + s.facing[0] * 2.1, 0, s.pos[2] + s.facing[2] * 2.1);
  await d.aim(s.pos[0], s.pos[1], s.pos[2]);
  await page.keyboard.down('KeyW');
  await until(d, 'return sim.level.sockets[0].filled');
  await page.keyboard.up('KeyW');
  await until(d, `return sim.level.doors.find((x) => x.data.id === 'cellGate').t > 0.6`);
  await d.at(s.pos[0] + s.facing[0] * 2.6 + 0.8, 0, s.pos[2] + s.facing[2] * 2.6);
  await d.aim(s.pos[0] + 0.8, s.pos[1], s.pos[2]);
  await d.ticks(4);
  await d.shot('m4-11-socket');
  d.noErrors();
});

test('workshop: a blade sticks in the post, another cuts the drone', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station&checkpoint=4');
  await d.at(36.2, 0, 7.4);
  await take(d, 'saw');
  await d.at(38.5, 0, 5.4, -1.2, 0);
  await d.ticks(30);
  await d.shot('m4-12-saw-held');
  const post = await d.eval<number[]>(`const b = stage.room.brushes.filter((b) => b.material === 'planks' && b.min[0] > 33 && b.max[0] < 44 && b.min[2] > 4 && b.max[2] < 8.4 && b.max[1] - b.min[1] > 2);
    if (!b.length) return []; return [0, 1, 2].map((i) => (b[0].min[i] + b[0].max[i]) / 2);`);
  expect(post.length).toBe(3);
  await d.at(post[0] + 1.9, 0, post[2] + 0.9);
  await d.aim(post[0], 1.6, post[2]);
  await d.ticks(25);
  await d.click('left');
  await until(d, `return sim.level.flags.has('stick')`);
  await d.ticks(5);
  await d.shot('m4-13-saw-stuck');
  expect(await flag(d, 'stick')).toBe(true);

  // Put a blade in hand, then wait for the drone to line up
  await take(d, 'saw', 1);
  await until(d, `return sim.drones.list.some((x) => x.state === 'flying')`);
  for (let i = 0; i < 12; i++) {
    const alive = await d.eval<boolean>(`const x = sim.drones.list.find((x) => x.state === 'flying'); if (!x) return false;
      const e = player.eye(); const t = { x: x.prop.pos.x - e.x, y: x.prop.pos.y - e.y, z: x.prop.pos.z - e.z };
      input.yaw = Math.atan2(-t.x, -t.z); input.pitch = Math.atan2(t.y, Math.hypot(t.x, t.z)); return true;`);
    if (!alive) break;
    await d.ticks(14);
    if (i === 1) await d.shot('m4-14-drone');
    if (await d.held()) await d.click('left');
    else await take(d, 'saw', 1).catch(() => {});
  }
  expect(await d.eval(`return sim.drones.list.filter((x) => x.state === 'dead').length`)).toBeGreaterThan(0);
  await until(d, `return sim.level.doors.find((x) => x.data.id === 'arenaGate').open`);
  await d.shot('m4-15-drone-down');
  d.noErrors();
});

test('arena: drones attack, fuel drums explode, death goes back to the checkpoint', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station&checkpoint=5');
  await d.at(30, 0, -2.5, 1.57);
  await until(d, `return sim.drones.list.filter((x) => x.state === 'flying').length >= 2`, 12000);
  await d.shot('m4-16-wave');
  await until(d, `return sim.drones.list.some((x) => x.charge > 0.75)`, 15000);
  await d.eval(`const x = sim.drones.list.find((x) => x.charge > 0.5) ?? sim.drones.list[0]; const e = player.eye(); const p = x.prop.pos;
    input.yaw = Math.atan2(e.x - p.x, e.z - p.z); input.pitch = Math.atan2(p.y - e.y, Math.hypot(e.x - p.x, e.z - p.z));`);
  await d.shot('m4-17-charging');

  const drum = await d.eval<number[]>(`const p = physics.props.filter((p) => p.type.id === 'explosive' && p.active)
    .sort((a, b) => a.pos.distanceTo(player.pos) - b.pos.distanceTo(player.pos))[0]; window.__drum = p; return [p.pos.x, p.pos.y, p.pos.z];`);
  await d.at(drum[0] + (drum[0] > 30 ? -6 : 6), 0, drum[2]);
  await d.aim(drum[0], drum[1], drum[2]);
  await d.ticks(3);
  await d.eval('sim.health = 100; const b = window.__drum.body; b.setTranslation({ x: b.translation().x, y: b.translation().y + 0.5, z: b.translation().z }, true); b.setLinvel({ x: 0, y: -14, z: 0 }, true);');
  await until(d, 'return !window.__drum.active');
  await d.ticks(4);
  await d.shot('m4-18-explosion');
  await d.ticks(70);
  await d.shot('m4-19-smoke');

  await d.eval('sim.hurt(500, player.pos.clone())');
  await d.ticks(20);
  await d.shot('m4-20-death');
  await until(d, 'return !sim.dead');
  const r = await d.eval<{ health: number; deaths: number; checkpoint: number }>('return { health: sim.health, deaths: sim.level.deaths, checkpoint: sim.level.checkpoint }');
  expect(r).toEqual({ health: 100, deaths: 1, checkpoint: 5 });
  d.noErrors();
});

test('landing: reaching the jetty ends the level', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station&checkpoint=5');
  await d.eval(`for (const e of sim.level.encounters) e.state = 'done'; const { min, max } = sim.level.data.exit;
    player.teleport({ x: (min[0] + max[0]) / 2, y: Math.max(0, min[1]), z: (min[2] + max[2]) / 2 }, 0); input.yaw = 0.5; input.pitch = 0;`);
  await until(d, 'return sim.level.won');
  await d.ticks(40);
  await d.shot('m4-21-end');
  d.noErrors();
});

test('the menu offers to continue from the saved checkpoint', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pumping-station.checkpoint', '3'));
  await page.goto('/');
  const start = page.locator('#start');
  await expect(start).toHaveText('Continue from the cell room', { timeout: 30_000 });
  await expect(page.locator('#again')).toBeVisible();
  await page.screenshot({ path: 'shots/m4-22-menu.png' });
});

test('WebGL2 draws every area', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station&webgl');
  expect(await d.eval('return view.backend')).toContain('WebGL2');
  const poses: [string, number, number, number, number, number, number][] = [
    ['yard', 0, 2.4, 0, -5.8, -1.9, -0.05], ['hall', 1, 4.6, 0, 9.4, -2.4, -0.12], ['basin', 2, 18, 2.4, 11.4, -1.9, -0.15],
    ['cell', 3, 31.6, 3, 16.2, -1.6, -0.1], ['workshop', 4, 38, 0, 8, 0.4, -0.05], ['arena', 5, 41, 0, 1.4, 1.2, 0],
  ];
  for (const [name, c, x, y, z, yaw, pitch] of poses) {
    await d.eval(`sim.restart(${c}); sim.drainEvents();`);
    await d.at(x, y, z, yaw, pitch);
    await d.ticks(20);
    await d.shot(`m4-gl-${name}`);
  }
  d.noErrors();
});

test('every event of the level makes a sound', async ({ page }) => {
  const d = new Driver(page);
  await d.open('&room=station&checkpoint=1');
  await d.click('left');
  await d.ticks(60);
  const peaks = await d.eval<Promise<Record<string, number>>>(`return (async () => {
    const audio = window.__game.audio; const ctx = audio.ctx;
    const tap = new AnalyserNode(ctx, { fftSize: 32768 }); audio.master.connect(tap);
    const buf = new Float32Array(tap.fftSize);
    const pos = player.eye().addScaledVector(player.forward(), 2); const prop = physics.props.find((p) => p.type.id === 'crate');
    const near = { ...prop, pos, type: prop.type, half: prop.half };
    const events = [{ type: 'splash', pos, strength: 80 }, { type: 'stick', prop: near }, { type: 'explode', pos }, { type: 'charge', prop: near }, { type: 'bolt', pos },
      { type: 'boltHit', pos }, { type: 'droneUp', prop: near }, { type: 'droneHit', prop: near }, { type: 'droneDown', prop: near }, { type: 'hurt', amount: 10, from: pos }, { type: 'death' },
      { type: 'door', pos, opening: true }, { type: 'plate', pos }, { type: 'socket', pos }, { type: 'checkpoint', index: 1, name: '' }, { type: 'wave', wave: 1, of: 3 }, { type: 'win', time: 1, deaths: 0 }];
    const listen = async () => { await new Promise((r) => setTimeout(r, 650)); tap.getFloatTimeDomainData(buf); return buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0); };
    const out = { silence: await listen() };
    for (const e of events) { audio.play(e); out[e.type] = await listen(); await new Promise((r) => setTimeout(r, 300)); }
    return out;
  })()`);
  console.log(JSON.stringify(peaks, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
  const { silence, ...events } = peaks;
  for (const [name, peak] of Object.entries(events)) expect(peak, name).toBeGreaterThan(silence + 0.03);
  for (const [name, peak] of Object.entries(events)) if (name !== 'explode') expect(events.explode, name).toBeGreaterThan(peak);
  d.noErrors();
});
