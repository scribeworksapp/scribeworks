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

test('webhook page: after creating, the secret is shown until Done', async ({ mount }) => {
  const component = await mount(<WebhookPageStory />, {
    hooksConfig: { route: '/settings/webhooks/new' },
  });

  await component.getByLabel('Name', { exact: true }).fill('Notes');
  await component.getByLabel('Endpoint URL', { exact: true }).fill('https://example.com/hook');
  await component.getByRole('button', { name: 'Add webhook' }).click();

  const dialog = component.getByRole('dialog', { name: 'Webhook created' });
  await expect(dialog.getByTestId('secret-value')).toHaveText(/^whsec_/);
  await expect(component.getByTestId('webhook-form')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Done' }).click();

  await expect(component.getByRole('dialog')).toHaveCount(0);
  await expect(component.getByRole('heading', { name: golden.name })).toBeVisible();
  await expect(component.getByTestId('secret-hint')).toBeVisible();
});

test('webhook page: after rotating, the new secret is shown until Done', async ({ mount }) => {
  const component = await mount(<WebhookPageStory />, {
    hooksConfig: { route: `/settings/webhooks/${id}` },
  });

  await component.getByRole('button', { name: 'Rotate', exact: true }).click();
  await component.getByRole('button', { name: 'Rotate secret' }).click();

  const dialog = component.getByRole('dialog', { name: 'New signing secret' });
  await expect(dialog.getByTestId('secret-value')).toHaveText(/^whsec_/);
  await expect(component.getByTestId('webhook-form')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Done' }).click();

  await expect(component.getByRole('dialog')).toHaveCount(0);
  await expect(component.getByTestId('webhook-form')).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W8 edit a webhook matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<WebhookPageStory />, {
      hooksConfig: { route: `/settings/webhooks/${id}` },
    });
    await expect(component.getByTestId('webhook-form')).toBeVisible();
    await expect(component).toHaveScreenshot(`w8-edit-a-webhook-${scheme}.png`);
  });
}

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

test('webhook page: Send test event is in the header on both tabs, and the tab shows its count', async ({
  mount,
}) => {
  const settings = await mount(<WebhookPageStory />, {
    hooksConfig: { route: `/settings/webhooks/${id}` },
  });
  await expect(settings.getByRole('button', { name: 'Send test event' })).toHaveCount(1);
  await expect(settings.getByRole('link', { name: 'Deliveries' })).toContainText(
    String(golden.deliveriesCount),
  );
  await settings.unmount();

  const log = await mount(<WebhookPageStory />, {
    hooksConfig: { route: `/settings/webhooks/${id}/deliveries` },
  });
  await expect(log.getByRole('button', { name: 'Send test event' })).toHaveCount(1);
  await expect(log.getByTestId('delivery').first()).toBeVisible();
});

test('webhook page: a test sent on the Deliveries tab reloads the log', async ({ mount, page }) => {
  const component = await mount(<WebhookPageStory />, {
    hooksConfig: { route: `/settings/webhooks/${id}/deliveries` },
  });
  await expect(component.getByTestId('delivery').first()).toBeVisible();
  const reads = () =>
    page.evaluate(
      (path) => window.calls!.filter((c) => c.startsWith(`GET ${path}`)).length,
      `/api/webhooks/${id}/deliveries`,
    );
  const before = await reads();

  await component.getByRole('button', { name: 'Send test event' }).click();

  await expect(component.getByTestId('test-result')).toBeVisible();
  await expect.poll(reads).toBeGreaterThan(before);
});

test('webhook page: a test that fails to send shows its error on the Deliveries tab', async ({
  mount,
}) => {
  const component = await mount(
    <WebhookPageStory routes={{ [`POST /api/webhooks/${id}/test`]: { status: 500 } }} />,
    { hooksConfig: { route: `/settings/webhooks/${id}/deliveries` } },
  );

  await component.getByRole('button', { name: 'Send test event' }).click();

  await expect(component.getByRole('alert')).toContainText("Couldn't send the test event");
});

test('webhook page: clicking anywhere on a delivery row opens the delivery', async ({
  mount,
  page,
}) => {
  const component = await mount(<WebhookPageStory />, {
    hooksConfig: { route: `/settings/webhooks/${id}/deliveries` },
  });

  await component.getByTestId('delivery').first().getByRole('code').click();

  await expect(page.getByTestId('delivery-landing')).toHaveText(`${id}/msg_5Fk8Rt2Yw9Lq3Xz1`);
});

test('webhook page: Ctrl-clicking the time link does not also navigate this page', async ({
  mount,
  page,
}) => {
  const component = await mount(<WebhookPageStory />, {
    hooksConfig: { route: `/settings/webhooks/${id}/deliveries` },
  });

  await component
    .getByTestId('delivery')
    .first()
    .getByRole('link')
    .click({ modifiers: ['Control'] });

  await expect(page.getByTestId('delivery-landing')).toHaveCount(0);
  await expect(component.getByTestId('delivery').first()).toBeVisible();
});

test('webhook page: Redeliver on a row does not navigate', async ({ mount, page }) => {
  const component = await mount(<WebhookPageStory />, {
    hooksConfig: { route: `/settings/webhooks/${id}/deliveries` },
  });

  await component
    .getByRole('button', { name: /^Redeliver/ })
    .first()
    .click();

  await expect(page.getByTestId('delivery-landing')).toHaveCount(0);
});
