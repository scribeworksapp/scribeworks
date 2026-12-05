import { defineConfig } from '@playwright/test';

// Baselines are generated in the CI image (mcr.microsoft.com/playwright, see the playwright job in ci.yml): the fonts of
// any other machine differ, and every screenshot assertion then fails.
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  timeout: 30_000,
  reporter: [['list']],
  expect: { toHaveScreenshot: { maxDiffPixels: 250 } },
  webServer: {
    command: 'pnpm exec vite --config vite.config.ts',
    url: 'http://localhost:5188',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  use: {
    baseURL: 'http://localhost:5188',
    // The phone's frame as design/scr-2-v1/shoot.mjs shoots it: 2x, the app area of the 340x712 mock-up phone.
    viewport: { width: 400, height: 760 },
    deviceScaleFactor: 2,
    timezoneId: 'Asia/Bangkok',
    locale: 'en-GB',
  },
});
