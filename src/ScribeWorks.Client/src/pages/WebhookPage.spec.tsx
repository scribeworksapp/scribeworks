import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { WebhookEdit } from '../api/webhooksTypes';
import { WebhookPageStory } from './WebhookPageStory';

// Read at run time: the Docker frontend stage has no src/contracts for a static import.
const golden = JSON.parse(
  readFileSync(new URL('../../../contracts/webhooks/webhook-edit.json', import.meta.url), 'utf8'),
) as WebhookEdit;

const id = golden.id!;

test('webhook page: an existing webhook shows its name, its pill and both tabs', async ({
  mount,
}) => {
  const component = await mount(<WebhookPageStory />, {
    hooksConfig: { route: `/settings/webhooks/${id}` },
  });

  await expect(component.getByRole('heading', { name: golden.name })).toBeVisible();
  await expect(component.getByTestId('status-pill')).toHaveText(golden.status!.label);
  await expect(component.getByRole('link', { name: 'Settings', exact: true })).toBeVisible();
  await expect(component.getByRole('link', { name: 'Deliveries' })).toBeVisible();
  await expect(component.getByTestId('webhook-form')).toBeVisible();
  await expect(component.getByTestId('secret-hint')).toBeVisible();
  await expect(component.getByRole('combobox', { name: 'Test event' })).toBeVisible();
});

test('webhook page: the Deliveries tab passes the recording from the address', async ({
  mount,
  page,
}) => {
  const component = await mount(<WebhookPageStory />, {
    hooksConfig: { route: `/settings/webhooks/${id}/deliveries?recording=0193c7a1` },
  });

  await expect(component.getByTestId('log-narrowed')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.calls!))
    .toContain(`GET /api/webhooks/${id}/deliveries?filter=all&recording=0193c7a1`);
  await expect(component.getByTestId('webhook-form')).toHaveCount(0);
});

test('webhook page: an unknown id says not found', async ({ mount }) => {
  const component = await mount(
    <WebhookPageStory routes={{ 'GET /api/webhooks/wh_nope00': { status: 404 } }} />,
    { hooksConfig: { route: '/settings/webhooks/wh_nope00' } },
  );

  await expect(component.getByText('Webhook not found.')).toBeVisible();
  await expect(component.getByRole('link', { name: 'Back to webhooks' })).toBeVisible();
});

test('webhook page: a new webhook asks for a blank form, for the server when asked', async ({
  mount,
  page,
}) => {
  const component = await mount(<WebhookPageStory />, {
    hooksConfig: { route: '/settings/webhooks/new?scope=server' },
  });

  await expect(component.getByRole('heading', { name: 'New webhook' })).toBeVisible();
  await expect(component.getByTestId('webhook-form')).toBeVisible();
  await expect(component.getByTestId('secret-hint')).toHaveCount(0);
  const calls = await page.evaluate(() => window.calls);
  expect(calls).toContain('GET /api/webhooks/new?scope=server');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W10 delivery log matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1392, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<WebhookPageStory />, {
      hooksConfig: { route: `/settings/webhooks/${id}/deliveries` },
    });
    await expect(component.getByTestId('delivery').first()).toBeVisible();
    await expect(component).toHaveScreenshot(`w10-delivery-log-${scheme}.png`);
  });
}
