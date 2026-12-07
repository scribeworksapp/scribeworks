import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { DeliveryDetail } from '../api/webhooksTypes';
import { DeliveryPageStory } from './DeliveryPageStory';

// Read at run time: the Docker frontend stage has no src/contracts for a static import.
const read = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../contracts/webhooks/${name}`, import.meta.url), 'utf8'),
  ) as DeliveryDetail;
const golden = read('delivery-detail.json');
const skipped = read('delivery-detail-skipped.json');

const route = (d: DeliveryDetail) => `/settings/webhooks/${d.webhook.id}/deliveries/${d.id}`;

test('delivery: shows the request, the body and both tries', async ({ mount }) => {
  const component = await mount(<DeliveryPageStory />, { hooksConfig: { route: route(golden) } });

  await expect(component.getByRole('heading', { name: golden.recordingTitle })).toBeVisible();
  await expect(component.getByText(golden.event, { exact: true })).toBeVisible();
  await expect(component.getByTestId('status-pill')).toHaveText(golden.status.label);
  await expect(component).toContainText(`Event raised ${golden.raisedLabel}`);
  await expect(component).toContainText(golden.triesLabel);
  await expect(component).toContainText(`Recording by ${golden.ownerName}`);
  await expect(component.getByRole('link', { name: 'Open the recording' })).toHaveAttribute(
    'href',
    golden.recordingUrl!,
  );
  await expect(component.getByRole('link', { name: golden.webhook.name })).toBeVisible();
  await expect(component).toContainText(`POST ${golden.url}`);
  await expect(component.getByTestId('request-header')).toHaveCount(golden.requestHeaders.length);
  await expect(component.getByTestId('request-body')).toContainText('"type": "transcript.ready"');
  await expect(component.getByTestId('try')).toHaveCount(2);
  const responses = component.getByTestId('try-response');
  await expect(responses.nth(0)).toContainText('Response · try 2');
  await expect(responses.nth(0)).toContainText('"status": "success"');
  await expect(responses.nth(1)).toContainText('Response · try 1');
  await expect(component).toContainText('The first 4 KB of each response body is kept.');
});

test('delivery: each response header sits on its own line', async ({ mount }) => {
  const component = await mount(<DeliveryPageStory />, { hooksConfig: { route: route(golden) } });

  const try2 = golden.tries.find((row) => row.number === 2)!;
  const headerCount = try2.responseHeaders!.split('\n').length;
  const headers = component.getByTestId('try-response').first().getByTestId('response-header');
  await expect(headers).toHaveCount(headerCount);
  const tops: number[] = [];
  for (let i = 0; i < headerCount; i++) tops.push((await headers.nth(i).boundingBox())!.y);
  expect(new Set(tops).size).toBe(headerCount);
  expect([...tops].sort((a, b) => a - b)).toEqual(tops);
});

test('delivery: Copy says Copied, then goes back to Copy', async ({ mount, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.clock.install();
  const component = await mount(<DeliveryPageStory />, { hooksConfig: { route: route(golden) } });

  await expect(component.getByRole('button', { name: 'Copy' })).toBeVisible();
  await component.getByRole('button', { name: 'Copy' }).click();
  await expect(component.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('"type"');

  await page.clock.fastForward(2500);
  await expect(component.getByRole('button', { name: 'Copy' })).toBeVisible();
});

test('delivery: marks the signature header', async ({ mount }) => {
  const component = await mount(<DeliveryPageStory />, { hooksConfig: { route: route(golden) } });

  const marked = component.locator('[data-testid="request-header"][data-highlight="true"]');
  await expect(marked).toHaveCount(1);
  await expect(marked).toContainText('webhook-signature');
});

test('delivery: Redeliver shows the new try', async ({ mount, page }) => {
  const component = await mount(<DeliveryPageStory redeliverAddsTry />, {
    hooksConfig: { route: route(golden) },
  });
  await expect(component.getByTestId('try')).toHaveCount(2);

  await component.getByRole('button', { name: 'Redeliver' }).click();

  await expect(component.getByTestId('try')).toHaveCount(3);
  await expect(component).toContainText('3 of 4');
  const calls = await page.evaluate(() => window.calls);
  expect(calls).toContain(
    `POST /api/webhooks/${golden.webhook.id}/deliveries/${golden.id}/redeliver`,
  );
});

test('delivery: a Redeliver that fails says so and keeps the page', async ({ mount }) => {
  const component = await mount(
    <DeliveryPageStory
      routes={{
        [`POST /api/webhooks/${golden.webhook.id}/deliveries/${golden.id}/redeliver`]: {
          status: 500,
        },
      }}
    />,
    { hooksConfig: { route: route(golden) } },
  );

  await component.getByRole('button', { name: 'Redeliver' }).click();

  await expect(component.getByTestId('redeliver-error')).toHaveText(
    "Couldn't redeliver. Try again.",
  );
  await expect(component.getByTestId('try')).toHaveCount(2);
  await expect(component.getByRole('heading', { name: golden.recordingTitle })).toBeVisible();
});

test('delivery: a skipped delivery says nothing was sent', async ({ mount }) => {
  const component = await mount(
    <DeliveryPageStory
      routes={{
        [`GET /api/webhooks/${skipped.webhook.id}/deliveries/${skipped.id}`]:
          'webhooks/delivery-detail-skipped.json',
      }}
    />,
    { hooksConfig: { route: route(skipped) } },
  );

  await expect(component.getByTestId('nothing-sent')).toHaveText(
    'Nothing was sent: this recording is kept out of webhooks.',
  );
  await expect(component.getByTestId('try')).toHaveCount(0);
  await expect(component.getByTestId('request-body')).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Redeliver' })).toHaveCount(0);
});

test('delivery: an unknown id says not found', async ({ mount }) => {
  const component = await mount(
    <DeliveryPageStory
      routes={{ 'GET /api/webhooks/wh_7Hc2Lq/deliveries/msg_nope': { status: 404 } }}
    />,
    { hooksConfig: { route: '/settings/webhooks/wh_7Hc2Lq/deliveries/msg_nope' } },
  );

  await expect(component.getByText('Delivery not found.')).toBeVisible();
  await expect(component.getByRole('link', { name: 'Back to the delivery log' })).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W11 one delivery matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1392, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<DeliveryPageStory />, { hooksConfig: { route: route(golden) } });
    await expect(component.getByTestId('try')).toHaveCount(2);
    await expect(component).toHaveScreenshot(`w11-one-delivery-${scheme}.png`);
  });
}

test('delivery: a server webhook breadcrumb goes to server webhooks, with the tries label', async ({
  mount,
}) => {
  const component = await mount(
    <DeliveryPageStory
      routes={{
        [`GET /api/webhooks/${golden.webhook.id}/deliveries/${golden.id}`]:
          '__fixtures__/delivery-detail-server.json',
      }}
    />,
    { hooksConfig: { route: route(golden) } },
  );

  const crumb = component.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(crumb.getByRole('link', { name: 'Server webhooks' })).toHaveAttribute(
    'href',
    '/settings/server-webhooks',
  );
  await expect(component.getByText(golden.triesLabel, { exact: true })).toBeVisible();
});

test('delivery: a personal webhook breadcrumb goes to webhooks', async ({ mount }) => {
  const component = await mount(<DeliveryPageStory />, { hooksConfig: { route: route(golden) } });

  await expect(
    component
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Webhooks', exact: true }),
  ).toHaveAttribute('href', '/settings/webhooks');
});
