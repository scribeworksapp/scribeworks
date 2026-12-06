import { describe, expect, it } from 'vitest';
import { createMobileDataOnce } from './MobileDataOnce';

describe('MobileDataOnce', () => {
  it('mobileDataOnce_AllowConsume', () => {
    const once = createMobileDataOnce();
    expect(once.has('a')).toBe(false);
    expect(once.consume('a')).toBe(false);

    once.allow(['a', 'b']);
    expect(once.has('a')).toBe(true);
    expect([...once.ids()].sort()).toEqual(['a', 'b']);

    expect(once.consume('a')).toBe(true);
    expect(once.has('a')).toBe(false);
    expect(once.consume('a')).toBe(false);
    expect(once.has('b')).toBe(true);
  });

  it('ids is a copy, so changing it does not allow anything', () => {
    const once = createMobileDataOnce();
    once.allow(['a']);

    (once.ids() as Set<string>).add('z');

    expect(once.has('z')).toBe(false);
  });
});
