/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, searchForWorkspaceRoot } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3000,
    // The proxy target below must never silently shift ports.
    strictPort: true,
    // Tests read golden contract files from src/contracts (see test-support/stubContract.ts).
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), '../contracts'] },
    proxy: {
      // Kestrel's port, from src/ScribeWorks.WebApi/Properties/launchSettings.json.
      '/api': { target: 'http://localhost:5029', changeOrigin: true },
      // The live hub (SignalR: WebSockets, SSE and long polling). No changeOrigin: Host and Origin stay localhost:3000,
      // which is what LiveHub's origin check expects of a browser.
      '/hubs': { target: 'http://localhost:5029', ws: true },
    },
  },
  build: {
    // Straight into the API project: ASP.NET serves what Vite emits, no copy step.
    outDir: '../ScribeWorks.WebApi/wwwroot',
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    // *.spec.tsx are Playwright component tests (pnpm run test-ct), not vitest.
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
