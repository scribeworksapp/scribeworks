import { expect, test } from '@playwright/experimental-ct-react';
import { ServerWebhooksSectionStory } from './ServerWebhooksSectionStory';

const calls = (page: import('playwright').Page) => page.evaluate(() => window.calls ?? []);

test('server webhooks: lists every server webhook with what it carries', async ({ mount }) => {
  const component = await mount(<ServerWebhooksSectionStory />);

  await expect(
    component.getByText('Every recording on this server', { exact: true }),
  ).toBeVisible();
  await expect(component).toContainText("all 6 people's recordings");
  const rows = component.getByTestId('server-webhook');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Company archive');
  await expect(rows.nth(0)).toContainText('archive.example.com/scribeworks/hook');
  await expect(rows.nth(0)).toContainText('recording.uploaded +2');
  await expect(rows.nth(0)).toContainText('With the text');
  await expect(rows.nth(1)).toContainText('IDs and a link');
  await expect(rows.nth(1)).toContainText('200 · 5 Dec 2026, 10:41:07 UTC');
  await expect(rows.nth(0).getByRole('link', { name: 'Company archive' })).toHaveAttribute(
    'href',
    '/settings/webhooks/wh_Ab3dE7',
  );
  await expect(rows.nth(2).getByTestId('status-pill')).toHaveText('Turned off');
  await expect(component).toContainText("such as 10.0.4.12; a personal one can't.");
});

test('server webhooks: a turned-off webhook shows its banner', async ({ mount }) => {
  const component = await mount(<ServerWebhooksSectionStory />);

  const banner = component.getByTestId('turned-off-banner');
  await expect(banner).toHaveCount(1);
  await expect(banner).toContainText('Legal hold export was turned off');
  await expect(banner).toContainText('10 deliveries in a row failed (timeout)');
  await expect(banner.getByRole('button', { name: 'Turn on' })).toBeEnabled();
});

test('server webhooks: Turn on calls the API and reloads', async ({ mount, page }) => {
  const component = await mount(
    <ServerWebhooksSectionStory
      routes={{ 'POST /api/webhooks/wh_Lg5hN2/turn-on': { status: 204 } }}
    />,
  );
  await expect(component.getByTestId('server-webhook')).toHaveCount(3);

  await component.getByRole('button', { name: 'Turn on' }).click();

  await expect
    .poll(async () => (await calls(page)).filter((c) => c === 'GET /api/server-webhooks').length)
    .toBe(2);
  expect(await calls(page)).toContain('POST /api/webhooks/wh_Lg5hN2/turn-on');
});

test('server webhooks: Add links to the new page with the server scope', async ({ mount }) => {
  const component = await mount(<ServerWebhooksSectionStory />);

  await expect(component.getByRole('link', { name: 'Add server webhook' })).toHaveAttribute(
    'href',
    '/settings/webhooks/new?scope=server',
  );
});

test('server webhooks: a member is told only admins can see them', async ({ mount }) => {
  const component = await mount(
    <ServerWebhooksSectionStory routes={{ 'GET /api/server-webhooks': { status: 403 } }} />,
  );

  await expect(component).toContainText('Only admins can see server webhooks.');
  await expect(component.getByTestId('server-webhook')).toHaveCount(0);
  await expect(component.getByRole('table')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W7 server webhooks matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<ServerWebhooksSectionStory />);
    await expect(component.getByTestId('server-webhook')).toHaveCount(3);
    await expect(component).toHaveScreenshot(`w7-server-webhooks-${scheme}.png`);
  });
}
