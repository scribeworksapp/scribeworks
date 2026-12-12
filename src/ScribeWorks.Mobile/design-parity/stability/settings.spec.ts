import { expect, test, type Page } from '@playwright/test';
import { expectStableLayout } from '../stability';

const progress = ['0', '0.05', '0.09', '0.1', '0.55', '0.99'];
const sizes = [
  { width: 412, fontScale: 1 },
  { width: 360, fontScale: 1.3 },
  { width: 360, fontScale: 1 },
  { width: 412, fontScale: 1.3 },
];

// The kit compares height and x only: also compare the y of what sits under the changing text.
async function expectSameY(page: Page, screen: string, ids: string[]) {
  for (const { width, fontScale } of sizes) {
    const seen = new Map<string, Set<string>>(ids.map((id) => [id, new Set()]));
    for (const live of progress) {
      await page.goto(`/?screen=${screen}&live=${live}&width=${width}&fontScale=${fontScale}`);
      await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes', {
        timeout: 20_000,
      });
      for (const id of ids) {
        const box = await page.getByTestId(id).first().boundingBox();
        expect(box, `${id} is drawn at ${live}`).not.toBeNull();
        seen.get(id)!.add(box!.y.toFixed(1));
      }
      await page.waitForTimeout(300);
      for (const id of ids) {
        const box = await page.getByTestId(id).first().boundingBox();
        seen.get(id)!.add(box!.y.toFixed(1));
      }
    }
    for (const [id, ys] of seen) {
      expect(ys.size, `y of ${id} at ${width} dp, scale ${fontScale}: ${[...ys].join(', ')}`).toBe(
        1,
      );
    }
  }
}

test('speech model card keeps its height while downloading', async ({ page }) => {
  test.setTimeout(900_000);
  await expectStableLayout(page, {
    screen: 'stab-settings-speech-downloading',
    values: progress,
    watch: [
      'section-settings-transcription',
      'speech-model-row',
      'speech-model-progress',
      'speech-model-actions',
    ],
  });
  await expectSameY(page, 'stab-settings-speech-downloading', [
    'section-settings-transcription',
    'speech-model-progress',
    'speech-model-actions',
  ]);
  for (const [live, text] of [
    ['0.05', '18 of 375 MB'],
    ['0.99', '371 of 375 MB'],
  ]) {
    await page.goto(`/?screen=stab-settings-speech-downloading&live=${live}`);
    await expect(page.getByTestId('speech-model-row')).toContainText(text);
  }
});
