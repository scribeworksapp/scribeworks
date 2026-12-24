import { defineConfig } from '@playwright/test';

// Draws the pictures (see README.md). Same page, server and frame as ../playwright.config.ts, on a port of its own so the
// two can run side by side. Nothing here is a test: CI's `screens` and `stability` projects match *.spec.ts and never
// see pictures.draw.ts, and no baselines are made.
const port = Number(process.env.PARITY_PORT ?? 5288);

export default defineConfig({
  testDir: '.',
  testMatch: 'pictures.draw.ts',
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  reporter: [['list']],
  webServer: {
    command:
      'npx --no-install vite build --config ../vite.config.ts --logLevel error && npx --no-install vite preview --config ../vite.config.ts',
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { PARITY_PORT: String(port) },
  },
  use: {
    baseURL: `http://localhost:${port}`,
    viewport: { width: 412, height: 892 },
    deviceScaleFactor: 2,
    timezoneId: 'Asia/Bangkok',
    locale: 'en-GB',
  },
});
