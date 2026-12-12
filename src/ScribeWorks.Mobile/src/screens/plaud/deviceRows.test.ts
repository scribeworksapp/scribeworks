import { describe, expect, it } from 'vitest';
import { deviceClockLabel } from './deviceRows';

describe('deviceClockLabel', () => {
  it.each([
    [411_000, '06:51'],
    [2_538_000, '42:18'],
    [5_000, '00:05'],
    [3_723_000, '1:02:03'],
  ])('%i ms is %s', (ms, label) => {
    expect(deviceClockLabel(ms)).toBe(label);
  });
});
