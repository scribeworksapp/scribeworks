// Renders every screen in scr-2-v1-mockups.html to png/, in light and dark, at 2x.
// Needs playwright-core and a Chromium binary in CHROME, for example
// ~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell
//   CHROME=<path> node design/scr-2-v1/shoot.mjs
// MOCKUP_DIR overrides the folder (default: this script's folder), so the script can run from
// wherever playwright-core is installed.
import { chromium } from 'playwright-core';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = process.env.MOCKUP_DIR ?? path.dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(path.join(here, 'scr-2-v1-mockups.html')).href;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const browser = await chromium.launch({ executablePath: process.env.CHROME });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await page.goto(url, { waitUntil: 'networkidle' });

for (const theme of ['light', 'dark']) {
  await page.evaluate((t) => document.body.classList.toggle('dark', t === 'dark'), theme);
  const shots = [
    ['overview-sources', await page.$('#model .diag')],
    ['states', await page.$('#states .stage')],
  ];
  for (const [kind, sel] of [['phone', '.ph-wrap'], ['web', '.web-wrap']]) {
    for (const w of await page.$$(sel)) {
      const title = await w.$eval('.cap h3', (h) => h.childNodes[0].textContent.trim());
      const [id, ...rest] = title.split('·').map((x) => x.trim());
      const frame = await w.$(kind === 'phone' ? '.phone' : '.browser');
      shots.push([`${kind}-${id.toLowerCase()}-${slug(rest.join(' '))}`, frame]);
    }
  }
  for (const [name, el] of shots) {
    await el.screenshot({ path: path.join(here, 'png', `${name}-${theme}.png`) });
    console.log(`${name}-${theme}.png`);
  }
}
await browser.close();
