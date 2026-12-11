import { expect, test } from '@playwright/experimental-ct-react';
import { DialogIconStory } from './DialogIconStory';
import { DialogStory } from './DialogStory';

test('traps focus', async ({ mount, page }) => {
  const c = await mount(<DialogStory />);
  await c.getByRole('button', { name: 'Open' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename' });
  await expect(dialog).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeFocused();
});

test('closes on Escape and returns focus to the opener', async ({ mount, page }) => {
  const c = await mount(<DialogStory />);
  const opener = c.getByRole('button', { name: 'Open' });
  await opener.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('renders an optional title icon before the heading', async ({ mount, page }) => {
  await mount(<DialogIconStory />);
  const dialog = page.getByRole('dialog', { name: 'Create your voice profile' });
  await expect(dialog.getByRole('heading', { name: 'Create your voice profile' })).toBeVisible();
  await expect(dialog.locator('svg').first()).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`dialog title icon layout in ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await mount(<DialogIconStory />);
    await expect(page.getByRole('dialog')).toHaveScreenshot(`dialog-title-icon-${scheme}.png`);
  });
}

test('closes on a backdrop click but not a click inside', async ({ mount, page }) => {
  const c = await mount(<DialogStory />);
  await c.getByRole('button', { name: 'Open' }).click();
  await page.getByRole('heading', { name: 'Rename' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
