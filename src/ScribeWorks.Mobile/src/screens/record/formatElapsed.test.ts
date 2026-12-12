import { describe, expect, it } from 'vitest';
import { formatElapsed, meterLevel, recordLevel } from './formatElapsed';

describe('formatElapsed', () => {
  it('formats minutes and hours', () => {
    expect(formatElapsed(767000)).toBe('12:47');
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(3723000)).toBe('1:02:03');
  });
  it('recordLevel keeps silence and full scale, and leaves room above speech', () => {
    expect(recordLevel(-160)).toBe(0);
    expect(recordLevel(-30)).toBe(0.25);
    expect(recordLevel(-12)).toBeCloseTo(0.64);
    expect(recordLevel(0)).toBe(1);
  });

  it('meterLevel clamps dB to 0..1', () => {
    expect(meterLevel(-160)).toBe(0);
    expect(meterLevel(0)).toBe(1);
    expect(meterLevel(-30)).toBe(0.5);
    expect(meterLevel(undefined)).toBe(0);
  });
});
