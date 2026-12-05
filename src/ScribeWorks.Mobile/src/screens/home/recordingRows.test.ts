import { describe, expect, it } from 'vitest';
import { durationLabel } from './recordingRows';

describe('durationLabel', () => {
  it.each([
    [0, '0:00'],
    [192000, '3:12'],
    [3725000, '1:02:05'],
  ])('formats %i ms as %s', (ms, label) => {
    expect(durationLabel(ms)).toBe(label);
  });
});
