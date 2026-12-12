import { expect, test } from '@playwright/test';
import { expectStableLayout } from '../stability';

const sizes = [
  '0 MB of 0 MB',
  '9 KB of 375 MB',
  '999 KB of 375 MB',
  '1.2 MB of 1.4 GB',
  '999.9 MB of 999.9 MB',
];

test('stab-theme-livetext: LiveText keeps its line height and its neighbour in place', async ({
  page,
}) => {
  await expectStableLayout(page, {
    screen: 'stab-theme-livetext',
    values: sizes,
    watch: ['livetext-line', 'livetext-neighbour'],
  });
  // The sweep reaches the value: the line shows what ?live= says.
  await page.goto('/?screen=stab-theme-livetext&live=1.2%20MB%20of%201.4%20GB');
  await expect(page.getByTestId('livetext-line')).toHaveText('1.2 MB of 1.4 GB');
});

test('stab-theme-livetext: the same row with a plain Text does move its neighbour', async ({
  page,
}) => {
  await expect(
    expectStableLayout(page, {
      screen: 'stab-theme-plain',
      values: sizes,
      watch: ['livetext-neighbour'],
      widths: [412],
      fontScales: [1],
    }),
  ).rejects.toThrow(/livetext-neighbour.*moved/s);
});
