import { describe, expect, it } from 'vitest';
import { cleanupSummaryText } from './cleanupText';

const modes = [
  { id: 'verbatim', label: 'Verbatim' },
  { id: 'light', label: 'Light' },
  { id: 'polished', label: 'Polished' },
] as never;
const on = { autoCleanUp: true, defaultMode: 'light', openIn: 'clean', modes } as const;

describe('CleanupSummaryWhenServerHasNoAi', () => {
  it.each([
    [on, false, 'Light · opens Clean'],
    [{ ...on, defaultMode: 'polished', openIn: 'raw' }, false, 'Polished · opens Raw'],
    [{ ...on, autoCleanUp: false }, false, 'Off'],
    [{ ...on, defaultMode: 'unknown' }, false, 'opens Clean'],
    [
      {
        ...on,
        defaultMode: 'unknown',
        modes: [{ id: 'unknown', label: 'Brisk', isDefault: true }, ...modes],
      },
      false,
      'Brisk · opens Clean',
    ],
    [{ ...on, openIn: 'unknown' }, false, 'Light'],
    [on, true, 'Not set up on your server'],
    [null, true, 'Not set up on your server'],
    [null, false, 'Clean-up'],
  ] as const)('%j noAi=%s', (settings, noAi, text) => {
    expect(cleanupSummaryText(settings as never, noAi)).toBe(text);
  });
});
