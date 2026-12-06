import { describe, expect, it } from 'vitest';
import { normalizeSelection } from './useTextSelection';

describe('normalizeSelection', () => {
  it('collapses whitespace and trims the ends', () => {
    expect(normalizeSelection('  cube \n  control ')).toBe('cube control');
  });

  it('returns an empty string for blank text', () => {
    expect(normalizeSelection(' \n ')).toBe('');
  });
});
