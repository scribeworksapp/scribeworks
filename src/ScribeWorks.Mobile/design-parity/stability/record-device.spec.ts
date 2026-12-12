import { expect, test, type Page } from '@playwright/test';
import { expectStableLayout } from '../stability';

const counts = ['0', '1', '9', '10', '99', '100'];
// 9 s, 59 s, 9:59, 10 min, 59:59, 1:00:00, 10:00:00 (in seconds).
const elapsed = ['9', '59', '599', '600', '3599', '3600', '36000'];

const url = (screen: string, live: string, width: number, fontScale: number) =>
  `/?screen=${screen}&live=${live}&width=${width}&fontScale=${fontScale}`;

const yOf = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!.y;

// A retrying read: the element's y must reach `expected` (the first value's), or the test fails after the timeout.
const expectY = (page: Page, id: string, expected: number, message: string) =>
  expect.poll(() => yOf(page, id), { message, timeout: 3_000 }).toBeCloseTo(expected, 0);

test('level meter stays put when the first bookmark is added', async ({ page }) => {
  const watch = ['record-clock', 'record-meter', 'record-languages-area'];
  await expectStableLayout(page, { screen: 'stab-record-device-bookmarks', values: counts, watch });
  // The kit compares height and x only: a push down moves y, so compare y too.
  for (const [width, fontScale] of [
    [412, 1],
    [360, 1.3],
  ]) {
    let first: { meter: number; languages: number } | undefined;
    for (const live of counts) {
      await page.goto(url('stab-record-device-bookmarks', live, width, fontScale));
      await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
      await expect(page.getByTestId('record-clock')).toBeVisible();
      if (Number(live) > 0)
        await expect(page.getByTestId('record-bookmark-count')).toContainText(live);
      if (!first) {
        first = {
          meter: await yOf(page, 'record-meter'),
          languages: await yOf(page, 'record-languages-area'),
        };
        continue;
      }
      const where = `at count ${live}, ${width} dp x${fontScale}`;
      await expectY(page, 'record-meter', first.meter, `meter y ${where}`);
      await expectY(page, 'record-languages-area', first.languages, `languages y ${where}`);
    }
  }
});

test('record clock keeps its size past an hour', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-record-device-clock',
    values: elapsed,
    // Not the clock itself: it is centred, so its x follows its width when "1:" appears. Its height is compared below.
    watch: ['record-meter', 'record-languages-area'],
  });
  const heights: number[] = [];
  for (const live of elapsed) {
    await page.goto(url('stab-record-device-clock', live, 360, 1.3));
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('record-clock')).toBeVisible();
    await page.waitForTimeout(400);
    heights.push((await page.getByTestId('record-clock').boundingBox())!.height);
  }
  expect(new Set(heights).size, `clock heights ${heights}`).toBe(1);
  // The sweep reaches the value: the clock shows the first and the last time.
  for (const [live, text] of [
    ['9', '00:09'],
    ['36000', '10:00:00'],
  ]) {
    await page.goto(url('stab-record-device-clock', live, 360, 1.3));
    await expect(page.getByTestId('record-clock')).toContainText(text);
  }
});

const progress = ['0', '0.05', '0.09', '0.1', '0.55', '0.99', '1'];

test('device copy pill keeps its width', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-record-device-copy',
    values: progress,
    watch: ['device-row-1', 'state-pill-copying', 'device-row-2', 'device-list'],
  });
  for (const [live, text] of [
    ['0.05', 'Copying 5%'],
    // Not 'Copying 100%': the pill also holds that text, hidden, as the widest it can show.
    ['0.99', 'Copying 99%'],
  ]) {
    await page.goto(`/?screen=stab-record-device-copy&live=${live}`);
    await expect(page.getByTestId('state-pill-copying')).toContainText(text);
  }
});

test('device list keeps its place as the new count grows', async ({ page }) => {
  const counts = ['1', '9', '10', '99', '100'];
  await expectStableLayout(page, {
    screen: 'stab-record-device-count',
    values: counts,
    watch: ['device-row-n0', 'state-pill-copying'],
  });
  // The header is not a test id of its own; a header that wrapped would push the list down, so compare its y.
  for (const [width, fontScale] of [
    [412, 1],
    [360, 1.3],
  ]) {
    let first: number | undefined;
    for (const live of counts) {
      await page.goto(url('stab-record-device-count', live, width, fontScale));
      await expect(page.getByTestId('device-list')).toBeVisible();
      if (first === undefined) first = await yOf(page, 'device-list');
      else
        await expectY(page, 'device-list', first, `list y at ${live}, ${width} dp x${fontScale}`);
    }
  }
  await page.goto('/?screen=stab-record-device-count&live=100');
  await expect(page.getByText('ON THE DEVICE · 100 NEW')).toBeVisible();
});

// Sizes are fixed per file, so this only proves the row stays put: a recording of 9 s up to 12 hours, with the size the
// recorder makes (about 27.6 MB an hour), and a second row under it.
test('device row keeps its place for any recording length', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-record-device-size',
    values: ['9', '59', '599', '3599', '3600', '43200'],
    watch: ['device-row-1', 'state-pill-copying', 'device-row-2', 'device-list'],
  });
  await page.goto('/?screen=stab-record-device-size&live=43200');
  await expect(page.getByText('12:00:00 \u00b7 331.2 MB')).toBeVisible();
});

// Readable in full at 412 dp, font scale 1, while copying (the widest pill): the one-hour and the 12-hour rows.
test('device row detail shows the one-hour and 12-hour rows in full', async ({ page }) => {
  for (const [live, text] of [
    ['3600', '1:00:00 \u00b7 27.6 MB'],
    ['43200', '12:00:00 \u00b7 331.2 MB'],
  ]) {
    await page.goto(url('stab-record-device-size', live, 412, 1));
    const detail = page.getByText(text, { exact: true });
    await expect(detail).toBeVisible();
    const [scroll, client] = await detail.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    expect(scroll, `detail "${text}" is cut: ${scroll} wide in ${client}`).toBeLessThanOrEqual(
      client,
    );
  }
});
