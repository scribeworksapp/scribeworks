import { describe, expect, it } from 'vitest';
import { modelCatalog } from '../../models/modelCatalog';
import type { LanguageList } from '../languages/list';
import { knows, recordingSpans } from './modelLanguages';

const [whisper, parakeet, thai, senseVoice] = modelCatalog.map((m) => m.info);

const list: LanguageList = [
  { code: 'en', on: true },
  { code: 'th', on: true },
  { code: 'fr', on: false },
];

describe('knows', () => {
  it('follows the model’s languages', () => {
    expect(knows(whisper, 'yue')).toBe(true);
    expect(knows(parakeet, 'en')).toBe(true);
    expect(knows(parakeet, 'th')).toBe(false);
    expect(knows(thai, 'th')).toBe(true);
    expect(knows(thai, 'en')).toBe(false);
    expect(knows(senseVoice, 'yue')).toBe(true);
  });
});

describe('recordingSpans', () => {
  it('is one span of the languages that are on', () => {
    expect(recordingSpans(list, whisper)).toEqual([{ fromMs: 0, codes: ['en', 'th'] }]);
    expect(recordingSpans(list, parakeet)).toEqual([{ fromMs: 0, codes: ['en', 'th'] }]);
  });

  it('is one span with no codes when none is on', () => {
    expect(recordingSpans([], whisper)).toEqual([{ fromMs: 0, codes: [] }]);
  });

  it('gives a one-language model that language, whatever the list', () => {
    expect(recordingSpans(list, thai)).toEqual([{ fromMs: 0, codes: ['th'] }]);
    expect(recordingSpans([], thai)).toEqual([{ fromMs: 0, codes: ['th'] }]);
    expect(recordingSpans([{ code: 'en', on: true }], thai)).toEqual([
      { fromMs: 0, codes: ['th'] },
    ]);
  });
});
