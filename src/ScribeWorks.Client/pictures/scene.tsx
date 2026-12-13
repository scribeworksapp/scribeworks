import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type { Me } from '../src/api/meTypes';
import { DesignParityStory } from '../src/design-parity/DesignParityStory';
import { AUTH_OPTIONS, ME, STORAGE } from './sample';

// What a scene serves: the path of an API call (no query) to its sample, or a function that reads the call and returns it.
export type Api = Record<string, unknown | ((url: URL) => unknown)>;

export type Scene = {
  // The picture's name, `<page>-<what it shows>` in lower case with dashes. The files are <name>-light.png and <name>-dark.png.
  name: string;
  // The address in the app, such as `/recordings/<id>`.
  route: string;
  // The API calls the page makes. A call with no sample here fails the scene.
  api: Api;
  // Who is signed in. Defaults to Alex Morgan, the admin. Pass ME_SIGNED_OUT for the sign-in page.
  me?: Me;
  // Text that is on screen when the page has loaded.
  ready: string;
  // Runs after the page has loaded and before the picture, for a click or a hover.
  act?: (page: Page) => Promise<void>;
  // The picture's height in CSS pixels, 1280 wide. The viewport is 1280 x height and the picture is the viewport, so the top
  // bar is always in it; `act` can scroll to the part the page is about. Default 800.
  height?: number;
  // Opt in to a picture of the whole page, however tall. A docs page wants height instead.
  fullPage?: boolean;
};

// The harness serves the app from this host, so pages that print the host show the sample server. The config maps it to the
// harness's own server (see playwright.config.ts). mount() goes to this address.
process.env.PLAYWRIGHT_TEST_BASE_URL = 'http://scribe.example.com';

// Silence as a WAV file of the recording's real length, so the player shows it. 8-bit mono at 3000 Hz: about 5.7 MB for 31:55.
function silentWav(durationMs: number): Buffer {
  const rate = 3000;
  const samples = Math.round((durationMs / 1000) * rate);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + samples, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16); // fmt chunk size
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate, 28); // bytes per second
  header.writeUInt16LE(1, 32); // bytes per frame
  header.writeUInt16LE(8, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(samples, 40);
  return Buffer.concat([header, Buffer.alloc(samples, 0x80)]); // 0x80 is silence in 8-bit PCM
}

const out = fileURLToPath(new URL('../../pictures-out/web/', import.meta.url));

// Calls every signed-in page makes.
const everyPage = (me: Me): Api => ({
  '/api/me': me,
  '/api/auth/options': AUTH_OPTIONS,
  '/api/settings/ai/alerts': [],
  '/api/storage': STORAGE,
  '/api/webhooks/notices': { notices: [] },
});

export function scene({
  name,
  route,
  api,
  me = ME,
  ready,
  act,
  height = 800,
  fullPage = false,
}: Scene) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${name} (${theme})`, async ({ mount, page }) => {
      const samples: Api = { ...everyPage(me), ...api };
      const missing: string[] = [];
      await page.route('**/api/**', (call) => {
        const url = new URL(call.request().url());
        if (url.pathname.endsWith('/audio')) {
          const recording = samples[url.pathname.replace(/\/audio$/, '')] as
            { durationMs?: number } | undefined;
          if (recording?.durationMs === undefined) {
            missing.push(
              `GET ${url.pathname} (the recording's page has no durationMs in the scene's api)`,
            );
            return call.fulfill({ status: 404, json: { error: 'no sample' } });
          }
          return call.fulfill({
            status: 200,
            contentType: 'audio/wav',
            body: silentWav(recording.durationMs),
          });
        }
        const sample = samples[url.pathname];
        if (sample === undefined) {
          missing.push(`${call.request().method()} ${url.pathname}`);
          return call.fulfill({ status: 404, json: { error: 'no sample' } });
        }
        return call.fulfill({ json: typeof sample === 'function' ? sample(url) : sample });
      });
      await page.setViewportSize({ width: 1280, height });
      await page.emulateMedia({ colorScheme: theme });
      await mount(<DesignParityStory />, { hooksConfig: { route } });

      await expect(page.getByText(ready).first()).toBeVisible();
      if (act) await act(page);
      // A page that asked for something with no sample may show an error or nothing; never draw it.
      expect(missing, `${name}: the page called the API with no sample in the scene's api`).toEqual(
        [],
      );

      mkdirSync(out, { recursive: true });
      await page.screenshot({ path: `${out}${name}-${theme}.png`, fullPage });
    });
  }
}
