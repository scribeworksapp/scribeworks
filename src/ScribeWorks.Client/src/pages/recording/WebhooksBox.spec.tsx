import { expect, test } from '@playwright/experimental-ct-react';
import type { RecordingWebhooks } from '../../api/webhooksTypes';
import { WebhooksBoxStory } from './WebhooksBoxStory';

const RECORDING = '0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10';

// The golden recording-webhooks.json, as the server sends it.
const golden: RecordingWebhooks = {
  sendToWebhooks: true,
  rows: [
    {
      webhookId: 'wh_Ab3dE7',
      name: 'Company archive',
      isServer: true,
      lastLabel: 'Skipped',
      deliveriesUrl: null,
    },
    {
      webhookId: 'wh_7Hc2Lq',
      name: 'Notion meeting notes',
      isServer: false,
      lastLabel: '200 · 5 Dec 2026, 10:54:10 UTC',
      deliveriesUrl: `/settings/webhooks/wh_7Hc2Lq/deliveries?recording=${RECORDING}`,
    },
  ],
};

test('webhooks box: shows the switch on and the webhooks that got the recording', async ({
  mount,
}) => {
  const component = await mount(<WebhooksBoxStory initial={golden} />);

  await expect(component.getByRole('heading', { name: 'Webhooks' })).toBeVisible();
  await expect(component.getByRole('switch', { name: 'Send to webhooks' })).toBeChecked();
  const rows = component.getByTestId('webhooks-box-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText('Notion meeting notes');
  await expect(rows.nth(1)).toContainText('200 · 5 Dec 2026, 10:54:10 UTC');
  await expect(rows.nth(1).getByRole('link')).toHaveAttribute(
    'href',
    `/settings/webhooks/wh_7Hc2Lq/deliveries?recording=${RECORDING}`,
  );
});

test('webhooks box: a server webhook is tagged and has no link for a member', async ({ mount }) => {
  const component = await mount(<WebhooksBoxStory initial={golden} />);

  const row = component.getByTestId('webhooks-box-row').first();
  await expect(row).toContainText('Company archive');
  await expect(row).toContainText('Server');
  await expect(row).toContainText('Skipped');
  await expect(row.getByRole('link')).toHaveCount(0);
  await expect(component.getByTestId('webhooks-box-row').nth(1)).not.toContainText('Server');
});

test('webhooks box: turning the switch off calls the API and tells the page', async ({
  mount,
  page,
}) => {
  const component = await mount(<WebhooksBoxStory initial={golden} />);
  // The golden reply has the switch on, so the server's answer to turning it off is written here.
  await page.evaluate((rows) => {
    const inner = globalThis.fetch;
    globalThis.fetch = (input, init) =>
      (init?.method ?? 'GET') === 'PUT'
        ? inner(input, init).then(() => Response.json({ sendToWebhooks: false, rows }))
        : inner(input, init);
  }, golden.rows);

  await component.getByRole('switch', { name: 'Send to webhooks' }).click();

  await expect
    .poll(() => page.evaluate(() => window.calls?.filter((c) => c.startsWith('PUT'))))
    .toEqual([`PUT /api/recordings/${RECORDING}/webhooks`]);
  await expect
    .poll(() => page.evaluate(() => window.changes?.map((c) => c.sendToWebhooks)))
    .toEqual([false]);
  await expect(component.getByRole('switch', { name: 'Send to webhooks' })).not.toBeChecked();
  await expect(component).toContainText('Nothing about this recording is sent to webhooks.');
});

test('webhooks box: with the switch off, says nothing is sent', async ({ mount }) => {
  const component = await mount(
    <WebhooksBoxStory initial={{ sendToWebhooks: false, rows: golden.rows }} />,
  );

  await expect(component.getByRole('switch', { name: 'Send to webhooks' })).not.toBeChecked();
  await expect(component).toContainText('Nothing about this recording is sent to webhooks.');
  await expect(component.getByTestId('webhooks-box-row')).toHaveCount(0);
});

test('webhooks box: a failed change puts the switch back', async ({ mount, page }) => {
  const component = await mount(<WebhooksBoxStory initial={golden} />);
  await page.evaluate(() => {
    const inner = globalThis.fetch;
    globalThis.fetch = (input, init) =>
      (init?.method ?? 'GET') === 'PUT'
        ? Promise.resolve(Response.json({ error: 'Boom' }, { status: 500 }))
        : inner(input, init);
  });

  const toggle = component.getByRole('switch', { name: 'Send to webhooks' });
  await toggle.click();

  await expect(component.getByRole('alert')).toHaveText('Boom');
  await expect(toggle).toBeChecked();
  await expect(toggle).toBeEnabled();
  expect(await page.evaluate(() => window.changes?.length)).toBe(0);
});

test('webhooks box: says so when nothing was sent yet', async ({ mount }) => {
  const component = await mount(<WebhooksBoxStory initial={{ sendToWebhooks: true, rows: [] }} />);

  await expect(component).toContainText('No webhook has been sent this recording yet.');
  await expect(component.getByTestId('webhooks-box-row')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W13 a recording with its webhooks matches in ${scheme}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 1392, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<WebhooksBoxStory initial={golden} />);
    await expect(component.getByTestId('webhooks-box-row')).toHaveCount(2);
    await expect(component).toHaveScreenshot(`w13-recording-webhooks-${scheme}.png`);
  });
}
