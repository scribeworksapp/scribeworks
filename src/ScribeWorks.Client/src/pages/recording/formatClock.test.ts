import { describe, expect, it } from 'vitest';
import { formatClock } from './formatClock';

describe('formatClock', () => {
  it('writes HH:MM:SS', () => {
    expect(formatClock(107)).toBe('00:01:47');
    expect(formatClock(3722)).toBe('01:02:02');
    expect(formatClock(0)).toBe('00:00:00');
  });
  it('shows zero for non-finite or negative input', () => {
    expect(formatClock(Number.NaN)).toBe('00:00:00');
    expect(formatClock(-3)).toBe('00:00:00');
  });
});
