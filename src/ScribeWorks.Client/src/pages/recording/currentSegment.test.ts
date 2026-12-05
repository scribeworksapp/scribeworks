import { describe, expect, test } from 'vitest';
import { currentSegment } from './currentSegment';

const segments = [{ startMs: 0 }, { startMs: 4200 }, { startMs: 9800 }, { startMs: 15000 }];

describe('currentSegment', () => {
  test('binary search', () => {
    expect(currentSegment(segments, 0)).toBe(0);
    expect(currentSegment(segments, 4199)).toBe(0);
    expect(currentSegment(segments, 4200)).toBe(1);
    expect(currentSegment(segments, 12000)).toBe(2);
    expect(currentSegment(segments, 99999)).toBe(3);
  });

  test('before the first segment and when empty gives -1', () => {
    expect(currentSegment([{ startMs: 500 }], 100)).toBe(-1);
    expect(currentSegment([], 100)).toBe(-1);
  });
});
