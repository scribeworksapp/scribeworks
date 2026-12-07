import { describe, expect, it } from 'vitest';
import { toIsoWithOffset } from './micSource';

describe('toIsoWithOffset', () => {
  it('writes the local time with the phone offset', () => {
    const date = new Date(2026, 11, 5, 7, 15, 0);
    const offset = -date.getTimezoneOffset();
    const sign = offset < 0 ? '-' : '+';
    const hh = String(Math.trunc(Math.abs(offset) / 60)).padStart(2, '0');
    const mm = String(Math.abs(offset) % 60).padStart(2, '0');

    expect(toIsoWithOffset(date)).toBe(`2026-12-05T07:15:00${sign}${hh}:${mm}`);
  });
});
