import { expect, test } from '@playwright/test';
import { screenNames, webhookTitles } from './screenNames';

// Phone screens rendered through react-native-web, with the C6 core fakes seeded from the mock-ups (decision D26).
// Compare each baseline with design/scr-2-v1/png/phone-<id>-*-{light,dark}.png.
test.describe('design parity', () => {
  test('harness renders a screen with core fakes', async ({ page }) => {
    await page.goto('/?screen=p5-sources');

    await expect(page.getByTestId('screen-p5-sources')).toBeVisible();
    await expect(page.getByText('Phone microphone', { exact: true })).toBeVisible();
  });

  for (const name of screenNames.filter((n) => !(n in webhookTitles))) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`phone screens in light and dark: ${name} ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`/?screen=${name}`);
        const phone = page.getByTestId('phone');
        await expect(phone).toHaveAttribute('data-ready', 'yes');

        await expect(phone).toHaveScreenshot(`${name}-${scheme}.png`);
      });
    }
  }
});

for (const [name, title] of Object.entries(webhookTitles)) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${title} ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`/?screen=${name}`);
      const phone = page.getByTestId('phone');
      await expect(phone).toHaveAttribute('data-ready', 'yes');

      await expect(phone).toHaveScreenshot(`${name}-${scheme}.png`);
    });
  }
}
