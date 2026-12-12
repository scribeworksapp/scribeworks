import { expect, test } from '@playwright/test';
import { expectStableLayout } from '../stability';
import { chipRunStates, chipStates, recordStates } from './states-record';

const watch = [
  'record-status-row',
  'record-clock',
  'record-meter',
  'record-source',
  'record-controls',
  'record-main',
];
const widths = [360, 412];
const fontScales = [1, 1.3];

// Every block of the Record screen keeps its place from READY to RECORDING, PAUSED, resumed and saving.
test('stab-states-record-plain: nothing moves between states', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-plain',
    values: recordStates,
    watch,
    widths,
    fontScales,
  });
});

// With chips, Record swaps the two notes for the chips area, which is taller (not swept: reported, not fixed), so the
// sweep starts from recording.
test('stab-states-record-chips: nothing moves while recording', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-chips',
    values: chipRunStates,
    watch: [...watch, 'record-languages-area'],
    widths,
    fontScales,
  });
});

// Tapping a language swaps the hint under the chips for the "from" note: same height. Not swept: a phone past its first
// three recordings has no hint to swap, and a note about any language or two changes wraps at 360 dp x1.3 (both reported).
test('stab-states-record-chips: tapping a language moves nothing', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-chips',
    values: chipStates,
    watch: [...watch, 'record-languages-area'],
    widths,
    fontScales,
  });
});

// The sweeps reach each state: a word only that state shows.
test('the sweeps reach every state', async ({ page }) => {
  const open = (screen: string, live: string) =>
    page.goto(`/?screen=${screen}&live=${live}&width=412&fontScale=1`);
  const status = page.getByTestId('record-status-row');
  const states: [string, RegExp][] = [
    ['ready', /READY/],
    ['starting', /READY/],
    ['recording', /RECORDING/],
    ['paused', /PAUSED/],
    ['resumed', /RECORDING/],
    ['saving', /RECORDING/],
  ];
  for (const [live, word] of states) {
    await open('stab-states-record-plain', live);
    await expect(status, live).toContainText(word);
  }
  await open('stab-states-record-plain', 'paused');
  await expect(page.getByLabel('Resume')).toBeVisible();
  await open('stab-states-record-plain', 'ready');
  await expect(page.getByLabel('Pause')).toHaveCount(0);
  await open('stab-states-record-plain', 'starting');
  await expect(page.getByLabel('Record', { exact: true })).toBeDisabled();
  await open('stab-states-record-plain', 'saving');
  await expect(page.getByLabel('Stop', { exact: true })).toBeDisabled();
  await open('stab-states-record-chips', 'chip-on');
  await expect(page.getByTestId('record-languages-from')).toContainText('Japanese');
  await open('stab-states-record-chips', 'chip-off');
  await expect(page.getByTestId('record-languages-from')).toContainText('Any language');
});

// "Bookmark" turns into "Bookmarked" for a moment: its column keeps its box, and so does everything else.
for (const [width, fontScale] of [
  [412, 1],
  [360, 1.3],
]) {
  test(`bookmarking moves nothing at ${width} dp x${fontScale}`, async ({ page }) => {
    await page.goto(
      `/?screen=stab-states-record-plain&live=recording&width=${width}&fontScale=${fontScale}`,
    );
    const ids = ['record-side-right', 'record-controls', 'record-main', 'record-meter'];
    await expect(page.getByTestId('record-side-right')).toContainText('Bookmark');
    await page.waitForTimeout(500);
    const read = async () =>
      Promise.all(ids.map(async (id) => (await page.getByTestId(id).boundingBox())!));
    const before = await read();
    await page.getByLabel('Bookmark', { exact: true }).click();
    await expect(page.getByText('Bookmarked', { exact: true })).toBeVisible();
    expect(await read()).toEqual(before);
  });
}
