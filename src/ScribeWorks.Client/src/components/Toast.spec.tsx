import { expect, test } from '@playwright/experimental-ct-react';
import { ToastStory } from './ToastStory';

test('announces politely', async ({ mount, page }) => {
  const c = await mount(<ToastStory />);
  const region = page.locator('[aria-live="polite"]');
  await expect(region).toHaveAttribute('role', 'status');
  await expect(region).toBeEmpty();
  await c.getByRole('button', { name: 'First' }).click();
  await expect(region).toContainText('Moved');
});

test('runs its action', async ({ mount, page }) => {
  const c = await mount(<ToastStory />);
  await c.getByRole('button', { name: 'First' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(c.getByLabel('undone')).toHaveText('1');
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
});

test('a second toast replaces the first', async ({ mount, page }) => {
  const c = await mount(<ToastStory />);
  await c.getByRole('button', { name: 'First' }).click();
  await c.getByRole('button', { name: 'Second' }).click();
  const region = page.locator('[aria-live="polite"]');
  await expect(region).toContainText('Second one');
  await expect(region).not.toContainText('Moved');
  await expect(region).toBeEmpty(); // auto-dismisses after durationMs
});
