import { expect, test } from '@playwright/experimental-ct-react';
import { SecretPanelStory, type SecretPanelWindow } from './SecretPanelStory';

test('secret panel: shows only the hint', async ({ mount }) => {
  const component = await mount(<SecretPanelStory />);

  await expect(component.getByTestId('secret-hint')).toHaveText('whsec_••••3kPq');
  await expect(component).not.toContainText('whsec_MfKQ');
});

test('secret panel: Rotate keeps the old secret by default', async ({ mount, page }) => {
  const component = await mount(<SecretPanelStory />);

  await component.getByRole('button', { name: 'Rotate' }).click();
  await expect(
    page.getByRole('radio', { name: 'Keep the old one working for 24 hours' }),
  ).toBeChecked();
  await page.getByRole('button', { name: 'Rotate secret' }).click();

  await expect
    .poll(() => page.evaluate(() => (window as unknown as SecretPanelWindow).rotated.length))
    .toBe(1);
  expect(
    await page.evaluate(() => (window as unknown as SecretPanelWindow).rotated[0].secret),
  ).toBe('whsec_MfKQ9r1lN3Zx0vYc8pB2sH7tJ4eW6aGd');
  expect(await page.evaluate(() => (window as unknown as SecretPanelWindow).bodies)).toEqual([
    '{"keepOld":true}',
  ]);
});

test('secret panel: Stop the old one now sends keepOld false', async ({ mount, page }) => {
  const component = await mount(<SecretPanelStory />);

  await component.getByRole('button', { name: 'Rotate' }).click();
  await page.getByRole('radio', { name: 'Stop the old one now' }).check();
  await page.getByRole('button', { name: 'Rotate secret' }).click();

  await expect
    .poll(() => page.evaluate(() => (window as unknown as SecretPanelWindow).rotated.length))
    .toBe(1);
  expect(await page.evaluate(() => (window as unknown as SecretPanelWindow).bodies)).toEqual([
    '{"keepOld":false}',
  ]);
});

test('secret panel: Escape and Cancel close the dialog without rotating', async ({
  mount,
  page,
}) => {
  const component = await mount(<SecretPanelStory />);

  await component.getByRole('button', { name: 'Rotate' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await component.getByRole('button', { name: 'Rotate' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      (window as unknown as SecretPanelWindow).calls.filter((c) => c.startsWith('POST')),
    ),
  ).toEqual([]);
});

test('secret panel: says when the old secret stops', async ({ mount }) => {
  const component = await mount(<SecretPanelStory />);

  await expect(component.getByTestId('old-secret-stops')).toHaveText(
    'Old secret stops working 6 Dec 2026, 10:41:07 UTC',
  );
});

test('secret panel: says nothing about an old secret when there is none', async ({ mount }) => {
  const component = await mount(<SecretPanelStory withoutOldLabel />);

  await expect(component.getByTestId('old-secret-stops')).toHaveCount(0);
});

test('secret panel: a rotate that fails says so and shows no secret', async ({ mount, page }) => {
  const component = await mount(<SecretPanelStory failRotate />);

  await component.getByRole('button', { name: 'Rotate' }).click();
  await page.getByRole('button', { name: 'Rotate secret' }).click();

  await expect(page.getByRole('alert')).toContainText("Couldn't rotate the secret");
  await expect(component.getByTestId('secret-hint')).toHaveText('whsec_••••3kPq');
  expect(await page.evaluate(() => (window as unknown as SecretPanelWindow).rotated.length)).toBe(
    0,
  );
});

test('secret panel: links to how to verify', async ({ mount }) => {
  const component = await mount(<SecretPanelStory />);

  await expect(component.getByRole('link', { name: 'check the signature' })).toHaveAttribute(
    'href',
    '/settings/webhooks/verify',
  );
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W9 rotate the secret matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 700, height: 700 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<SecretPanelStory />);
    await component.getByRole('button', { name: 'Rotate' }).click();
    const dialog = page.getByRole('dialog', { name: 'Rotate the signing secret?' });
    await expect(dialog).toBeVisible();
    await expect(component).toHaveScreenshot(`w9-rotate-the-secret-${scheme}.png`);
  });
}
