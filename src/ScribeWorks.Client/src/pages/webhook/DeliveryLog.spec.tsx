import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { DeliveryLogStory } from './DeliveryLogStory';

const LOG = '/api/webhooks/wh_n8Q4tz/deliveries';
const calls = (page: Page) => page.evaluate(() => window.calls!);
const logReads = async (page: Page) =>
  (await calls(page)).filter((c) => c.startsWith(`GET ${LOG}`));

test('log: lists deliveries with each status in words', async ({ mount }) => {
  const component = await mount(<DeliveryLogStory />);

  const rows = component.getByTestId('delivery');
  await expect(rows).toHaveCount(6);
  await expect(component.getByTestId('status-pill')).toHaveText([
    'Retrying at 17:39 UTC',
    'Delivered',
    'Skipped · opted out',
    'Failed',
    'Test · delivered',
    'Sending',
  ]);
  await expect(rows.nth(0)).toContainText('5 Dec 2026, 10:38:41 UTC');
  await expect(rows.nth(0)).toContainText('Voice note: offsite ideas');
  await expect(rows.nth(0).getByRole('link')).toHaveAttribute(
    'href',
    '/settings/webhooks/wh_n8Q4tz/deliveries/msg_5Fk8Rt2Yw9Lq3Xz1',
  );
  await expect(component.getByText('Deliveries are kept for 30 days')).toBeVisible();
  await expect(component.getByRole('button', { name: /^All 48/ })).toBeVisible();
  await expect(component.getByRole('button', { name: /^Retrying 2/ })).toBeVisible();
});

test('log: the Failed tab asks for failed deliveries', async ({ mount, page }) => {
  const component = await mount(<DeliveryLogStory />);
  await expect(component.getByTestId('delivery')).toHaveCount(6);

  await component.getByRole('button', { name: /^Failed 1/ }).click();

  await expect.poll(() => logReads(page)).toContain(`GET ${LOG}?filter=failed`);
});

test('log: the event filter narrows the request', async ({ mount, page }) => {
  const component = await mount(<DeliveryLogStory />);
  await expect(component.getByTestId('delivery')).toHaveCount(6);

  await component.getByLabel('Event').selectOption('transcript.ready');

  await expect.poll(() => logReads(page)).toContain(`GET ${LOG}?filter=all&event=transcript.ready`);
});

test('log: Redeliver calls the API and reloads', async ({ mount, page }) => {
  const component = await mount(<DeliveryLogStory />);
  await expect(component.getByTestId('delivery')).toHaveCount(6);
  const before = (await logReads(page)).length;

  await component
    .getByTestId('delivery')
    .nth(3)
    .getByRole('button', { name: /Redeliver/ })
    .click();

  await expect.poll(async () => (await logReads(page)).length).toBe(before + 1);
  expect(await calls(page)).toContain(`POST ${LOG}/msg_3Zq7Lm0Wp5Rs8Xa2/redeliver`);
});

test('log: a Redeliver that fails says so on its row', async ({ mount }) => {
  const component = await mount(<DeliveryLogStory failRedeliver />);
  const row = component.getByTestId('delivery').nth(3);

  await row.getByRole('button', { name: /Redeliver/ }).click();

  await expect(row.getByRole('alert')).toHaveText("Couldn't redeliver. Try again.");
});

test('log: a skipped row has no Redeliver', async ({ mount }) => {
  const component = await mount(<DeliveryLogStory />);

  const skipped = component.getByTestId('delivery').nth(2);
  await expect(skipped).toContainText('Skipped · opted out');
  await expect(skipped.getByRole('button')).toHaveCount(0);
});

test('log: a failing webhook shows the banner, and Retry now calls the API', async ({
  mount,
  page,
}) => {
  const component = await mount(<DeliveryLogStory />);

  await expect(component.getByTestId('log-banner')).toContainText(
    'The last 3 tries got 502 Bad Gateway',
  );
  const before = (await logReads(page)).length;
  await component.getByRole('button', { name: 'Retry now' }).click();

  await expect.poll(async () => (await logReads(page)).length).toBe(before + 1);
  expect(await calls(page)).toContain('POST /api/webhooks/wh_n8Q4tz/retry-now');
});

test('log: a turned-off webhook offers Turn on, which posts turn-on and reloads', async ({
  mount,
  page,
}) => {
  const component = await mount(<DeliveryLogStory turnedOff />);
  await expect(component.getByTestId('log-banner')).toContainText('was turned off');
  const before = (await logReads(page)).length;

  await component.getByRole('button', { name: 'Turn on' }).click();

  await expect.poll(async () => (await logReads(page)).length).toBe(before + 1);
  expect(await calls(page)).toContain('POST /api/webhooks/wh_n8Q4tz/turn-on');
  await expect(component.getByRole('button', { name: 'Turn on' })).toHaveCount(0);
});

test('log: a Turn on that fails says so under the banner', async ({ mount }) => {
  const component = await mount(<DeliveryLogStory turnedOff failTurnOn />);

  await component.getByRole('button', { name: 'Turn on' }).click();

  await expect(component.getByTestId('log-banner').getByRole('alert')).toHaveText(
    "Couldn't turn it on. Try again.",
  );
});

test('log: a failing webhook has no Turn on', async ({ mount }) => {
  const component = await mount(<DeliveryLogStory />);

  await expect(component.getByTestId('log-banner')).toBeVisible();
  await expect(component.getByRole('button', { name: 'Turn on' })).toHaveCount(0);
});

test('log: Load more adds the next page', async ({ mount, page }) => {
  const component = await mount(<DeliveryLogStory />);
  await expect(component.getByTestId('delivery')).toHaveCount(6);

  await component.getByRole('button', { name: 'Load more' }).click();

  await expect(component.getByTestId('delivery')).toHaveCount(7);
  await expect(component.getByTestId('delivery').nth(0)).toContainText('Voice note: offsite ideas');
  await expect(component.getByTestId('delivery').nth(6)).toContainText('Second page recording');
  await expect(component.getByText('Showing 7 of 48')).toBeVisible();
  await expect(component.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  expect(await calls(page)).toContain(`GET ${LOG}?filter=all&after=msg_4Bv8Qj3Ux0Mh5Gr1`);
});

test('log: the empty state', async ({ mount }) => {
  const component = await mount(
    <DeliveryLogStory routes={{ [`GET ${LOG}`]: 'webhooks/deliveries-page-empty.json' }} />,
  );

  await expect(component.getByTestId('log-empty')).toHaveText(
    'No deliveries yet. They appear here as events are sent.',
  );
  await expect(component.getByTestId('log-banner')).toHaveCount(0);
});

test('log: a failed load says so and Retry loads again', async ({ mount }) => {
  const component = await mount(<DeliveryLogStory failFirstLoad />);
  await expect(component.getByTestId('log-error')).toContainText("Couldn't load deliveries");

  await component.getByRole('button', { name: 'Retry' }).click();

  await expect(component.getByTestId('delivery')).toHaveCount(6);
  await expect(component.getByTestId('log-error')).toHaveCount(0);
});

test('log: a recording filter is sent, and the line above the table clears it', async ({
  mount,
  page,
}) => {
  const component = await mount(<DeliveryLogStory recordingId="0193c7a1" />);

  await expect(component.getByTestId('log-narrowed')).toBeVisible();
  await expect.poll(() => logReads(page)).toContain(`GET ${LOG}?filter=all&recording=0193c7a1`);

  await component.getByRole('button', { name: 'Show all deliveries' }).click();

  await expect(component.getByTestId('log-narrowed')).toHaveCount(0);
  await expect.poll(() => logReads(page)).toContain(`GET ${LOG}?filter=all`);
});

test('log: Redeliver is a button on a failed row and a plain link elsewhere', async ({ mount }) => {
  const component = await mount(<DeliveryLogStory />);
  const rows = component.getByTestId('delivery');

  const failed = rows.filter({ hasText: 'Failed' }).getByRole('button', { name: /Redeliver/ });
  const delivered = rows
    .filter({ hasText: 'Delivered' })
    .getByRole('button', { name: /Redeliver/ })
    .first();
  await expect(failed).toHaveClass(/btn-ghost/);
  await expect(delivered).toHaveClass(/underline/);
});

test('log: a double click on Redeliver sends one request', async ({ mount, page }) => {
  const component = await mount(<DeliveryLogStory />);
  await expect(component.getByTestId('delivery')).toHaveCount(6);

  await component
    .getByTestId('delivery')
    .nth(3)
    .getByRole('button', { name: /Redeliver/ })
    .dblclick();

  await expect.poll(async () => (await logReads(page)).length).toBe(2);
  expect(
    (await calls(page)).filter((c) => c.startsWith('POST') && c.endsWith('/redeliver')),
  ).toHaveLength(1);
});

test('log: a double click on Retry now sends one request', async ({ mount, page }) => {
  const component = await mount(<DeliveryLogStory />);
  await expect(component.getByTestId('log-banner')).toBeVisible();

  await component.getByRole('button', { name: 'Retry now' }).dblclick();

  await expect
    .poll(async () => (await calls(page)).filter((c) => c.endsWith('/retry-now')).length)
    .toBe(1);
});
