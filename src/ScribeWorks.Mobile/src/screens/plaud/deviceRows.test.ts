import { describe, expect, it } from 'vitest';
import { deviceClockLabel, sizeLabel } from './deviceRows';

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

describe('sizeLabel', () => {
  it.each([
    [9_000, '0.0 MB'],
    [3_100_000, '3.1 MB'],
    [99_900_000, '99.9 MB'],
    [375_000_000, '375 MB'],
    [1_400_000_000, '1.4 GB'],
  ])('%i bytes is %s', (bytes, label) => {
    expect(sizeLabel(bytes)).toBe(label);
  });
});
