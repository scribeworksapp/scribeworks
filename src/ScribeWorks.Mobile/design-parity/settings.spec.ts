import { expect, test } from '@playwright/test';

// P6 and D10: Settings keeps today's order, and the first screen shows Server, Your account and the start of
// Transcription. Each header's box must sit wholly inside the phone and above the tab bar.
test('p6 first screen shows Server, Your account and Transcription', async ({ page }) => {
  await page.goto('/?screen=p6-settings-first-screen');
  const phone = page.getByTestId('phone');
  await expect(phone).toHaveAttribute('data-ready', 'yes');

  const frame = (await phone.boundingBox())!;
  const tabBar = (await page.getByTestId('tab-bar').boundingBox())!;
  for (const label of ['Server', 'Your account', 'Transcription']) {
    const box = await page
      .getByRole('heading', { name: label.toUpperCase(), exact: true })
      .boundingBox();
    expect(box, `${label} is drawn`).not.toBeNull();
    expect(box!.y, `${label} starts inside the phone`).toBeGreaterThanOrEqual(frame.y);
    expect(box!.y + box!.height, `${label} ends above the tab bar`).toBeLessThanOrEqual(tabBar.y);
    expect(box!.x + box!.width).toBeLessThanOrEqual(frame.x + frame.width);
  }
});
