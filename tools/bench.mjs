/**
 * Measures the production build: first load, then frame cost at 1080p in six places.
 * Usage: npm run build && node tools/bench.mjs [webgpu|webgl] [--size=1920x1080]
 *
 * "gpu" is wall time per frame when frames are submitted back to back, so it is not limited by the display.
 * "main" is main thread time per frame in the normal loop.
 */
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const PORT = Number(process.env.PORT ?? 5189);
const N = 60;
const POSES = {
  yard: [0, 2.4, 0, -5.8, -1.9], hall: [1, 4.6, 0, 9.4, -2.4], basin: [2, 27.8, 3, 17.5, 1.1],
  cell: [3, 34, 0, 19.6, -0.4], arena: [5, 41, 0, 1.4, 1.2], fight: [5, 24, 0, -4, -1.6],
};
const size = (process.argv.find((a) => a.startsWith('--size=')) ?? '--size=1920x1080').slice(7).split('x').map(Number);
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));

const server = await preview({ preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({
  channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'],
});
try {
  for (const backend of only.length ? only : ['webgpu', 'webgl']) {
    const page = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    let bytes = 0;
    let requests = 0;
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; requests++; });
    const from = Date.now();
    await page.goto(`http://localhost:${PORT}/?test${backend === 'webgl' ? '&webgl' : ''}`);
    await page.waitForFunction(() => window.__game?.frames > 2, null, { timeout: 60_000 });
    console.log(`${backend} ${size.join('x')}: ${(bytes / 1e6).toFixed(1)} MB in ${requests} requests, ready after ${((Date.now() - from) / 1000).toFixed(1)} s`);
    for (const [name, [c, x, y, z, yaw]] of Object.entries(POSES)) {
      await page.evaluate(([c, x, y, z, yaw]) => {
        const { sim, input } = window.__game;
        sim.restart(c);
        sim.player.teleport({ x, y, z }, yaw);
        input.yaw = yaw;
        input.pitch = -0.05;
      }, [c, x, y, z, yaw]);
      await page.waitForTimeout(name === 'fight' ? 4000 : 900);
      const r = await page.evaluate(async (n) => {
        const { view } = window.__game;
        const main = window.__game.frameMs;
        const { backend, info } = view.renderer;
        const done = async () => {
          if (backend.device) return backend.device.queue.onSubmittedWorkDone();
          const { gl } = backend;
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        };
        const runs = [];
        for (let k = 0; k < 5; k++) {
          await done();
          const t = performance.now();
          for (let i = 0; i < n; i++) view.render();
          await done();
          runs.push((performance.now() - t) / n);
        }
        runs.sort((a, b) => a - b);
        // The counters are reset once per display frame on one backend and never on the other
        const was = [info.render.drawCalls, info.render.triangles];
        view.render();
        return { gpu: runs[2], main, calls: info.render.drawCalls - was[0], tris: info.render.triangles - was[1] };
      }, N);
      console.log(`  ${name.padEnd(6)} gpu ${r.gpu.toFixed(2)} ms  main ${r.main.toFixed(2)} ms  ${r.calls} draws  ${(r.tris / 1000).toFixed(0)}k triangles`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
