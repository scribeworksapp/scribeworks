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
        // A sheet is a Modal, which react-native-web mounts on the page body and sizes to the page: for P11 and SCR-4's
        // P13 the page is the phone's size and the page is shot.
        const sheet =
          name === 'p11-name-speaker' ||
          name === 'p13-write-as' ||
          name === 'p12-recording-menu' ||
          name === 'p4-change-people' ||
          name === 'scr14-p2-consent-sheet';
        if (sheet) await page.setViewportSize({ width: 322, height: 694 });
        await page.goto(`/?screen=${name}`);
        const phone = page.getByTestId('phone');
        await expect(phone).toHaveAttribute('data-ready', 'yes');
        if (sheet) {
          if (name === 'p11-name-speaker') {
            await page.getByRole('button', { name: 'Name Speaker 4' }).click();
            await expect(page.getByText('Who is Speaker 4?')).toBeVisible();
          } else if (name === 'p13-write-as') {
            await expect(page.getByText('Always write as')).toBeVisible();
          } else if (name === 'scr14-p2-consent-sheet') {
            await expect(page.getByText('Create your voice profile').first()).toBeVisible();
          } else if (name === 'p4-change-people') {
            await expect(page.getByText('Runs on this phone')).toBeVisible();
          } else {
            await expect(page.getByText('Delete recording')).toBeVisible();
          }
          await expect(page).toHaveScreenshot(`${name}-${scheme}.png`);
        } else {
          await expect(phone).toHaveScreenshot(`${name}-${scheme}.png`);
        }
      });
    }
  }
});

for (const [name, title] of Object.entries(webhookTitles)) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${title} ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      // The ⋯ sheet of P11 is a Modal on the page body, so its Delete row is only inside the shot when the page is the
      // phone's size and the page is shot.
      await page.setViewportSize({ width: 322, height: 694 });
      await page.goto(`/?screen=${name}`);
      const phone = page.getByTestId('phone');
      await expect(phone).toHaveAttribute('data-ready', 'yes');

      await expect(name === 'p11-keep-one-recording-out' ? page : phone).toHaveScreenshot(
        `${name}-${scheme}.png`,
      );
    });
  }
}
