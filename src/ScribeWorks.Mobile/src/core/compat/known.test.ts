import { describe, expect, it } from 'vitest';
import { known } from './known';

describe('known', () => {
  it('known returns a listed value and turns any other into unknown', () => {
    const values = ['a', 'b'] as const;
    expect(known(values, 'a')).toBe('a');
    expect(known(values, 'b')).toBe('b');
    expect(known(values, 'c')).toBe('unknown');
    expect(known(values, '')).toBe('unknown');
    expect(known(values, 'A')).toBe('unknown');
  });
});
