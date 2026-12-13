import tailwindcss from '@tailwindcss/vite';
import { defineConfig, devices } from '@playwright/experimental-ct-react';
import { searchForWorkspaceRoot } from 'vite';

// Draws the documentation pictures (see README.md). Run it through draw.sh, which uses CI's Playwright image.
// It reuses the component-test harness (playwright/index.tsx) but is a config of its own: test-ct only reads
// src/**/*.spec.tsx, and scenes write PNGs with page.screenshot, so no baselines are made.
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.pic.tsx',
  timeout: 60_000,
  workers: 4,
  reporter: [['list']],
  outputDir: '../test-results/pictures',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    ctPort: 3100,
    // Pages that print the host (window.location.host) show scribe.example.com, not localhost: Chrome sends that name to
    // the harness's server, and scene.tsx makes mount() open it.
    launchOptions: { args: ['--host-resolver-rules=MAP scribe.example.com localhost:3100'] },
    ctTemplateDir: '../playwright',
    ctCacheDir: '../playwright/.cache/pictures',
    // The component-test config registers Tailwind the same way: the CT bundler ignores vite.config.ts.
    ctViteConfig: {
      plugins: [tailwindcss()],
      preview: { allowedHosts: ['scribe.example.com'] },
      server: { fs: { allow: [searchForWorkspaceRoot(process.cwd())] } },
    },
  },
});
