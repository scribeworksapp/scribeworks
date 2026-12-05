import { describe, expect, it } from 'vitest';
import { defaultTitle } from './defaultTitle';

describe('defaultTitle', () => {
  it('Plaud · 5 Dec 07:15', () => {
    expect(defaultTitle('Plaud', '2026-12-05T07:15:00+07:00')).toBe('Plaud · 5 Dec 07:15');
  });

  it('uses the recording own offset, not the phone zone', () => {
    expect(defaultTitle('Phone mic', '2026-01-31T23:59:30-05:00')).toBe('Phone mic · 31 Jan 23:59');
  });

  it('rejects text that is not an ISO date-time', () => {
    expect(() => defaultTitle('Plaud', 'yesterday')).toThrow();
  });
});
