import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/play',
  timeout: 60_000,
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5188',
    viewport: { width: 1280, height: 720 },
    channel: 'chromium',
    launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] },
  },
  webServer: { command: 'npx vite', url: 'http://localhost:5188', reuseExistingServer: true },
});
