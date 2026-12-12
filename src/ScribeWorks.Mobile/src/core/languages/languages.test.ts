import { describe, expect, it } from 'vitest';
import { languageName, languages, languageTag, speechWords, whisperCode } from './languages';

describe('languages', () => {
  it('has 33 unique codes sorted by name', () => {
    expect(languages).toHaveLength(33);
    expect(new Set(languages.map((l) => l.code)).size).toBe(33);
    const names = languages.map((l) => l.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(languages.every((l) => l.nativeName.length > 0)).toBe(true);
  });

  it('names and tags', () => {
    expect(languageName('yue')).toBe('Cantonese');
    expect(languageName('xx')).toBe('xx');
    expect(languageTag('yue')).toBe('YUE');
  });

  it('whisperCode maps Cantonese to Chinese and rejects unknown codes', () => {
    expect(whisperCode('yue')).toBe('zh');
    expect(whisperCode('th')).toBe('th');
    for (const code of ['xx', 'detect', '', 'und']) expect(whisperCode(code)).toBeNull();
    for (const l of languages) expect(whisperCode(l.code)).not.toBeNull();
  });

  it('speechWords follows the server rule', () => {
    // 10 Thai characters (vowel and tone marks count) / 4.5 = 2.22
    expect(speechWords('สวัสดีครับ')).toBeCloseTo(10 / 4.5, 2);
    // 4 space-separated words
    expect(speechWords('the quick brown fox')).toBe(4);
    // 2 words + 8 Thai characters / 4.5 = 3.78
    expect(speechWords('hello ผมชอบกิน world')).toBeCloseTo(2 + 8 / 4.5, 2);
    // 5 kana / 2.5 = 2
    expect(speechWords('こんにちは')).toBeCloseTo(2, 2);
    // 4 Han / 1.7
    expect(speechWords('你好世界')).toBeCloseTo(4 / 1.7, 2);
    // a surrogate-pair Han character (extension B) counts as one character
    expect(speechWords('\u{20000}')).toBeCloseTo(1 / 1.7, 2);
    expect(speechWords('')).toBe(0);
    expect(speechWords('  ...  ')).toBe(0);
  });
});
