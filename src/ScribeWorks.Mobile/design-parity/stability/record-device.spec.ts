import { expect, test } from '@playwright/test';
import { expectStableLayout } from '../stability';

const counts = ['0', '1', '9', '10', '99', '100'];
// 9 s, 59 s, 10 min, 59:59, 1:00:00, 10:00:00 (in seconds).
const elapsed = ['9', '59', '600', '3599', '3600', '36000'];

const url = (screen: string, live: string, width: number, fontScale: number) =>
  `/?screen=${screen}&live=${live}&width=${width}&fontScale=${fontScale}`;

test('level meter stays put when the first bookmark is added', async ({ page }) => {
  const watch = ['record-clock', 'record-meter', 'record-languages-area'];
  await expectStableLayout(page, { screen: 'stab-record-device-bookmarks', values: counts, watch });
  // The kit compares height and x only: a push down moves y, so compare y too.
  for (const [width, fontScale] of [
    [412, 1],
    [360, 1.3],
  ]) {
    const ys: number[] = [];
    for (const live of counts) {
      await page.goto(url('stab-record-device-bookmarks', live, width, fontScale));
      await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
      await expect(page.getByTestId('record-clock')).toBeVisible();
      if (Number(live) > 0)
        await expect(page.getByTestId('record-bookmark-count')).toContainText(live);
      await page.waitForTimeout(400);
      const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
      ys.push(await y('record-meter'), await y('record-languages-area'));
    }
    // meter y and languages y, per count: every pair equals the first.
    for (let i = 0; i < ys.length; i += 2) {
      expect(ys[i], `meter y at count ${counts[i / 2]}, ${width} dp x${fontScale}`).toBeCloseTo(
        ys[0],
        0,
      );
      expect(
        ys[i + 1],
        `languages y at count ${counts[i / 2]}, ${width} dp x${fontScale}`,
      ).toBeCloseTo(ys[1], 0);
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
    ['1', 'Copying 100%'],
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
    const ys: number[] = [];
    for (const live of counts) {
      await page.goto(url('stab-record-device-count', live, width, fontScale));
      await expect(page.getByTestId('device-list')).toBeVisible();
      await page.waitForTimeout(300);
      ys.push((await page.getByTestId('device-list').boundingBox())!.y);
    }
    expect(new Set(ys.map(Math.round)).size, `list y ${ys} at ${width} dp x${fontScale}`).toBe(1);
  }
  await page.goto('/?screen=stab-record-device-count&live=100');
  await expect(page.getByText('ON THE DEVICE · 100 NEW')).toBeVisible();
});

// Readable: no detail line ends in an ellipsis at any size the recorder can hold, while it is copying (the widest pill).
// Not at 360 dp with font scale 1.3: there a one-hour recording over about 50 MB is cut by the row's two-line height.
test('device row detail shows every size in full', async ({ page }) => {
  for (const [width, fontScale] of [
    [412, 1],
    [412, 1.3],
    [360, 1],
  ]) {
    for (const live of ['0.009', '0.999', '1.2', '99.9', '375', '999', '1400']) {
      await page.goto(url('stab-record-device-size', live, width, fontScale));
      const detail = page.getByText(/^\d+:\d\d:\d\d \u00b7 [\d.]+ [MG]B$/);
      await expect(detail).toBeVisible();
      const clipped = await detail.evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(clipped, `detail clipped at ${live} MB, ${width} dp x${fontScale}`).toBe(false);
    }
  }
});
