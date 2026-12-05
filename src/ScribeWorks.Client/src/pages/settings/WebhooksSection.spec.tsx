import { expect, test } from '@playwright/experimental-ct-react';
import { WebhooksSectionStory } from './WebhooksSectionStory';

test('webhooks: lists my webhooks with their status in words', async ({ mount }) => {
  const component = await mount(<WebhooksSectionStory />);

  await expect(
    component.getByText('These webhooks get events for recordings you uploaded.'),
  ).toBeVisible();
  const rows = component.getByTestId('webhook');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('hooks.zapier.com/hooks/catch/1840221/3kq9z/');
  await expect(rows.nth(0)).toContainText('recording.uploaded +1');
  await expect(rows.nth(0).getByTestId('status-pill')).toHaveText('Active');
  await expect(rows.nth(0)).toContainText('No deliveries yet');
  await expect(rows.nth(1).getByTestId('status-pill')).toHaveText('Failing');
  await expect(rows.nth(1)).toContainText('502 · 5 Dec 2026, 10:38:41 UTC');
  await expect(rows.nth(2).getByTestId('status-pill')).toHaveText('Off');
  await expect(component.getByRole('link', { name: 'Add webhook' })).toHaveAttribute(
    'href',
    '/settings/webhooks/new',
  );
  await expect(component.getByRole('link', { name: 'How to check a signature' })).toHaveAttribute(
    'href',
    '/settings/webhooks/verify',
  );
});

test('webhooks: each row links to its page and its deliveries', async ({ mount }) => {
  const component = await mount(<WebhooksSectionStory />);

  const row = component.getByTestId('webhook').nth(1);
  await expect(row.getByRole('link', { name: 'My n8n flow', exact: true })).toHaveAttribute(
    'href',
    '/settings/webhooks/wh_n8Q4tz',
  );
  await expect(row.getByRole('link', { name: 'Deliveries for My n8n flow' })).toHaveAttribute(
    'href',
    '/settings/webhooks/wh_n8Q4tz/deliveries',
  );
});

test('webhooks: the empty state offers Add webhook', async ({ mount }) => {
  const component = await mount(
    <WebhooksSectionStory routes={{ 'GET /api/webhooks': 'webhooks/webhooks-page-empty.json' }} />,
  );

  await expect(component.getByTestId('webhooks-empty')).toContainText('No webhooks yet');
  await expect(component.getByTestId('webhooks-empty')).toContainText(
    'Send events about your recordings to Zapier, n8n, Slack or your own code.',
  );
  await expect(component.getByRole('link', { name: 'How to check a signature' })).toHaveCount(1);
  await expect(component.getByTestId('webhook')).toHaveCount(0);
  await expect(component.getByRole('link', { name: 'Add webhook' })).toHaveAttribute(
    'href',
    '/settings/webhooks/new',
  );
});

test('webhooks: shows the server webhooks read-only, with no links', async ({ mount }) => {
  const component = await mount(<WebhooksSectionStory />);

  const note = component.getByRole('region', { name: 'This server also sends your recordings to' });
  await expect(note).toContainText('scribe.example.com');
  await expect(note).toContainText('turn off "Send to webhooks" on its page');
  const rows = note.getByTestId('server-webhook');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Company archive');
  await expect(rows.nth(0)).toContainText('archive.example.com');
  await expect(rows.nth(0)).toContainText('With the text');
  await expect(rows.nth(0)).toContainText('Joel Park');
  await expect(note.getByRole('link')).toHaveCount(0);
});

test('webhooks: hides the server list when there are none', async ({ mount }) => {
  const component = await mount(
    <WebhooksSectionStory routes={{ 'GET /api/webhooks': 'webhooks/webhooks-page-empty.json' }} />,
  );

  await expect(component.getByTestId('webhooks-empty')).toBeVisible();
  await expect(component.getByText('This server also sends your recordings to')).toHaveCount(0);
});

test('webhooks: a failed load says so and Retry loads again', async ({ mount }) => {
  const component = await mount(<WebhooksSectionStory failFirstLoad />);
  await expect(component.getByTestId('webhooks-error')).toContainText("Couldn't load webhooks");

  await component.getByRole('button', { name: 'Retry' }).click();

  await expect(component.getByTestId('webhook')).toHaveCount(3);
  await expect(component.getByTestId('webhooks-error')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W6 your webhooks matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<WebhooksSectionStory />);
    await expect(component.getByTestId('webhook')).toHaveCount(3);
    await expect(component).toHaveScreenshot(`w6-your-webhooks-${scheme}.png`);
  });
}
