import { expect, test } from '@playwright/experimental-ct-react';
import type { AiAlertView } from '../api/aiTypes';
import { aiGolden } from '../test-support/aiGolden';
import { AiAlertsBanner } from './AiAlertsBanner';

test('ai alerts placeholder: renders its root test id and the alerts', async ({ mount, page }) => {
  const alerts = aiGolden<AiAlertView[]>('alerts');
  await page.route('**/api/settings/ai/alerts', (route) => route.fulfill({ json: alerts }));
  await mount(<AiAlertsBanner />);
  await expect(page.getByTestId('ai-alerts')).toBeVisible();
  await expect(page.getByText(alerts[0].title)).toBeVisible();
});
