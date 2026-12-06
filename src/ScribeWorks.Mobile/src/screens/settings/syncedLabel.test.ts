import { describe, expect, it } from 'vitest';
import { syncedLabel } from './syncedLabel';

const now = Date.parse('2026-12-06T10:00:00Z');

describe('syncedLabel', () => {
  it.each([
    ['2026-12-06T09:59:40Z', 'just now'],
    ['2026-12-06T09:58:00Z', '2 min ago'],
    ['2026-12-06T07:00:00Z', '3 h ago'],
    ['2026-12-01T10:00:00Z', '5 d ago'],
    ['nonsense', 'never'],
  ])('%s reads %s', (at, label) => {
    expect(syncedLabel(at, now)).toBe(label);
  });
});
