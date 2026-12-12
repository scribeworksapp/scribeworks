import { defineConfig } from '@playwright/test';

// Baselines are generated in the CI image (mcr.microsoft.com/playwright, see the playwright job in ci.yml): the fonts of
// any other machine differ, and every screenshot assertion then fails.
const port = Number(process.env.PARITY_PORT ?? 5188);

export default defineConfig({
  testDir: '.',
  // Every test opens its own page, so the tests of one file can run side by side, and --shard can split a file.
  fullyParallel: true,
  // CI runs the two as jobs of their own: the screenshots in one, the stability sweeps over several runners.
  projects: [
    { name: 'screens', testMatch: '*.spec.ts', testIgnore: 'stability/**' },
    { name: 'stability', testMatch: 'stability/*.spec.ts' },
  ],
  // Playwright's own path without the project's name in it.
  snapshotPathTemplate: '{testDir}/{testFilePath}-snapshots/{arg}-{platform}{ext}',
  timeout: 30_000,
  reporter: [['list']],
  expect: { toHaveScreenshot: { maxDiffPixels: 250 } },
  webServer: {
    // A built bundle, not the dev server: the dev server answers every page load with some 375 requests, the bundle with
    // about 50. To work on a screen, start the dev server yourself (the same command without `build`): it is reused.
    command:
      'npx --no-install vite build --config vite.config.ts --logLevel error && npx --no-install vite preview --config vite.config.ts',
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  use: {
    baseURL: `http://localhost:${port}`,
    // The phone's frame (SCR-1133 D14): 412 x 892 dp, at 2x. The page is the phone's size, so a sheet is shot as the page.
    viewport: { width: 412, height: 892 },
    deviceScaleFactor: 2,
    timezoneId: 'Asia/Bangkok',
    locale: 'en-GB',
  },
});
