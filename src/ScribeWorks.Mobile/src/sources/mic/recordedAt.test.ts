import { describe, expect, it } from 'vitest';
import { recordedAt } from './recordedAt';

const utc = Date.UTC(2026, 11, 5, 0, 15, 0);

describe('recordedAt', () => {
  it('formats a positive offset', () => {
    expect(recordedAt(utc, 420)).toBe('2026-12-05T07:15:00+07:00');
  });
  it('formats UTC', () => {
    expect(recordedAt(utc, 0)).toBe('2026-12-05T00:15:00+00:00');
  });
  it('formats a negative half-hour offset across midnight', () => {
    expect(recordedAt(utc, -210)).toBe('2026-12-04T20:45:00-03:30');
  });
});
