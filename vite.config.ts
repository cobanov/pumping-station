import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5188, strictPort: true },
  build: { target: 'es2023', chunkSizeWarningLimit: 4000 },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
