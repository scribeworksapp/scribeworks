import { expect, test, type Page } from '@playwright/test';
import { expectStableLayout } from '../stability';

const fontScales = [1, 1.15, 1.3];

// One test per font scale keeps each run short (a long single run lost its page part way, on this host).
const perScale = (title: string, run: (page: Page, fontScale: number) => Promise<void>) => {
  for (const fontScale of fontScales) {
    test(`${title} (font scale ${fontScale})`, async ({ page }) => run(page, fontScale));
  }
};

// A check that the sweep reaches each state: the text only that state shows, in the test id.
async function expectText(page: Page, screen: string, testId: string, texts: string[][]) {
  for (const [live, text] of texts) {
    await page.goto(`/?screen=${screen}&live=${live}`);
    await expect(page.getByTestId(testId).first()).toContainText(text, { timeout: 10_000 });
  }
}

const statusStates = [
  'queued',
  'model',
  'diarizing:0',
  'diarizing:0.4',
  'transcribing:0.09',
  'transcribing:0.4',
  'transcribing:1',
  'paused_battery:0.4',
  'paused_hot:0.4',
  'transcribed:1',
  'uploading:0',
  'uploading:0.4',
  'waiting_network:0',
  'waiting_approval:0',
];

// The status line draws a bar in some of these and none in others: it keeps one height, and the first line of the
// transcript under it stays where it is. (Done uploading, the line goes away: a whole block, not swept.)
perScale('status line keeps its height through a whole run', async (page, fontScale) => {
  const screen = 'stab-states-recording-status';
  await expectStableLayout(page, {
    screen,
    values: statusStates,
    fontScales: [fontScale],
    watch: ['recording-tabs', 'status-line', 'transcript-line-0'],
  });
  await expectText(page, screen, 'status-line', [
    ['queued', 'Queued'],
    ['model', 'Waiting for the speech model'],
    ['diarizing:0.4', 'Finding speakers 40%'],
    ['transcribing:0.09', 'Transcribing 9%'],
    ['paused_battery:0.4', 'Paused · battery'],
    ['paused_hot:0.4', 'Paused · phone hot'],
    ['transcribed:1', 'Transcribed'],
    ['uploading:0.4', 'Uploading 40%'],
    ['waiting_network:0', 'Waiting for Wi-Fi'],
    ['waiting_approval:0', 'Waiting for approval'],
  ]);
  // The bar is there in some states and not in others, so the sweep crosses both.
  for (const [live, bars] of [
    ['queued', 0],
    ['transcribing:0.4', 1],
    ['paused_hot:0.4', 1],
    ['uploading:0', 0],
    ['uploading:0.4', 1],
  ] as const) {
    await page.goto(`/?screen=${screen}&live=${live}`);
    await expect(page.getByTestId('status-line')).toBeVisible();
    await expect(page.getByTestId('status-line-bar')).toHaveCount(bars);
  }
});

const serverStates = ['server:queued', 'server:running', 'server:running:0', 'server:running:40'];

perScale('server speakers line keeps its height', async (page, fontScale) => {
  const screen = 'stab-states-recording-followup';
  await expectStableLayout(page, {
    screen,
    values: serverStates,
    fontScales: [fontScale],
    watch: ['recording-tabs', 'status-line', 'transcript-line-0'],
  });
  await expectText(page, screen, 'status-line', [
    ['server:queued', 'Finding speakers · on your server'],
    ['server:running:40', 'on your server · 40%'],
  ]);
});

const cleanupStates = [
  'cleanup:queued',
  'cleanup:running:0',
  'cleanup:running:40',
  'cleanup:running:99',
];

perScale('clean-up line keeps its height', async (page, fontScale) => {
  const screen = 'stab-states-recording-followup';
  await expectStableLayout(page, {
    screen,
    values: cleanupStates,
    fontScales: [fontScale],
    watch: ['recording-tabs', 'status-line', 'speakers-transcript'],
  });
  await expectText(page, screen, 'status-line', [
    ['cleanup:queued', 'Waiting to clean up'],
    ['cleanup:running:40', 'Cleaning up 40%'],
  ]);
});

perScale('phone speakers line keeps its height while it finds them', async (page, fontScale) => {
  const screen = 'stab-states-recording-phone-retry';
  await expectStableLayout(page, {
    screen,
    values: ['0', '0.09', '0.4', '1'],
    fontScales: [fontScale],
    watch: ['recording-tabs', 'status-line', 'notice-banner', 'transcript-line-0'],
  });
  await expectText(page, screen, 'status-line', [['0.09', 'Finding speakers 9% · on this phone']]);
});

const summaryStates = ['0:1', '1:1', '0:12', '1:12', '9:12', '11:12'];

perScale('summary progress keeps its height with and without a bar', async (page, fontScale) => {
  const screen = 'stab-states-recording-summary';
  await expectStableLayout(page, {
    screen,
    values: summaryStates,
    fontScales: [fontScale],
    watch: ['summary-progress', 'summary-status'],
  });
  await expectText(page, screen, 'summary-status', [
    ['1:1', 'Summarising'],
    ['9:12', 'part 10 of 12'],
  ]);
  for (const [live, bars] of [
    ['1:1', 0],
    ['9:12', 1],
  ] as const) {
    await page.goto(`/?screen=${screen}&live=${live}`);
    await expect(page.getByTestId('summary-status')).toBeVisible();
    await expect(page.getByTestId('summary-status-bar')).toHaveCount(bars);
  }
});

const cleanupViews = [
  'ready',
  'kept-raw',
  'partial',
  'not-set-up',
  'none',
  'off',
  'failed',
  'running',
  'queued',
  'vocabulary-changed',
];

perScale('tab row keeps its tabs while the clean-up label changes', async (page, fontScale) => {
  const screen = 'stab-states-recording-cleanup-label';
  await expectStableLayout(page, {
    screen,
    values: cleanupViews,
    fontScales: [fontScale],
    watch: ['recording-tabs', 'recording-tab-summary', 'recording-tab-transcript'],
  });
  await expectText(page, screen, 'cleanup-pill', [
    ['ready', 'Cleaned · Light'],
    ['kept-raw', '3 lines kept as heard'],
    ['partial', 'Cleaned 4 of 5 parts'],
    ['not-set-up', 'Not set up'],
  ]);
});

const headerStates = [
  'copying:0.4',
  'queued',
  'model',
  'diarizing:0.4',
  'transcribing:0.4',
  'transcribing:1',
  'paused_battery:0.4',
  'paused_hot:0.4',
  'transcribed:1',
  'uploading:0.4',
  'waiting_network:0',
  'waiting_approval:0',
  'failed:0',
  'uploaded:1',
];

perScale('page header keeps its height from copying to uploaded', async (page, fontScale) => {
  const screen = 'stab-states-recording-header';
  await expectStableLayout(page, {
    screen,
    values: headerStates,
    fontScales: [fontScale],
    // The status line under the tabs comes and goes (a whole block); the tab row above it must not move.
    watch: ['recording-meta', 'recording-tabs'],
  });
  await expectText(page, screen, 'recording-meta', [
    ['copying:0.4', 'Copying 40%'],
    ['paused_battery:0.4', 'Paused · battery'],
    ['waiting_approval:0', 'Waiting for approval'],
    ['uploaded:1', 'Synced'],
  ]);
});

perScale('page keeps its header from preview to loaded', async (page, fontScale) => {
  const screen = 'stab-states-recording-preview';
  await expectStableLayout(page, {
    screen,
    values: ['preview', 'loaded'],
    fontScales: [fontScale],
    watch: ['recording-meta', 'recording-tabs'],
  });
  await page.goto(`/?screen=${screen}&live=preview`);
  await expect(page.getByTestId('transcript-placeholders')).toBeVisible();
  await page.goto(`/?screen=${screen}&live=loaded`);
  await expect(page.getByTestId('transcript-line-0')).toBeVisible();
});

// 21 banners, one under the other, each with a line below it (see the scenario).
const bannerIds = Array.from({ length: 21 }, (_, i) => [`banner-${i}`, `below-banner-${i}`]).flat();

test('banners keep their height while their button is busy', async ({ page }) => {
  const screen = 'stab-states-recording-banners';
  await expectStableLayout(page, {
    screen,
    values: ['idle', 'busy'],
    watch: bannerIds,
  });
  await page.goto(`/?screen=${screen}&live=busy`);
  // A busy button ignores presses, so it is disabled.
  await expect(page.getByTestId('banner-0').getByRole('button', { name: 'Retry' })).toBeDisabled();
  await page.goto(`/?screen=${screen}&live=idle`);
  await expect(page.getByTestId('banner-0').getByRole('button', { name: 'Retry' })).toBeEnabled();
});

test('banners keep their height with +N behind them', async ({ page }) => {
  const screen = 'stab-states-recording-banners';
  await expectStableLayout(page, {
    screen,
    values: ['idle', 'more'],
    watch: bannerIds,
  });
  await page.goto(`/?screen=${screen}&live=more`);
  await expect(page.getByTestId('banner-0').getByRole('button', { name: '2 more' })).toBeVisible();
});

const stepStates = [
  'queued:0:running',
  'diarizing:0:running',
  'diarizing:0.4:running',
  'transcribing:0:done',
  'transcribing:0.4:done',
  'transcribing:1:done',
  'transcribing:0:running:model',
  'paused_battery:0.4:done',
  'paused_hot:0.4:done',
  'transcribed:1:done',
  'uploading:0:done',
  'uploading:0.4:done',
  'waiting_network:1:done',
  'waiting_approval:1:done',
];
// The phone giving up on speakers swaps the speakers step's title and detail for long ones, which wrap from 1.15 up; a
// reserved line would leave a gap under the running step, so those two are swept at font scale 1 only.
const stepGivenUp = ['transcribing:0.4:failed', 'transcribing:0.4:skipped'];

perScale('processing steps keep their height through every stage', async (page, fontScale) => {
  const screen = 'stab-states-recording-steps';
  await expectStableLayout(page, {
    screen,
    values: fontScale === 1 ? [...stepStates, ...stepGivenUp] : stepStates,
    fontScales: [fontScale],
    watch: ['processing-steps', 'step-speakers', 'step-transcribe', 'step-upload'],
  });
  await expectText(page, screen, 'processing-steps', [
    ['queued:0:running', 'Starts first'],
    ['diarizing:0.4:running', '40%'],
    ['transcribing:0.4:done', 'Found 3 speakers'],
    ['transcribing:0.4:failed', "This phone couldn't find the speakers"],
    ['transcribing:0.4:skipped', 'Not finding speakers on this phone'],
    ['transcribing:0:running:model', 'Waiting for the speech model'],
    ['transcribed:1:done', 'Done'],
  ]);
});

// One speaker draws no chips, so 1 is a whole block (the chips) coming or going, not swept. From 2 up the chips wrap onto
// more rows as there are more of them, so the Found line and the lines under them move down with that (movesInY).
perScale('phone speakers panel keeps its layout with more speakers', async (page, fontScale) => {
  const screen = 'stab-states-recording-panel';
  await expectStableLayout(page, {
    screen,
    values: ['2', '3', '4'],
    fontScales: [fontScale],
    watch: ['recording-tabs', 'phone-speakers-panel', 'change-people', 'speaker-line-0'],
    movesInY: ['change-people', 'speaker-line-0'],
  });
  await expectText(page, screen, 'phone-speakers-panel', [
    ['2', 'Found on this phone · 2 people'],
    ['4', 'Found on this phone · 4 people'],
  ]);
});

perScale('people sheet keeps its height while it saves', async (page, fontScale) => {
  const screen = 'stab-states-recording-people';
  await expectStableLayout(page, {
    screen,
    values: ['idle', 'saving'],
    fontScales: [fontScale],
    watch: ['people-sheet'],
  });
  await page.goto(`/?screen=${screen}&live=saving`);
  await expect(page.getByRole('button', { name: 'Finding speakers…' })).toBeVisible();
});

perScale('mode sheet keeps its height while it saves', async (page, fontScale) => {
  const screen = 'stab-states-recording-mode';
  await expectStableLayout(page, {
    screen,
    values: ['idle', 'saving'],
    fontScales: [fontScale],
    watch: ['cleanup-mode-sheet-handle'],
  });
  await page.goto(`/?screen=${screen}&live=saving`);
  await expect(page.getByTestId('cleanup-mode-sheet-handle')).toBeVisible();
});

// One page visit, in the order a person sees it: the first line of the transcript is measured at every step, the status
// line is read next to it. The page is loaded once; the steps change the fake repo and the fake server in place.
// `change` is what the repo is given; `speakers` is what the server then says. Changing audioUploaded makes the page read
// the server's speakers again at once.
const stepsOfAVisit = [
  {
    name: 'transcribing',
    change: { stage: 'transcribing', progress: 0.4 },
    text: 'Transcribing 40%',
  },
  { name: 'uploading', change: { stage: 'uploading', progress: 0.5 }, text: 'Uploading 50%' },
  {
    name: 'uploaded',
    change: { stage: 'uploaded', progress: 1, serverId: 'server-1', audioUploaded: true },
    text: 'Uploaded · on your server',
  },
  {
    name: 'finding speakers',
    change: { audioUploaded: false },
    speakers: 'running',
    text: 'Finding speakers · on your server · 40%',
  },
  { name: 'speakers done', speakers: 'done', text: 'Uploaded · on your server' },
] as { name: string; change?: object; speakers?: string; text: string }[];

const firstLineY = (page: Page) =>
  page.evaluate(() => {
    const el =
      document.querySelector('[data-testid="speakers-transcript"]') ??
      document.querySelector('[data-testid="transcript-line-0"]');
    return el ? Math.round(el.getBoundingClientRect().top * 100) / 100 : null;
  });

for (const fontScale of fontScales) {
  test(`status line stays through one visit (font scale ${fontScale})`, async ({ page }) => {
    await page.goto(
      `/?screen=stab-states-recording-visit&live=transcribing&fontScale=${fontScale}`,
    );
    const line = page.getByTestId('status-line');
    await expect(line).toContainText('Transcribing 40%', { timeout: 10_000 });
    await page.waitForTimeout(500);
    const first = await line.boundingBox();
    const y0 = await firstLineY(page);
    expect(y0).not.toBeNull();
    for (const step of stepsOfAVisit) {
      await page.evaluate((s) => {
        const visit = (
          window as unknown as {
            visit: { repo: { update(id: string, change: object): unknown }; speakers: string };
          }
        ).visit;
        if (s.speakers) visit.speakers = s.speakers;
        if (s.change) void visit.repo.update('r1', s.change);
      }, step);
      await expect(line).toContainText(step.text, { timeout: 10_000 });
      await page.waitForTimeout(500);
      const box = await line.boundingBox();
      expect(box?.height, `${step.name}: line height`).toBe(first?.height);
      expect(box?.y, `${step.name}: line y`).toBe(first?.y);
      expect(await firstLineY(page), `${step.name}: first line`).toBe(y0);
    }
    // The server then fails to find the speakers: the banner takes the line's row.
    await page.evaluate(() => {
      const visit = (
        window as unknown as {
          visit: { repo: { update(id: string, change: object): unknown }; speakers: string };
        }
      ).visit;
      visit.speakers = 'failed';
      void visit.repo.update('r1', { audioUploaded: true });
    });
    await expect(page.getByTestId('notice-banner')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    await expect(line).toHaveCount(0);
    // The line grows by 1 dp at scale 1.3 and the banner does not.
    expect(
      Math.abs((await firstLineY(page))! - y0!),
      'speakers failed: first line',
    ).toBeLessThanOrEqual(1);
  });
}

test('a recording that is already uploaded opens with no status line', async ({ page }) => {
  await page.goto('/?screen=stab-states-recording-visit&live=uploaded');
  await expect(page.getByTestId('recording-tabs')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1000);
  await expect(page.getByTestId('status-line')).toHaveCount(0);
});
