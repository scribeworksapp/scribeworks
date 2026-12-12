import { defineConfig } from '@playwright/test';

// Baselines are generated in the CI image (mcr.microsoft.com/playwright, see the playwright job in ci.yml): the fonts of
// any other machine differ, and every screenshot assertion then fails.
const port = Number(process.env.PARITY_PORT ?? 5188);

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  timeout: 30_000,
  reporter: [['list']],
  expect: { toHaveScreenshot: { maxDiffPixels: 250 } },
  webServer: {
    command: `npx --no-install vite --config vite.config.ts --port ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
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
