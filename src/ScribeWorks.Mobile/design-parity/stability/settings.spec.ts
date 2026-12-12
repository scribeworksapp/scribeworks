import { expect, test, type Page } from '@playwright/test';
import { defaultWidths, expectStableLayout } from '../stability';

// 1 is included: a model that has finished its last byte is the value that used to wrap the card.
const progress = ['0', '0.05', '0.09', '0.1', '0.55', '0.99', '1'];
const fontScales = [1, 1.15, 1.3];
const ready = { timeout: 30_000 };

// One test per font scale keeps each run short (a long single run lost its page part way, on this host).
const perScale = (title: string, run: (page: Page, fontScale: number) => Promise<void>) => {
  for (const fontScale of fontScales) {
    test(`${title} (font scale ${fontScale})`, async ({ page }) => run(page, fontScale));
  }
};

// A retrying check that the sweep reaches a value. The last is 0.99, not 1: LiveText holds an invisible copy of its widest
// text, which would satisfy a check for the widest at any value.
async function expectText(page: Page, screen: string, testId: string, texts: string[][]) {
  for (const [live, text] of texts) {
    await page.goto(`/?screen=${screen}&live=${live}`);
    await expect(page.getByTestId(testId).first()).toContainText(text);
  }
}

perScale('speech model card keeps its height while downloading', async (page, fontScale) => {
  const screen = 'stab-settings-speech-downloading';
  await expectStableLayout(page, {
    screen,
    values: progress,
    fontScales: [fontScale],
    watch: [
      'section-settings-transcription',
      'speech-model-row',
      'speech-model-progress',
      'speech-model-actions',
    ],
  });
  await expectText(page, screen, 'speech-model-row', [
    ['0.05', '18 of 375 MB'],
    ['0.99', '371 of 375 MB'],
  ]);
});

perScale('speakers model row keeps its height while downloading', async (page, fontScale) => {
  const screen = 'stab-settings-speakers-downloading';
  await expectStableLayout(page, {
    screen,
    values: progress,
    fontScales: [fontScale],
    watch: ['speaker-models-row', 'speaker-models-progress', 'speaker-models-cancel'],
  });
  await expectText(page, screen, 'speaker-models-row', [
    ['0.05', '1 of 34 MB'],
    ['0.99', '33 of 34 MB'],
  ]);
});

// The value text has its own id: with a short model name the title never wraps, so the row's own box proves little. The
// longest name in the catalog shares the line with the value and can wrap.
for (const [name, screen] of [
  ['done step', 'stab-settings-done-downloading'],
  ['done step with the longest model name', 'stab-settings-done-downloading-long-name'],
]) {
  perScale(`${name} keeps its height while the model downloads`, async (page, fontScale) => {
    await expectStableLayout(page, {
      screen,
      values: progress,
      fontScales: [fontScale],
      watch: ['done-model', 'done-model-value', 'done-model-progress', 'done-permissions'],
    });
    await expectText(page, screen, 'done-model', [
      ['0.05', 'Downloading 5%'],
      ['0.99', 'Downloading 99%'],
    ]);
  });
}

// The sheet's rows are radios without test ids, so the kit can't watch them: each keeps its y and height, at every width
// of the kit's sweep and each font scale, while the state text counts.
perScale(
  'speech model sheet rows keep their place while a model downloads',
  async (page, fontScale) => {
    const screen = 'stab-settings-sheet-downloading';
    const seen = new Map<string, string[]>();
    for (const live of progress) {
      await page.goto(`/?screen=${screen}&live=${live}&width=412&fontScale=${fontScale}`);
      await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes', ready);
      await expect(page.getByRole('radio').first()).toBeVisible();
      await page.waitForTimeout(400);
      for (const width of defaultWidths) {
        await page.getByTestId('phone').evaluate((el, w) => {
          (el as HTMLElement).style.width = `${w}px`;
        }, width);
        const rows = await page.getByRole('radio').all();
        for (const [i, row] of rows.entries()) {
          const box = (await row.boundingBox())!;
          const key = `row ${i} at ${width} dp`;
          seen.set(key, [
            ...(seen.get(key) ?? []),
            `${live}=${box.y.toFixed(1)}/${box.height.toFixed(1)}`,
          ]);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(0);
    for (const [key, boxes] of seen) {
      expect(new Set(boxes.map((b) => b.split('=')[1])).size, `${key}: ${boxes.join(' ')}`).toBe(1);
    }
    await page.goto(`/?screen=${screen}&live=0.05`);
    await expect(page.getByRole('radio').filter({ hasText: 'Downloading' })).toHaveCount(1);
  },
);
