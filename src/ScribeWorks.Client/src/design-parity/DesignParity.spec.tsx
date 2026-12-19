import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { DesignParityStory } from './DesignParityStory';

// Same viewport and scale as design/scr-2-v1/shoot.mjs, so the baselines pair with the mock-up PNGs.
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')) as unknown;

const signUpSettings = JSON.parse(
  readFileSync(
    new URL('../../../contracts/identity/sign-up-settings.json', import.meta.url),
    'utf8',
  ),
) as unknown;

const recordingId = (fixture('recording-page') as { id: string }).id;

async function serve(page: Page, me: string, routes: Record<string, string>) {
  const all: Record<string, string> = { '/api/me': me, ...routes };
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/audio'))
      return route.fulfill({ status: 200, contentType: 'audio/ogg', body: '' });
    const name = all[path];
    if (!name) return route.fulfill({ status: 404, json: { error: `no fixture for ${path}` } });
    return route.fulfill({ json: fixture(name) });
  });
}

// An admin's Settings nav adds Corrections once /api/me resolves; a shot taken before that has no such item.
const settleAdminNav = (page: Page) =>
  expect(page.getByRole('tab', { name: 'Corrections' })).toBeVisible();

const views: {
  name: string;
  route: string;
  me: string;
  api: Record<string, string>;
  wait: string;
  waitButton?: string;
}[] = [
  {
    name: 'w1-recordings',
    route: '/',
    me: 'me',
    api: { '/api/recordings': 'recordings-page', '/api/tags': 'tags-page' },
    wait: 'Candidate interview, backend',
  },
  {
    name: 'w2-recording',
    route: `/recordings/${recordingId}`,
    me: 'me',
    api: { [`/api/recordings/${recordingId}`]: 'recording-page', '/api/tags': 'tags-page' },
    wait: 'Assume shared, three instances behind a load balancer.',
    // The tag row is drawn once the list of tags has been read, so the shot waits for its + Tag button.
    waitButton: 'Tag',
  },
  {
    name: 'w3-sign-in',
    route: '/sign-in',
    me: 'me-signed-out',
    api: { '/api/auth/options': 'auth-options' },
    wait: 'Continue with Google',
  },
  {
    name: 'w4-empty',
    route: '/',
    me: 'me',
    api: { '/api/recordings': 'recordings-page-empty' },
    wait: 'No recordings yet',
  },
  {
    name: 'w5-settings',
    route: '/settings',
    me: 'me',
    api: {
      '/api/auth/device-sessions': 'device-sessions',
      '/api/admin/people': 'people',
      '/api/storage': 'storage',
    },
    wait: 'iPhone 15',
  },
];

test.describe('design parity: W1–W5 in light and dark', () => {
  for (const view of views) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${view.name} (${scheme})`, async ({ mount, page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await serve(page, view.me, view.api);
        await mount(<DesignParityStory />, { hooksConfig: { route: view.route } });

        await expect(page.getByText(view.wait).first()).toBeVisible();
        if (view.waitButton)
          await expect(
            page.getByRole('button', { name: view.waitButton, exact: true }),
          ).toBeVisible();
        if (view.route === '/settings') await settleAdminNav(page);
        await expect(page).toHaveScreenshot(`${view.name}-${scheme}.png`, { fullPage: true });
      });
    }
  }
});

const settingsTabs: { name: string; tab: string; wait: string }[] = [
  { name: 'w5-settings-people', tab: 'People', wait: 'Sam Lee' },
  { name: 'w5-settings-storage', tab: 'Storage', wait: '212 GB free' },
];

test.describe('design parity: W5 Settings People and Storage tabs in light and dark', () => {
  for (const view of settingsTabs) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${view.name} (${scheme})`, async ({ mount, page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await serve(page, 'me', {
          '/api/auth/device-sessions': 'device-sessions',
          '/api/admin/people': 'people',
          '/api/storage': 'storage',
        });
        // The People tab's sign-up control reads the server's sign-up settings (the golden file).
        await page.route('**/api/admin/sign-up', (route) =>
          route.fulfill({ json: signUpSettings }),
        );
        await mount(<DesignParityStory />, { hooksConfig: { route: '/settings' } });

        await page.getByRole('tab', { name: view.tab }).click();
        await expect(page.getByText(view.wait).first()).toBeVisible();
        await settleAdminNav(page);
        await expect(page).toHaveScreenshot(`${view.name}-${scheme}.png`, { fullPage: true });
      });
    }
  }
});

test.describe('design parity: W2 with an active transcript row', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`w2-recording-active-row (${scheme})`, async ({ mount, page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await serve(page, 'me', {
        [`/api/recordings/${recordingId}`]: 'recording-page',
        '/api/tags': 'tags-page',
      });
      await mount(<DesignParityStory />, { hooksConfig: { route: `/recordings/${recordingId}` } });

      await expect(page.getByRole('button', { name: 'Tag', exact: true })).toBeVisible();
      const row = page.getByText('Assume shared, three instances behind a load balancer.');
      await row.click();
      await expect(row.locator('xpath=ancestor::li')).toHaveAttribute('aria-current', 'true');
      // The click centres the row (TranscriptView scrollIntoView), and where the window ends up depends on layout at that
      // moment; the sticky header is drawn at that offset in a full-page shot. Back to the top so the shot is the same
      // every run.
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page).toHaveScreenshot(`w2-recording-active-row-${scheme}.png`, {
        fullPage: true,
      });
    });
  }
});

const phoneRecordingId = (fixture('recording-page-phone-speakers') as { id: string }).id;

test.describe('design parity: W1 and W2 of SCR-861, speakers found on the phone', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`scr861-w1-phone-speakers (${scheme})`, async ({ mount, page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await serve(page, 'me', {
        [`/api/recordings/${phoneRecordingId}`]: 'recording-page-phone-speakers',
      });
      await mount(<DesignParityStory />, {
        hooksConfig: { route: `/recordings/${phoneRecordingId}` },
      });

      await expect(page.getByText('Found on phone').first()).toBeVisible();
      await expect(page).toHaveScreenshot(`scr861-w1-phone-speakers-${scheme}.png`, {
        fullPage: true,
      });
    });

    test(`scr861-w2-identify-on-server (${scheme})`, async ({ mount, page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await serve(page, 'me', {
        [`/api/recordings/${phoneRecordingId}`]: 'recording-page-phone-speakers',
      });
      await mount(<DesignParityStory />, {
        hooksConfig: { route: `/recordings/${phoneRecordingId}` },
      });

      await page.getByRole('button', { name: 'Identify again' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      // A full-page shot changed height between runs (2188 px, then 2211 px) once the dialog opened, so shoot the
      // dialog W2 is about, from the top of the page.
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await expect(dialog).toHaveScreenshot(`scr861-w2-identify-on-server-${scheme}.png`);
    });
  }
});

const languagesRecordingId = (fixture('recording-page-languages') as { id: string }).id;

test.describe('design parity: W1 of SCR-1128, languages on the recording page', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`scr1128-w1-languages (${scheme})`, async ({ mount, page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await serve(page, 'me', {
        [`/api/recordings/${languagesRecordingId}`]: 'recording-page-languages',
      });
      await mount(<DesignParityStory />, {
        hooksConfig: { route: `/recordings/${languagesRecordingId}` },
      });

      await page.getByRole('button', { name: 'English, Thai', exact: true }).hover();
      await expect(page.getByText('The summary is in English.')).toBeVisible();
      await expect(page).toHaveScreenshot(`scr1128-w1-languages-${scheme}.png`, {
        fullPage: true,
      });
    });
  }
});
