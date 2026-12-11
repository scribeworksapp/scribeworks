import { expect, test } from '@playwright/experimental-ct-react';
import { BtnSignalStory } from './BtnSignalStory';

test('disabled btn-signal cannot be activated', async ({ mount, page }) => {
  await mount(<BtnSignalStory />);
  const button = page.getByRole('button', { name: 'Turn on', disabled: true });
  await expect(button).toBeDisabled();
  await expect(button).toHaveCSS('cursor', 'not-allowed');
  await expect(button).toHaveCSS('opacity', '0.45');
  await expect(page.getByTestId('clicked')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`disabled btn-signal is dimmed in ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await mount(<BtnSignalStory />);
    const sample = page.getByTestId('btn-signal-sample');
    await expect(sample).toBeVisible();
    await expect(sample).toHaveScreenshot(`btn-signal-disabled-${scheme}.png`);
  });
}
