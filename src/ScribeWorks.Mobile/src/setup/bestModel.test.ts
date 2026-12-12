import { describe, expect, it } from 'vitest';
import { modelCatalog } from '../models/modelCatalog';
import { bestModelId, isBestFit, modelCoverage, phoneLanguage } from './bestModel';

const [whisper, parakeet] = modelCatalog.map((m) => m.info);

describe('bestModel', () => {
  it('marks Whisper small as the best fit', () => {
    expect(bestModelId).toBe('whisper-small');
    expect(isBestFit(whisper)).toBe(true);
    expect(isBestFit(parakeet)).toBe(false);
  });

  it('greys Parakeet for a language other than English or Detect', () => {
    expect(modelCoverage(parakeet, 'th')).toEqual({
      covers: 'English only · faster',
      disabled: true,
    });
    expect(modelCoverage(parakeet, 'en').disabled).toBe(false);
    expect(modelCoverage(parakeet, 'detect').disabled).toBe(false);
  });

  it('says what Whisper covers', () => {
    expect(modelCoverage(whisper, 'th').covers).toBe('Covers Thai');
    expect(modelCoverage(whisper, 'detect').covers).toBe('Covers many languages');
  });

  it('maps the phone locale to a Whisper language', () => {
    expect(phoneLanguage('th-TH')).toBe('th');
    expect(phoneLanguage('en_US')).toBe('en');
    expect(phoneLanguage('sv-SE')).toBeNull();
  });
});
