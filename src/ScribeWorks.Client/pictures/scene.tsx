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
  // A region of the page in CSS pixels, for a dialog with its page behind it. Never use it to cut the top bar off.
  clip?: { x: number; y: number; width: number; height: number };
};

const out = fileURLToPath(new URL('../../pictures-out/web/', import.meta.url));

// Calls every signed-in page makes.
const everyPage = (me: Me): Api => ({
  '/api/me': me,
  '/api/auth/options': AUTH_OPTIONS,
  '/api/settings/ai/alerts': [],
  '/api/storage': STORAGE,
  '/api/webhooks/notices': { notices: [] },
});

export function scene({ name, route, api, me = ME, ready, act, clip }: Scene) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${name} (${theme})`, async ({ mount, page }) => {
      const samples: Api = { ...everyPage(me), ...api };
      const missing: string[] = [];
      await page.route('**/api/**', (call) => {
        const url = new URL(call.request().url());
        if (url.pathname.endsWith('/audio'))
          return call.fulfill({ status: 200, contentType: 'audio/ogg', body: '' });
        const sample = samples[url.pathname];
        if (sample === undefined) {
          missing.push(`${call.request().method()} ${url.pathname}`);
          return call.fulfill({ status: 404, json: { error: 'no sample' } });
        }
        return call.fulfill({ json: typeof sample === 'function' ? sample(url) : sample });
      });
      await page.emulateMedia({ colorScheme: theme });
      await mount(<DesignParityStory />, { hooksConfig: { route } });

      await expect(page.getByText(ready).first()).toBeVisible();
      if (act) await act(page);
      // A page that asked for something with no sample may show an error or nothing; never draw it.
      expect(missing, `${name}: the page called the API with no sample in the scene's api`).toEqual(
        [],
      );

      mkdirSync(out, { recursive: true });
      await page.screenshot({ path: `${out}${name}-${theme}.png`, fullPage: !clip, clip });
    });
  }
}
