import { expect, test, type Page } from '@playwright/test';
import { scenarios } from './scenarios';
import { screenNames, webhookTitles } from './screenNames';

// Phone screens rendered through react-native-web, with the C6 core fakes seeded from the mock-ups (decision D26).
// The frame is 412 x 892 dp at 2x (D14). A sheet is mounted on the page body, so a scenario with `sheet` is shot as the
// whole page, which is the phone's size.
async function shoot(page: Page, name: (typeof screenNames)[number], scheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto(`/?screen=${name}`);
  const phone = page.getByTestId('phone');
  await expect(phone).toHaveAttribute('data-ready', 'yes');
  const { sheet } = scenarios[name];
  if (sheet) {
    await sheet.open?.(page);
    await expect(page.getByText(sheet.ready).first()).toBeVisible();
    await expect(page).toHaveScreenshot(`${name}-${scheme}.png`);
  } else {
    await expect(phone).toHaveScreenshot(`${name}-${scheme}.png`);
  }
}

test.describe('design parity', () => {
  test('screenNames are unique', () => {
    expect(new Set(screenNames).size).toBe(screenNames.length);
  });

  test('harness renders a screen with core fakes', async ({ page }) => {
    await page.goto('/?screen=p5-sources');

    await expect(page.getByTestId('screen-p5-sources')).toBeVisible();
    await expect(page.getByText('Phone microphone', { exact: true })).toBeVisible();
  });

  for (const name of screenNames.filter((n) => !(n in webhookTitles))) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`phone screens in light and dark: ${name} ${scheme}`, async ({ page }) => {
        await shoot(page, name, scheme);
      });
    }
  }
});

for (const [name, title] of Object.entries(webhookTitles)) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${title} ${scheme}`, async ({ page }) => {
      await shoot(page, name as (typeof screenNames)[number], scheme);
    });
  }
}
