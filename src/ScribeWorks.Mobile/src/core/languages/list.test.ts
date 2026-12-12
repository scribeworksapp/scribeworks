import { describe, expect, it } from 'vitest';
import {
  addLanguage,
  defaultLanguage,
  LanguageList,
  moveLanguage,
  onCodes,
  removeLanguage,
  setLanguageOn,
} from './list';

const list: LanguageList = [
  { code: 'en', on: true },
  { code: 'th', on: true },
  { code: 'ja', on: false },
];

describe('language list', () => {
  it('lists the codes that are on, in order, and the first is the default', () => {
    expect(onCodes(list)).toEqual(['en', 'th']);
    expect(defaultLanguage(list)).toBe('en');
  });

  it('gives null when none is on', () => {
    const none = list.map((l) => ({ ...l, on: false }));
    expect(onCodes(none)).toEqual([]);
    expect(defaultLanguage(none)).toBeNull();
    expect(defaultLanguage([])).toBeNull();
  });

  it('turns one on and off without reordering', () => {
    const next = setLanguageOn(list, 'en', false);
    expect(next).not.toBe(list);
    expect(next.map((l) => l.code)).toEqual(['en', 'th', 'ja']);
    expect(defaultLanguage(next)).toBe('th');
    expect(list[0].on).toBe(true);
    expect(setLanguageOn(list, 'en', true)).toBe(list);
    expect(setLanguageOn(list, 'xx', true)).toBe(list);
  });

  it('moves one and the first one on becomes the default', () => {
    const next = moveLanguage(list, 2, 0);
    expect(next.map((l) => l.code)).toEqual(['ja', 'en', 'th']);
    expect(defaultLanguage(next)).toBe('en');
    expect(defaultLanguage(moveLanguage(list, 1, 0))).toBe('th');
    expect(moveLanguage(list, 0, 3)).toBe(list);
    expect(moveLanguage(list, -1, 0)).toBe(list);
    expect(moveLanguage(list, 1, 1)).toBe(list);
  });

  it('adds at the end, off, and ignores a repeat', () => {
    const next = addLanguage(list, 'ko');
    expect(next[3]).toEqual({ code: 'ko', on: false });
    expect(addLanguage(list, 'th')).toBe(list);
  });

  it('removes one and ignores a missing one', () => {
    expect(removeLanguage(list, 'th').map((l) => l.code)).toEqual(['en', 'ja']);
    expect(removeLanguage(list, 'xx')).toBe(list);
  });
});
