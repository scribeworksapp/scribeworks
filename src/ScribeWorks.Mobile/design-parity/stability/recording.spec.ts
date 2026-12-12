import { expect, test, type Page } from '@playwright/test';
import { expectStableLayout } from '../stability';

const remaining = ['9', '59', '600', '3599', '3600'];
const progress = ['0', '0.05', '0.09', '0.1', '0.55', '0.99'];
const parts = ['0', '1', '9', '10', '11'];

// The kit compares height and x only. Something above or beside the watched ids can push them down, so compare y too.
async function expectSameY(page: Page, screen: string, values: string[], testIds: string[]) {
  // Each value is a page load and a retrying read: add room on top of what the kit's sweep set.
  test.setTimeout(test.info().timeout + 2 * values.length * 12_000);
  for (const [width, fontScale] of [
    [412, 1],
    [360, 1.3],
  ]) {
    const first = new Map<string, number>();
    for (const live of values) {
      await page.goto(`/?screen=${screen}&live=${live}&width=${width}&fontScale=${fontScale}`);
      await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
      for (const id of testIds) {
        const target = page.getByTestId(id).first();
        const y = async () => (await target.boundingBox())?.y ?? Number.NaN;
        const before = first.get(id);
        if (before === undefined) {
          // The first value: read until two reads in a row agree.
          let last = Number.NaN;
          await expect
            .poll(async () => {
              const now = await y();
              const same = now === last;
              last = now;
              return same;
            })
            .toBe(true);
          first.set(id, last);
        } else {
          await expect
            .poll(y, { message: `${id} y at live ${live}, ${width} dp, font scale ${fontScale}` })
            .toBeCloseTo(before, 0);
        }
      }
    }
  }
}

test('player controls stay put while time counts down', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-recording-player',
    values: remaining,
    watch: ['recording-player', 'recording-scrubber', 'player-elapsed'],
  });
  await expectSameY(page, 'stab-recording-player', remaining, [
    'recording-player',
    'recording-scrubber',
  ]);
  for (const [live, text] of [
    ['9', '-0:09'],
    ['3600', '-1:00:00'],
  ]) {
    await page.goto(`/?screen=stab-recording-player&live=${live}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('player-remaining')).toContainText(text);
  }
});

test('recording header keeps its height while processing', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-recording-header',
    values: progress,
    watch: ['recording-meta', 'state-pill-transcribing', 'recording-tabs'],
  });
  await expectSameY(page, 'stab-recording-header', progress, ['recording-tabs', 'status-line']);
  for (const [live, text] of [
    ['0.05', 'Transcribing 5%'],
    ['0.99', 'Transcribing 99%'],
  ]) {
    await page.goto(`/?screen=stab-recording-header&live=${live}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('state-pill-transcribing')).toContainText(text);
  }
});

test('status line keeps its height while a stage runs', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-recording-notices',
    values: progress,
    watch: ['status-line', 'recording-tabs'],
  });
  await expectSameY(page, 'stab-recording-notices', progress, ['recording-tabs', 'status-line']);
  for (const [live, text] of [
    ['0.05', 'Transcribing 5%'],
    ['0.99', 'Transcribing 99%'],
  ]) {
    await page.goto(`/?screen=stab-recording-notices&live=${live}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('status-line')).toContainText(text);
  }
});

test('summary progress keeps its height', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-recording-summary',
    values: parts,
    watch: ['summary-progress', 'summary-status', 'summary-status-bar'],
  });
  await expectSameY(page, 'stab-recording-summary', parts, ['summary-progress', 'summary-status']);
  for (const [live, text] of [
    ['1', 'part 2 of 12'],
    ['11', 'part 12 of 12'],
  ]) {
    await page.goto(`/?screen=stab-recording-summary&live=${live}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('summary-status')).toContainText(text);
  }
});
