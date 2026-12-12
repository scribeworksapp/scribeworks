import { expect, test } from '@playwright/test';
import { expectStableLayout } from '../stability';

const progress = ['0', '0.05', '0.09', '0.1', '0.55', '0.99', '1'];
// 999 is the largest count the banner is sized for (its widest text).
const counts = ['1', '9', '10', '99', '100', '999'];

test('recording row keeps its height while transcribing', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-home-row',
    values: progress,
    watch: [
      'recording-row-rec-1',
      'recording-title-rec-1',
      'recording-meta-rec-1',
      'state-pill-transcribing',
      'recording-row-rec-2',
      'state-pill-copying',
      'recording-row-rec-3',
      'state-pill-diarizing',
    ],
  });
  // The sweep reaches the value: the pill's text follows ?live=, so the row is measured with a different percentage each time.
  for (const [live, text] of [
    ['0.05', 'Transcribing 5%'],
    ['0.99', 'Transcribing 99%'],
  ]) {
    await page.goto(`/?screen=stab-home-row&live=${live}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('state-pill-transcribing')).toContainText(text);
  }
});

test('device banner keeps its height as new recordings grow', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-home-device',
    values: counts,
    watch: ['device-card-p1', 'device-meta-p1', 'state-pill-copying'],
  });
  await page.goto('/?screen=stab-home-device&live=100');
  await expect(page.getByTestId('device-meta-p1')).toContainText('100 new recordings');
});

// The chip row scrolls, and "All <n>" grows by a digit at 10 and 100. The chips are all one height and "All" never moves;
// the chip after it moves by one digit at most, and by nothing between counts of the same length (tabular digits).
test('filter chips use tabular digits', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-home-chips',
    values: counts,
    watch: ['chip-all'],
  });
  for (const fontScale of [1, 1.3]) {
    const xs = new Map<string, number>();
    for (const count of ['1', '9', '10', '99', '100']) {
      await page.goto(`/?screen=stab-home-chips&live=${count}&width=360&fontScale=${fontScale}`);
      await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
      xs.set(count, (await page.getByTestId('chip-file').boundingBox())!.x);
    }
    const x = (count: string) => xs.get(count)!;
    const digit = 12 * fontScale; // a digit of the chip's 13 sp text is about 8 dp wide; this is the most one may move
    expect(x('9') - x('1'), `1 to 9 at font scale ${fontScale}`).toBeCloseTo(0, 0);
    expect(x('99') - x('10'), `10 to 99 at font scale ${fontScale}`).toBeCloseTo(0, 0);
    expect(
      x('10') - x('9'),
      `the second digit shows at 10 (font scale ${fontScale})`,
    ).toBeGreaterThan(0);
    expect(x('10') - x('9'), `9 to 10 at font scale ${fontScale}`).toBeLessThanOrEqual(digit);
    expect(x('100') - x('99'), `99 to 100 at font scale ${fontScale}`).toBeLessThanOrEqual(digit);
  }
});
