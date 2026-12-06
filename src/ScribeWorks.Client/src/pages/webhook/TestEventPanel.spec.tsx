import { expect, test } from '@playwright/experimental-ct-react';
import { TestEventPanelStory } from './TestEventPanelStory';

test('test event: a delivered test shows its status and a link', async ({ mount, page }) => {
  const component = await mount(<TestEventPanelStory />);

  await component.getByRole('button', { name: 'Send test event' }).click();

  const result = component.getByTestId('test-result');
  await expect(result).toContainText('Delivered · 200 in 142 ms');
  await expect(result).toContainText('The test used a made-up recording.');
  await expect(result.getByRole('link', { name: 'See delivery' })).toHaveAttribute(
    'href',
    '/settings/webhooks/wh_7Hc2Lq/deliveries/msg_6Rj2Ks9Vd4Pw1Ne7',
  );
  expect(await page.evaluate(() => window.calls)).toContain('POST /api/webhooks/wh_7Hc2Lq/test');
});

test('test event: a failed test shows the hint', async ({ mount }) => {
  const component = await mount(<TestEventPanelStory failed />);

  await component.getByRole('button', { name: 'Send test event' }).click();

  const result = component.getByTestId('test-result');
  await expect(result).toContainText('Failed · 502 in 2.1 s');
  await expect(result).toContainText('The receiver answered 502 Bad Gateway.');
  await expect(result.getByRole('link', { name: 'See delivery' })).toHaveAttribute(
    'href',
    '/settings/webhooks/wh_7Hc2Lq/deliveries/msg_8Wd3JkP0qLz5Nv2R',
  );
});

test('test event: disabled until the webhook is saved', async ({ mount }) => {
  const component = await mount(<TestEventPanelStory unsaved />);

  await expect(component.getByRole('button', { name: 'Send test event' })).toBeDisabled();
  await expect(component).toContainText('Save the webhook first.');
});
