import { describe, expect, it } from 'vitest';
import { playerClock } from './playerClock';

describe('playerClock', () => {
  it('writes m:ss under an hour', () => {
    expect(playerClock(0)).toBe('0:00');
    expect(playerClock(9_400)).toBe('0:09');
    expect(playerClock(221_000)).toBe('3:41');
    expect(playerClock(3_599_000)).toBe('59:59');
  });
  it('writes h:mm:ss from an hour', () => {
    expect(playerClock(3_600_000)).toBe('1:00:00');
    expect(playerClock(3_722_900)).toBe('1:02:02');
  });
  it('shows zero for non-finite or negative input', () => {
    expect(playerClock(Number.NaN)).toBe('0:00');
    expect(playerClock(-5)).toBe('0:00');
  });
});
