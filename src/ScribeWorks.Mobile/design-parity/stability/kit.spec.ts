import { expect, test } from '@playwright/test';
import { expectStableLayout } from '../stability';

test('kit: expectStableLayout fails on a growing element and passes on a fixed one', async ({
  page,
}) => {
  await expectStableLayout(page, {
    screen: 'stab-kit-fixed',
    values: ['0', '10', '50'],
    watch: ['kit-box'],
  });
  await expect(
    expectStableLayout(page, {
      screen: 'stab-kit-growing',
      values: ['0', '10', '50'],
      watch: ['kit-box'],
    }),
  ).rejects.toThrow(/kit-box/);
});

test('kit: the failure message names the test id, value, width and font scale', async ({
  page,
}) => {
  const failure = expectStableLayout(page, {
    screen: 'stab-kit-growing',
    values: ['0', '10'],
    watch: ['kit-box'],
    widths: [360],
    fontScales: [1.3],
  });
  await expect(failure).rejects.toThrow(/kit-box.*360 dp.*font scale 1\.3.*live "10"/s);
});

test('kit: a watched test id that is not drawn is reported', async ({ page }) => {
  const failure = expectStableLayout(page, {
    screen: 'stab-kit-fixed',
    values: ['0'],
    watch: ['no-such-id'],
    widths: [412],
    fontScales: [1],
  });
  await expect(failure).rejects.toThrow(/no-such-id.*not drawn/s);
});

test('kit: ?width sets the frame width', async ({ page }) => {
  await page.goto('/?screen=stab-kit-fixed&width=360');
  const phone = page.getByTestId('phone');
  await expect(phone).toHaveAttribute('data-ready', 'yes');
  expect((await phone.boundingBox())!.width).toBe(360);
});

test('kit: an element drawn about 800 ms after mounting passes the sweep', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-kit-late',
    values: ['0', '10'],
    watch: ['kit-box'],
    widths: [412],
    fontScales: [1],
  });
});

test('kit: an element drawn late at a height that follows the live value is caught, naming the final height', async ({
  page,
}) => {
  const failure = expectStableLayout(page, {
    screen: 'stab-kit-late-growing',
    values: ['0', '10'],
    watch: ['kit-box'],
    widths: [412],
    fontScales: [1],
  });
  await expect(failure).rejects.toThrow(/kit-box.*moved.*live "10".*height 30 vs 20/s);
});

test('kit: a screen that keeps moving fails as never settled', async ({ page }) => {
  const failure = expectStableLayout(page, {
    screen: 'stab-kit-restless',
    values: ['0'],
    watch: ['kit-box'],
    widths: [412],
    fontScales: [1],
  });
  await expect(failure).rejects.toThrow(/kit-box.*never settled/s);
});

test('kit: a box that wraps only at about 400 dp is caught, and the message names the width', async ({
  page,
}) => {
  // At 412 and at 360 dp both values wrap alike, so only a sweep in between sees it.
  await expectStableLayout(page, {
    screen: 'stab-kit-wraps-near-400',
    values: ['0', '1'],
    watch: ['kit-box'],
    widths: [412, 360],
    fontScales: [1],
  });
  const failure = expectStableLayout(page, {
    screen: 'stab-kit-wraps-near-400',
    values: ['0', '1'],
    watch: ['kit-box'],
    fontScales: [1],
  });
  await expect(failure).rejects.toThrow(/kit-box.*moved at (39\d|40\d) dp.*live "1".*height/s);
});

test('kit: a box pushed down by a sibling is caught by y, unless the spec opts out', async ({
  page,
}) => {
  const sweep = { screen: 'stab-kit-pushed', values: ['0', '30'], widths: [412], fontScales: [1] };
  await expect(expectStableLayout(page, { ...sweep, watch: ['kit-box'] })).rejects.toThrow(
    /kit-box.*moved.*live "30".*y /s,
  );
  await expectStableLayout(page, { ...sweep, watch: ['kit-box'], movesInY: ['kit-box'] });
});
