#!/usr/bin/env node
// Draws every image to export/ (the ones in use) and alternates/ (banner options not used), and checks each file
// against YouTube's size limits.
//
//   node design/brand/youtube/render.mjs [name-filter]
//
// Uses the Playwright the SPA already installs. Run `cd src && pnpm install --frozen-lockfile` first.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import art from './art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(resolve(here, '../../..'), 'src/ScribeWorks.Client/package.json'))('playwright');
const MB = 1e6;
const LIMITS = { banner: 6 * MB, watermark: 1 * MB, profile: 15 * MB };
const limit = (name) => LIMITS[name.split('-')[0]] ?? 50 * MB;

const only = process.argv[2] ?? '';
const images = art(JSON.parse(readFileSync(join(here, 'thumbnails.json'), 'utf8'))).filter((image) => image.name.includes(only));
if (!images.length) {
  console.error(`render: no image has "${only}" in its name`);
  process.exit(2);
}

const pages = join(here, '.out');
for (const dir of ['.out', 'export', 'alternates']) mkdirSync(join(here, dir), { recursive: true });
const browser = await chromium.launch();
let tooBig = 0;
try {
  for (const { name, w, h, scale = 1, html, clear = false, alt = false } of images) {
    const source = join(pages, `${name}.html`);
    const file = join(here, alt ? 'alternates' : 'export', `${name}.png`);
    writeFileSync(source, html);
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
    page.on('requestfailed', (request) => { throw new Error(`${name}: could not load ${request.url()}`); });
    await page.goto(pathToFileURL(source).href);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: file, omitBackground: clear });
    await page.close();
    const { size } = statSync(file);
    const ok = size < limit(name);
    if (!ok) tooBig += 1;
    console.log(`${ok ? 'ok     ' : 'TOO BIG'} ${name} ${w * scale}x${h * scale} ${(size / MB).toFixed(2)} MB`);
  }
} finally {
  await browser.close();
  rmSync(pages, { recursive: true, force: true });
}
process.exit(tooBig ? 1 : 0);
