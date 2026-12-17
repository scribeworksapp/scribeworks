// Builds dist-journey/app-journey.mjs: the phone's HTTP clients and live connection in one ES module for Node 22 or later.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const version =
  process.env.APP_VERSION ||
  JSON.parse(readFileSync(resolve(mobile, 'app.json'), 'utf8')).expo.version;

await build({
  configFile: false,
  logLevel: 'warn',
  root: mobile,
  define: { __APP_VERSION__: JSON.stringify(version) },
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: resolve(mobile, 'journey/entry.ts'),
    outDir: resolve(mobile, 'dist-journey'),
    emptyOutDir: true,
    minify: false,
    target: 'node22',
    rollupOptions: { output: { entryFileNames: 'app-journey.mjs', codeSplitting: false } },
  },
});
console.error(`Built dist-journey/app-journey.mjs for app ${version}`);
