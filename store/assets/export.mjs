#!/usr/bin/env node
// Exports every store image from its asset.html to store/assets/export/<set>/<n>-<screen>.png and checks each one's
// exact pixel size. Nothing is written outside store/assets/export (the app's icons come from design/brand).
//
//   node store/assets/export.mjs [set ...]
//
// Uses the Playwright the SPA already installs (resolved from src/ScribeWorks.Client/node_modules) and the SPA's
// Noto Sans files, so it needs no network. Run `cd src && pnpm install --frozen-lockfile` first. Each element marked
// data-shot is one PNG.
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const { chromium } = createRequire(join(repo, 'src/ScribeWorks.Client/package.json'))('playwright');

// Exact pixel size of every image in a set, by element order. A set missing here is not exported.
const five = (w, h) => Array.from({ length: 5 }, () => [w, h]);
const SETS = {
  'ios-6.9': five(1320, 2868),
  'ios-6.5': five(1284, 2778),
  'ios-6.3': five(1206, 2622),
  'android-phone': five(1080, 1920),
  'android-icon': [[512, 512]],
  'android-feature': [[1024, 500]],
};

// Width and height of a PNG, from its IHDR chunk.
const pngSize = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : Object.keys(SETS);
const unknown = names.filter((n) => !SETS[n]);
if (unknown.length) {
  console.error(`export: unknown set ${unknown.join(', ')}; known: ${Object.keys(SETS).join(', ')}`);
  process.exit(2);
}

const browser = await chromium.launch();
try {
  for (const set of names) {
    const out = join(here, 'export', set);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1 });
    await page.route((url) => url.protocol !== 'file:', (route) => route.abort());
    await page.goto(pathToFileURL(join(here, set, 'asset.html')).href);
    await page.evaluate(() => document.fonts.ready);
    const shots = await page.locator('[data-shot]').all();
    if (shots.length !== SETS[set].length) throw new Error(`${set}: expected ${SETS[set].length} images, the page draws ${shots.length}`);
    for (const [i, shot] of shots.entries()) {
      const id = await shot.getAttribute('data-shot');
      const box = await shot.boundingBox();
      const [w, h] = SETS[set][i];
      if (Math.round(box.width) !== w || Math.round(box.height) !== h) {
        throw new Error(`${set}/${id}: drawn ${box.width}x${box.height}, expected ${w}x${h}`);
      }
      const png = await shot.screenshot({ path: join(out, `${id}.png`), omitBackground: true });
      const [pw, ph] = pngSize(png);
      if (pw !== w || ph !== h) throw new Error(`${set}/${id}: exported ${pw}x${ph}, expected ${w}x${h}`);
    }
    await page.close();
    const files = readdirSync(out);
    if (files.length !== SETS[set].length) throw new Error(`${set}: wrote ${files.length} files, expected ${SETS[set].length}`);
    console.log(`export: ${set}: ${files.length} image(s), ${SETS[set][0].join('x')}`);
  }
} finally {
  await browser.close();
}
