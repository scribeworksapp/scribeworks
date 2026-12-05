import { describe, expect, it } from 'vitest';
import { clockLabel } from './clockLabel';

describe('clockLabel', () => {
  it('writes HH:MM:SS', () => {
    expect(clockLabel(107_000)).toBe('00:01:47');
    expect(clockLabel(3_722_900)).toBe('01:02:02');
    expect(clockLabel(0)).toBe('00:00:00');
  });
  it('shows zero for non-finite or negative input', () => {
    expect(clockLabel(Number.NaN)).toBe('00:00:00');
    expect(clockLabel(-5)).toBe('00:00:00');
  });
});
