import { expect, test } from 'vitest';
import { BAR_COUNT, levelBars } from './levelBars';

test('levelBars: nothing heard yet leaves every bar unread', () => {
  const bars = levelBars([], 120);
  expect(bars).toHaveLength(BAR_COUNT);
  expect(bars.every((bar) => bar === null)).toBe(true);
});

test('levelBars: each bar is the loudest level of its slice', () => {
  // 68 samples over 34 bars: two to a bar.
  expect(levelBars([10, 30, 5, 2, 70], 68).slice(0, 4)).toEqual([30, 5, 70, null]);
});

test('levelBars: a whole part fills every bar', () => {
  const bars = levelBars(
    Array.from({ length: 120 }, () => 40),
    120,
  );
  expect(bars).toEqual(Array.from({ length: BAR_COUNT }, () => 40));
});
