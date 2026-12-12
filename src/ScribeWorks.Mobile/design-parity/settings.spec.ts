import { expect, test } from '@playwright/test';

// G1: the Settings first screen is the account card and the first of the group rows. The card and the first four group
// rows must sit wholly inside the phone and above the tab bar. X-parity owns this spec.
test('g1 first screen shows the account card and the first four groups', async ({ page }) => {
  await page.goto('/?screen=p6-settings-first-screen');
  const phone = page.getByTestId('phone');
  await expect(phone).toHaveAttribute('data-ready', 'yes');

  const frame = (await phone.boundingBox())!;
  const tabBar = (await page.getByTestId('tab-bar').boundingBox())!;
  const labels = [
    'Languages & transcription',
    'Speakers & voice',
    'Clean-up & summaries',
    'Recording',
  ];
  const targets = [
    { name: 'the account card', locator: page.getByTestId('settings-account-card') },
    ...labels.map((label) => ({
      name: label,
      locator: page.getByText(label, { exact: true }).first(),
    })),
  ];
  for (const { name, locator } of targets) {
    const box = await locator.boundingBox();
    expect(box, `${name} is drawn`).not.toBeNull();
    expect(box!.y, `${name} starts inside the phone`).toBeGreaterThanOrEqual(frame.y);
    expect(box!.y + box!.height, `${name} ends above the tab bar`).toBeLessThanOrEqual(tabBar.y);
    expect(box!.x + box!.width).toBeLessThanOrEqual(frame.x + frame.width);
  }
});

// A scenario's `params` reach the screen through the expo-router stub: GroupScreen opens the group named in them.
test('ScenarioParamsReachTheScreen', async ({ page }) => {
  await page.goto('/?screen=p6-settings-locked-sync');
  await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
  await expect(page.getByTestId('screen-settings-group')).toBeVisible();
  await expect(page.getByTestId('nav-bar').getByText('Processing & upload')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'UPLOAD & STORAGE', exact: true })).toBeVisible();

  await page.goto('/?screen=p10-settings-with-webhooks');
  await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
  await expect(page.getByRole('heading', { name: 'WEBHOOKS', exact: true })).toBeVisible();
});
