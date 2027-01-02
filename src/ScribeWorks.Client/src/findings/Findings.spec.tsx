import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { FindingsStory } from './FindingsStory';

const person = '5d0c9c1e-6a3b-4c55-8f0e-2b7f7f3f9a21';
const host = 'shiplean.app';

// A server with the switch, and a collector: both answered here, so nothing leaves the machine.
async function serve(page: Page, options: { offByEnvironment?: boolean } = {}) {
  const state = { enabled: !options.offByEnvironment, seen: false, batches: [] as string[] };
  const admin = () => ({
    enabled: state.enabled,
    offByEnvironment: options.offByEnvironment === true,
    collectorHost: host,
  });
  await page.route('**/api/auth/options', (route) => route.fulfill({ status: 500 }));
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        signedIn: true,
        name: 'Ada',
        email: 'ada@example.com',
        photoUrl: null,
        state: 'approved',
        isAdmin: true,
      },
    }),
  );
  await page.route('**/api/findings', (route) =>
    route.fulfill({
      json: state.enabled
        ? {
            start: {
              app: 'ScribeWorks',
              person,
              collector: new URL('/collector', page.url()).href,
            },
            tellAdmin: !state.seen,
          }
        : { start: null, tellAdmin: false },
    }),
  );
  await page.route('**/api/admin/findings', async (route) => {
    if (route.request().method() === 'PUT') {
      state.enabled = (route.request().postDataJSON() as { enabled: boolean }).enabled;
      state.seen = true;
    }
    await route.fulfill({ json: admin() });
  });
  await page.route('**/api/admin/findings/notice/seen', (route) => {
    state.seen = true;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/collector', (route) => {
    state.batches.push(route.request().postData() ?? '');
    return route.fulfill({ status: 204 });
  });
  return state;
}

test('findings: a use is sent to the collector with the app and the person', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const server = await serve(page);
  const component = await mount(<FindingsStory />, { hooksConfig: { route: '/' } });
  await expect(component.getByTestId('findings-notice')).toBeVisible();

  await component.getByRole('button', { name: /Use a feature/ }).click();
  await page.clock.runFor(10_000);

  await expect.poll(() => server.batches.length).toBe(1);
  const batch = JSON.parse(server.batches[0]);
  expect(batch).toMatchObject({ app: 'ScribeWorks', person });
  expect(batch.events.map((e: { name: string }) => e.name)).toEqual(['recordings.searched']);
});

test('findings: turning it off stops this page counting', async ({ mount, page }) => {
  await page.clock.install();
  const server = await serve(page);
  const component = await mount(<FindingsStory />, {
    hooksConfig: { route: '/settings/feature-counts' },
  });
  const toggle = component.getByRole('switch', { name: 'Count features on this server' });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(toggle).toBeEnabled();
  await expect(component.getByTestId('findings-notice')).toHaveCount(0);
  await component.getByRole('button', { name: /Use a feature/ }).click();
  await page.clock.runFor(60_000);

  expect(server.batches).toEqual([]);
});

test('findings: OK puts the notice away on the server too', async ({ mount, page }) => {
  const server = await serve(page);
  const component = await mount(<FindingsStory />, { hooksConfig: { route: '/' } });

  await component.getByRole('button', { name: 'OK' }).click();

  await expect(component.getByTestId('findings-notice')).toHaveCount(0);
  await expect.poll(() => server.seen).toBe(true);
});

test('findings: the notice links to the settings section', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<FindingsStory />, { hooksConfig: { route: '/' } });

  await component.getByRole('link', { name: 'What is sent' }).click();

  await expect(component.getByRole('heading', { name: 'Feature counts' })).toBeVisible();
  await expect(component.getByTestId('findings-notice')).toHaveCount(0);
});

test('findings: the switch is locked when the environment turns it off', async ({
  mount,
  page,
}) => {
  await serve(page, { offByEnvironment: true });
  const component = await mount(<FindingsStory />, {
    hooksConfig: { route: '/settings/feature-counts' },
  });

  await expect(component.getByRole('switch')).toBeDisabled();
  await expect(component.getByText("Off: set by the server's environment")).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`findings: notice and settings in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.emulateMedia({ colorScheme: scheme });
    await serve(page);
    const component = await mount(<FindingsStory />, {
      hooksConfig: { route: '/settings/feature-counts' },
    });
    await expect(component.getByRole('switch')).toBeVisible();

    await expect(component.getByTestId('findings-notice')).toHaveScreenshot(
      `findings-notice-${scheme}.png`,
    );
    await expect(component.locator('section', { hasText: 'What is sent' }).last()).toHaveScreenshot(
      `findings-settings-${scheme}.png`,
    );
  });
}
