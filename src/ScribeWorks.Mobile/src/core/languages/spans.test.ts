import { describe, expect, it } from 'vitest';
import { codesAt, LanguageSpan, spansLabel, withChange } from './spans';

const start: LanguageSpan[] = [{ fromMs: 0, codes: ['en', 'th'] }];

describe('withChange', () => {
  it('adds a span after 11 s', () => {
    expect(withChange(start, 11_000, ['en'])).toEqual([
      { fromMs: 0, codes: ['en', 'th'] },
      { fromMs: 11_000, codes: ['en'] },
    ]);
  });

  it('merges a change within 10 s of the previous change', () => {
    const two = withChange(start, 20_000, ['en']);
    expect(withChange(two, 25_000, ['th'])).toEqual([
      { fromMs: 0, codes: ['en', 'th'] },
      { fromMs: 20_000, codes: ['th'] },
    ]);
  });

  it('does not merge after 10 s or more', () => {
    const two = withChange(start, 20_000, ['en']);
    expect(withChange(two, 31_000, ['th'])).toHaveLength(3);
  });

  it('leaves one span when off and on again within 10 s', () => {
    const two = withChange(start, 20_000, ['en']);
    expect(withChange(two, 24_000, ['th', 'en'])).toEqual(start);
  });

  it('a change at 0 replaces the first span', () => {
    expect(withChange(start, 0, ['ja'])).toEqual([{ fromMs: 0, codes: ['ja'] }]);
  });

  it('drops a change equal to the current set, ignoring order', () => {
    expect(withChange(start, 30_000, ['th', 'en'])).toEqual(start);
  });

  it('does not change its input', () => {
    const input = [{ fromMs: 0, codes: ['en'] }];
    withChange(input, 1_000, ['th']);
    expect(input).toEqual([{ fromMs: 0, codes: ['en'] }]);
  });
});

describe('codesAt', () => {
  const spans = [
    { fromMs: 0, codes: ['en', 'th'] },
    { fromMs: 5_000, codes: ['en'] },
  ];
  it('picks the span in force, a boundary belonging to the later one', () => {
    expect(codesAt(spans, 0)).toEqual(['en', 'th']);
    expect(codesAt(spans, 4_999)).toEqual(['en', 'th']);
    expect(codesAt(spans, 5_000)).toEqual(['en']);
    expect(codesAt(spans, 99_000)).toEqual(['en']);
    expect(codesAt([], 10)).toEqual([]);
  });
});

describe('spansLabel', () => {
  it('names the languages', () => {
    expect(spansLabel([{ fromMs: 0, codes: ['en', 'th', 'ja'] }])).toBe(
      'English, Thai and Japanese',
    );
    expect(spansLabel([{ fromMs: 0, codes: ['en'] }])).toBe('English');
    expect(spansLabel([{ fromMs: 0, codes: [] }])).toBe('any language');
  });

  it('describes later spans', () => {
    expect(
      spansLabel([
        { fromMs: 0, codes: ['en', 'th'] },
        { fromMs: 767_000, codes: ['en'] },
      ]),
    ).toBe('English and Thai, then English only from 12:47');
  });

  it('uses h:mm:ss from one hour and does not say only after a set of one', () => {
    expect(
      spansLabel([
        { fromMs: 0, codes: ['en'] },
        { fromMs: 3_725_000, codes: ['th'] },
      ]),
    ).toBe('English, then Thai from 1:02:05');
  });
});
