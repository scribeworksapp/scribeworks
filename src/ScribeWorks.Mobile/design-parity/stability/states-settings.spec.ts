import { expect, test, type Page } from '@playwright/test';
import { defaultWidths, expectStableLayout } from '../stability';

// The states a model can be in while someone looks at the screen, in the order a download goes through them (and failed).
const states = ['missing', 'downloading:0.3', 'downloading:0.99', 'failed', 'ready'];
const fontScales = [1, 1.15, 1.3];
const ready = { timeout: 30_000 };

const perScale = (title: string, run: (page: Page, fontScale: number) => Promise<void>) => {
  for (const fontScale of fontScales) {
    test(`${title} (font scale ${fontScale})`, async ({ page }) => run(page, fontScale));
  }
};

// A retrying check that the sweep reaches each state: a text only that state shows.
async function expectReaches(
  page: Page,
  screen: string,
  testId: string,
  texts: [string, string][],
) {
  for (const [live, text] of texts) {
    await page.goto(`/?screen=${screen}&live=${live}`);
    await expect(page.getByTestId(testId).first()).toContainText(text);
  }
}

// The model card and what is under it, for each of the card's states.
for (const [name, screen, size, kind] of [
  ['Whisper small', 'stab-states-settings-model-card', '375 MB', 'many languages'],
  ['a one-language model', 'stab-states-settings-model-card-thai', '157 MB', 'Thai only'],
] as const) {
  perScale(
    `speech model card of ${name} keeps its height in every state`,
    async (page, fontScale) => {
      await expectStableLayout(page, {
        screen,
        values: states,
        fontScales: [fontScale],
        watch: [
          'section-settings-transcription',
          'speech-model-row',
          'speech-model-actions',
          'section-settings-vocabulary',
        ],
      });
      await expectReaches(page, screen, 'speech-model-row', [
        ['missing', 'Not downloaded'],
        ['downloading:0.3', 'Downloading'],
        ['failed', 'Download failed'],
        ['ready', 'Ready'],
      ]);
      // The grey line is the same in three states: it holds the size and what the model covers, not a state word.
      await expect(page.getByTestId('speech-model-row')).toContainText(`${size} · ${kind}`);
    },
  );
}

perScale('speaker models row keeps its height in every state', async (page, fontScale) => {
  const screen = 'stab-states-settings-speakers';
  await expectStableLayout(page, {
    screen,
    values: states,
    fontScales: [fontScale],
    watch: ['speaker-models-row', 'section-settings-speakers'],
  });
  await expectReaches(page, screen, 'speaker-models-row', [
    ['missing', 'Not downloaded'],
    ['downloading:0.3', '10 of 34 MB'],
    ['failed', 'Download failed'],
    ['ready', 'Ready'],
  ]);
});

for (const [name, screen] of [
  ['done step', 'stab-states-settings-done'],
  ['done step with the longest model name', 'stab-states-settings-done-long-name'],
] as const) {
  perScale(`${name} keeps its lines in place in every state`, async (page, fontScale) => {
    await expectStableLayout(page, {
      screen,
      values: states,
      fontScales: [fontScale],
      watch: ['done-model', 'done-model-value', 'done-permissions', 'done-upload'],
    });
    await expectReaches(page, screen, 'done-model-value', [
      ['missing', 'Not downloaded'],
      ['downloading:0.3', 'Downloading 30%'],
      ['failed', 'Download failed'],
      ['ready', 'Ready'],
    ]);
  });
}

// The radios have no test ids, so each keeps its y and height, at every width of the kit's sweep, while the state changes.
async function expectRadiosKeepPlace(
  page: Page,
  screen: string,
  fontScale: number,
  below?: string,
) {
  const seen = new Map<string, string[]>();
  for (const live of states) {
    await page.goto(`/?screen=${screen}&live=${live}&width=412&fontScale=${fontScale}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes', ready);
    await expect(page.getByRole('radio').first()).toBeVisible();
    await page.waitForTimeout(400);
    for (const width of defaultWidths) {
      await page.getByTestId('phone').evaluate((el, w) => {
        (el as HTMLElement).style.width = `${w}px`;
      }, width);
      await page.waitForTimeout(30);
      const rows = await page.getByRole('radio').all();
      for (const [i, row] of rows.entries()) {
        const box = (await row.boundingBox())!;
        const key = `row ${i} at ${width} dp`;
        seen.set(key, [
          ...(seen.get(key) ?? []),
          `${live}=${box.y.toFixed(1)}/${box.height.toFixed(1)}`,
        ]);
      }
      if (below) {
        const box = (await page.getByText(below).first().boundingBox())!;
        const key = `"${below}" at ${width} dp`;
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
}

for (const [name, screen] of [
  ['sheet', 'stab-states-settings-sheet'],
  ['sheet with a one-language model', 'stab-states-settings-sheet-thai'],
] as const) {
  perScale(`speech model ${name} rows keep their place in every state`, async (page, fontScale) => {
    await expectRadiosKeepPlace(page, screen, fontScale, 'A change applies to recordings');
    // Each row holds an invisible copy of the longest state text ("Download failed"), so a state is proven by the texts
    // the other rows show: only the selected row stops saying "Not downloaded" when it is failed, ready or downloading.
    const rows = page.getByRole('radio');
    for (const live of ['failed', 'downloading:0.3']) {
      await page.goto(`/?screen=${screen}&live=${live}`);
      await expect(rows.first()).toBeVisible();
      const total = await rows.count();
      await expect(rows.filter({ hasText: 'Not downloaded' })).toHaveCount(total - 1);
    }
    await page.goto(`/?screen=${screen}&live=ready`);
    await expect(rows.filter({ hasText: 'On this phone' })).toHaveCount(1);
  });
}

perScale('wizard model list keeps its place in every state', async (page, fontScale) => {
  const screen = 'stab-states-settings-step';
  await expectRadiosKeepPlace(page, screen, fontScale);
  await page.goto(`/?screen=${screen}&live=missing`);
  await expect(page.getByText('Download now').first()).toBeVisible();
});

perScale('suggestion row keeps its height in every state', async (page, fontScale) => {
  const screen = 'stab-states-settings-suggestion';
  await expectStableLayout(page, {
    screen,
    values: states,
    fontScales: [fontScale],
    watch: ['section-settings-transcription', 'section-settings-vocabulary'],
  });
  await page.goto(`/?screen=${screen}&live=ready`);
  await expect(page.getByText('Suggested for Thai').first()).toBeVisible();
});

// The bar sits in the gap between the row's text and the buttons: clear of the text above (4 dp) and the button below (6 dp).
perScale('download bar keeps clear of the text and the button', async (page, fontScale) => {
  for (const [screen, text, below] of [
    [
      'stab-states-settings-model-card',
      /of 375 MB/,
      page.getByRole('button', { name: 'Downloading…' }),
    ],
    ['stab-states-settings-speakers', /of 34 MB/, null],
  ] as const) {
    for (const width of [360, 412]) {
      await page.goto(
        `/?screen=${screen}&live=downloading:0.3&width=${width}&fontScale=${fontScale}`,
      );
      await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes', ready);
      await page.waitForTimeout(500);
      const id = screen.endsWith('speakers') ? 'speaker-models-progress' : 'speech-model-progress';
      const bar = (await page.getByTestId(id).boundingBox())!;
      const words = (await page.getByText(text).first().boundingBox())!;
      expect(
        bar.y - (words.y + words.height),
        `${screen} bar under the text at ${width} dp`,
      ).toBeGreaterThanOrEqual(4);
      if (below) {
        const button = (await below.boundingBox())!;
        expect(
          button.y - (bar.y + bar.height),
          `${screen} bar over the button at ${width} dp`,
        ).toBeGreaterThanOrEqual(6);
      }
    }
  }
});
