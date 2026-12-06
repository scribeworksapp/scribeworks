import { describe, expect, test } from 'vitest';
import { linkedMoment } from './linkedMoment';

describe('linkedMoment', () => {
  test('reads whole seconds', () => {
    expect(linkedMoment('872', 3_723_000)).toBe(872);
    expect(linkedMoment('0', 3_723_000)).toBe(0);
  });

  test.each([null, '', 'abc', '-5', '1.5', '1e3', ' 5', '5s', '+5'])('ignores %j', (raw) => {
    expect(linkedMoment(raw, 3_723_000)).toBeNull();
  });

  test('clamps past the end to the last whole second', () => {
    expect(linkedMoment('99999', 3_723_900)).toBe(3723);
    expect(linkedMoment('3723', 3_723_900)).toBe(3723);
  });

  test('a recording of no length clamps to zero', () => {
    expect(linkedMoment('30', 0)).toBe(0);
  });
});
