import { expect, type Page } from '@playwright/test';

export const SHOTS = 'shots';

/** Opens the game and drives it with real key and mouse events. Aim is set directly. */
export class Driver {
  readonly errors: string[] = [];
  constructor(readonly page: Page) {
    page.on('console', (m) => m.type() === 'error' && this.errors.push(m.text()));
    page.on('pageerror', (e) => this.errors.push(e.message));
  }

  async open(query = '&room=greybox'): Promise<void> {
    await this.page.goto(`/?test${query}`);
    await this.page.waitForFunction(() => (window as any).__game?.frames > 5, null, { timeout: 30_000 });
    await this.page.mouse.move(640, 360);
  }

  /** Runs in the page with the sim and input in scope. */
  eval<T>(body: string): Promise<T> {
    return this.page.evaluate(`(() => { const { sim, input, view, debug, stage } = window.__game; const { player, gun, physics } = sim; ${body} })()`) as Promise<T>;
  }

  async at(x: number, y: number, z: number, yaw = 0, pitch = 0): Promise<void> {
    await this.eval(`player.teleport({ x: ${x}, y: ${y}, z: ${z} }, ${yaw}, ${pitch}); input.yaw = ${yaw}; input.pitch = ${pitch};`);
    await this.ticks(6);
  }

  /** Turn to face a world point. */
  aim(x: number, y: number, z: number): Promise<void> {
    return this.eval(`const e = player.eye(); const d = { x: ${x} - e.x, y: ${y} - e.y, z: ${z} - e.z };
      input.yaw = Math.atan2(-d.x, -d.z); input.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));`);
  }

  async aimProp(id: string, nth = 0): Promise<void> {
    const p = await this.eval<number[]>(`const p = physics.props.filter((p) => p.type.id === '${id}')[${nth}].pos; return [p.x, p.y, p.z];`);
    await this.aim(p[0], p[1], p[2]);
    await this.ticks(3);
  }

  async ticks(n: number): Promise<void> {
    const from = await this.eval<number>('return sim.ticks');
    await this.page.waitForFunction((t) => (window as any).__game.sim.ticks >= t, from + n, { polling: 'raf' });
  }

  async hold(key: string, ticks: number): Promise<void> {
    await this.page.keyboard.down(key);
    await this.ticks(ticks);
    await this.page.keyboard.up(key);
  }

  async click(button: 'left' | 'right'): Promise<void> {
    await this.page.mouse.down({ button });
    await this.ticks(2);
    await this.page.mouse.up({ button });
  }

  held(): Promise<string | null> {
    return this.eval('return gun.held?.prop.type.id ?? null');
  }

  shot(name: string) {
    return this.page.screenshot({ path: `${SHOTS}/${name}.png` });
  }

  noErrors(): void {
    expect(this.errors).toEqual([]);
  }
}
