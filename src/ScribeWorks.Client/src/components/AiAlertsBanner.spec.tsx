import { expect, test } from '@playwright/experimental-ct-react';
import type { AiAlertView } from '../api/aiTypes';
import { aiGolden } from '../test-support/aiGolden';
import { AiAlertsBanner } from './AiAlertsBanner';

async function mountWith(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Parameters<Parameters<typeof test>[2]>[0]['page'],
  alerts: AiAlertView[],
) {
  await page.route('**/api/settings/ai/alerts', (route) => route.fulfill({ json: alerts }));
  return mount(<AiAlertsBanner />, { hooksConfig: { route: '/' } });
}

function alertOf(code: AiAlertView['code']): AiAlertView {
  const found = aiGolden<AiAlertView[]>('alerts').find((a) => a.code === code);
  if (!found) throw new Error(`no ${code} in alerts.json`);
  return found;
}

test('KeyRefused_ShouldShowReplaceKey', async ({ mount, page }) => {
  const alert = alertOf('key_refused');
  await mountWith(mount, page, [alert]);
  const item = page.getByTestId('ai-alert');
  await expect(item).toContainText(alert.title);
  await expect(item).toContainText(alert.detail);
  await expect(item.getByRole('link', { name: 'Replace key' })).toHaveAttribute(
    'href',
    '/settings/ai',
  );
});

test('NoCredit_ShouldShowTopUp', async ({ mount, page }) => {
  const alert = alertOf('no_credit');
  await mountWith(mount, page, [alert]);
  const item = page.getByTestId('ai-alert');
  await expect(item).toContainText(alert.title);
  await expect(item.getByRole('link', { name: 'Top up on OpenRouter' })).toHaveAttribute(
    'href',
    '/settings/ai',
  );
});

test('ModelGone_ShouldShowPickAModel', async ({ mount, page }) => {
  const alert = alertOf('model_gone');
  await mountWith(mount, page, [alert]);
  const item = page.getByTestId('ai-alert');
  await expect(item).toContainText(alert.title);
  await expect(item.getByRole('link', { name: 'Pick a model' })).toHaveAttribute(
    'href',
    '/settings/ai',
  );
});

test('Empty_ShouldShowNothing', async ({ mount, page }) => {
  await mountWith(mount, page, []);
  await expect(page.getByTestId('ai-alerts')).toBeAttached();
  await expect(page.getByTestId('ai-alert')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('AllAlerts_ShouldShowOneBannerEach', async ({ mount, page }) => {
  const alerts = aiGolden<AiAlertView[]>('alerts');
  await mountWith(mount, page, alerts);
  await expect(page.getByTestId('ai-alert')).toHaveCount(alerts.length);
});
