import { expect, test } from '@playwright/experimental-ct-react';
import { WebhookNoticesStory } from './WebhookNoticesStory';

const SEEN = 'POST /api/webhooks/notices/0193c7b4-6a90-7d12-8e55-2c3f4a5b6d70/seen';
const calls = (page: import('playwright').Page) => page.evaluate(() => window.calls);

test('notices: a turned-off webhook shows a banner with a link to its log', async ({ mount }) => {
  const component = await mount(<WebhookNoticesStory />, { hooksConfig: { route: '/' } });

  const banner = component.getByRole('alert');
  await expect(banner).toContainText('Legal hold export was turned off');
  await expect(banner).toContainText('10 deliveries in a row failed (timeout)');
  await expect(banner.getByRole('link', { name: 'Open the delivery log' })).toHaveAttribute(
    'href',
    '/settings/webhooks/wh_Lg5hN2/deliveries',
  );
});

test('notices: closing marks it seen and removes it', async ({ mount, page }) => {
  const component = await mount(<WebhookNoticesStory />, { hooksConfig: { route: '/' } });
  await expect(component.getByTestId('webhook-notice')).toHaveCount(1);

  await component.getByRole('button', { name: /Close/ }).click();

  await expect(component.getByTestId('webhook-notice')).toHaveCount(0);
  expect((await calls(page))!.filter((c) => c.endsWith('/seen'))).toEqual([SEEN]);
});

test('notices: opening the log marks it seen', async ({ mount, page }) => {
  const component = await mount(<WebhookNoticesStory />, { hooksConfig: { route: '/' } });

  await component.getByRole('link', { name: 'Open the delivery log' }).click();

  await expect(page.getByText('Delivery log')).toBeVisible();
  expect((await calls(page))!.filter((c) => c.endsWith('/seen'))).toEqual([SEEN]);
});

test('notices: nothing is rendered when there are none, or when the request fails', async ({
  mount,
  page,
}) => {
  const none = await mount(
    <WebhookNoticesStory routes={{ 'GET /api/webhooks/notices': 'webhooks/notices-empty.json' }} />,
    {
      hooksConfig: { route: '/' },
    },
  );
  await expect
    .poll(async () => (await calls(page))!.includes('GET /api/webhooks/notices'))
    .toBe(true);
  await expect(none.getByRole('alert')).toHaveCount(0);
  await none.unmount();

  const failed = await mount(
    <WebhookNoticesStory routes={{ 'GET /api/webhooks/notices': { status: 500 } }} />,
    {
      hooksConfig: { route: '/' },
    },
  );
  await expect
    .poll(async () => (await calls(page))!.filter((c) => c === 'GET /api/webhooks/notices').length)
    .toBe(1);
  await expect(failed.getByRole('alert')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: S10 banner matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1392, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<WebhookNoticesStory />, { hooksConfig: { route: '/' } });
    await expect(component.getByRole('alert')).toBeVisible();
    await expect(component).toHaveScreenshot(`s10-banner-${scheme}.png`);
  });
}
