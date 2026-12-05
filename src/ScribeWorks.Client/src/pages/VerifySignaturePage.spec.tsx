import { expect, test } from '@playwright/experimental-ct-react';
import { VerifySignaturePageStory } from './VerifySignaturePageStory';

test('verify: shows the five steps and the Node example', async ({ mount, page }) => {
  const component = await mount(<VerifySignaturePageStory />, {
    hooksConfig: { route: '/settings/webhooks/verify' },
  });

  await expect(
    component.getByRole('heading', { name: 'Check that a delivery came from your server' }),
  ).toBeVisible();
  await expect(component).toContainText(
    `came from ${await page.evaluate(() => location.host)} and`,
  );
  await expect(component.getByTestId('verify-steps').getByRole('listitem')).toHaveCount(5);
  await expect(component).toContainText('standardwebhooks');
  await expect(component.getByRole('tab', { name: 'Node' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByTestId('verify-code')).toContainText('crypto.timingSafeEqual');
});

test('verify: the tabs switch to Python and C#', async ({ mount }) => {
  const component = await mount(<VerifySignaturePageStory />, {
    hooksConfig: { route: '/settings/webhooks/verify' },
  });
  const code = component.getByTestId('verify-code');

  await component.getByRole('tab', { name: 'Python' }).click();
  await expect(code).toContainText('from standardwebhooks import Webhook');
  await component.getByRole('tab', { name: 'C#' }).click();
  await expect(code).toContainText('CryptographicOperations.FixedTimeEquals');
  await expect(code).toContainText('HMACSHA256');
  await expect(component.getByRole('button', { name: 'Copy' })).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W12 how to check a signature matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1392, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<VerifySignaturePageStory />, {
      hooksConfig: { route: '/settings/webhooks/verify' },
    });
    await expect(component.getByTestId('verify-code')).toBeVisible();
    await expect(component).toHaveScreenshot(`w12-how-to-check-a-signature-${scheme}.png`);
  });
}
