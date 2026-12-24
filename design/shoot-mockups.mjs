// Renders every screen of a mockup page to PNGs next to it, in light and dark, at 2x.
// Works for any design/<folder>/<name>-mockups.html built on the SCR-2 page's markup:
// each .ph-wrap / .web-wrap holds a .phone or .browser frame and a .cap h3 title, and
// the diagrams (#model .diag, SCR-3's #templates > .stage, SCR-560's #life .flowcard) and the named sections in SECTIONS
// (SCR-558's diagram is section#how; SCR-1133 adds scale, strips, interaction and transitions)
// are shot whole.
// Needs playwright-core and a Chromium binary in CHROME, for example
// ~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell
//   CHROME=<path> node design/shoot-mockups.mjs design/scr-3-summaries/scr-3-summaries-mockups.html
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const SECTIONS = ['how', 'states', 'decisions', 'tools', 'events', 'inuse', 'scale', 'strips', 'interaction', 'transitions'];
const file = path.resolve(process.argv[2]);
const out = path.join(path.dirname(file), 'png');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
// A sticky review bar would sit on top of any frame taller than the viewport.
await page.addStyleTag({ content: '.controls { position: static !important; }' });

for (const theme of ['light', 'dark']) {
  await page.evaluate((t) => document.body.classList.toggle('dark', t === 'dark'), theme);
  const shots = [];
  for (const [name, sel] of [['overview', '#model .diag'], ['detect', '#templates > .stage'], ['lifecycle', '#life .flowcard']]) {
    const el = await page.$(sel);
    if (el) shots.push([name, el]);
  }
  for (const id of SECTIONS) {
    const el = await page.$(`section#${id}`);
    if (el) shots.push([id, el]);
  }
  for (const w of await page.$$('.ph-wrap, .web-wrap')) {
    const h = await w.$('.cap h3');
    if (!h) continue;
    // "SCR-3 · W6 · A recording with its summary" or "P10 · Summary on the phone"
    const parts = (await h.evaluate((e) => e.childNodes[0].textContent)).split('·').map((x) => x.trim());
    // "W8", "W8c" or a range of variants such as "W7b–e"
    const at = parts.findIndex((p) => /^[A-Z]{1,2}\d+[a-z]?(?:[–-][a-z])?$/.test(p));
    const id = at >= 0 ? parts[at] : parts[0];
    const name = slug(parts.slice(at + 1).join(' ')) || 'screen';
    // Skip frames drawn inside another frame, such as the small app pictures in a landing page.
    const frames = [];
    for (const f of await w.$$('.phone, .browser')) {
      if (await f.evaluate((e) => !e.parentElement.closest('.phone, .browser'))) frames.push(f);
    }
    // A screen with an id drawn as bare cards on a stage (no phone or browser frame) is shot as the stage.
    if (!frames.length && at >= 0) {
      const stage = await w.$('.stage');
      if (stage) frames.push(stage);
    }
    frames.forEach((f, i) => {
      const suffix = frames.length > 1 ? `-${String.fromCharCode(97 + i)}` : '';
      shots.push([`${slug(id)}-${name}${suffix}`, f]);
    });
  }
  for (const [name, el] of shots) {
    await el.screenshot({ path: path.join(out, `${name}-${theme}.png`) });
    console.log(`${name}-${theme}.png`);
  }
}
await browser.close();
