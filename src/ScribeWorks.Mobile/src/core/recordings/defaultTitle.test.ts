import { describe, expect, it } from 'vitest';
import { defaultTitle, isAutomaticTitle } from './defaultTitle';

describe('defaultTitle', () => {
  it('Recorder · 5 Dec 07:15', () => {
    expect(defaultTitle('Recorder', '2026-12-05T07:15:00+07:00')).toBe('Recorder · 5 Dec 07:15');
  });

  it('uses the recording own offset, not the phone zone', () => {
    expect(defaultTitle('Phone mic', '2026-01-31T23:59:30-05:00')).toBe('Phone mic · 31 Jan 23:59');
  });

  it('rejects text that is not an ISO date-time', () => {
    expect(() => defaultTitle('Recorder', 'yesterday')).toThrow();
  });
});

describe('isAutomaticTitle', () => {
  it('knows the names defaultTitle gives, and no other', () => {
    expect(isAutomaticTitle(defaultTitle('Phone mic', '2026-12-05T07:15:00+07:00'))).toBe(true);
    expect(isAutomaticTitle('Launch dates')).toBe(false);
    expect(isAutomaticTitle('Launch dates · 5 Dec')).toBe(false);
  });
});
