import { describe, expect, it, vi } from 'vitest';

vi.mock('../../services/ServicesProvider', () => ({ useServices: () => ({}) }));

import { languagesSummary } from './languages';

const whisper = { name: 'Whisper small', engine: 'whisper' as const };
const parakeet = { name: 'Parakeet TDT 0.6B', engine: 'nemo_transducer' as const };

describe('languages summary', () => {
  it('names the language and the model', () => {
    expect(languagesSummary('en', whisper, 'ready')).toEqual({
      text: 'English · Whisper small',
      needsAction: false,
    });
    expect(languagesSummary('th', parakeet, 'ready').text).toBe('English · Parakeet TDT 0.6B');
  });

  it('SummaryNeedsActionWithNoModel', () => {
    expect(languagesSummary('en', whisper, 'missing')).toEqual({
      text: 'No speech model yet',
      needsAction: true,
    });
  });

  it('SummaryNeedsActionWhenTheDownloadFailed', () => {
    expect(languagesSummary('en', whisper, 'failed')).toEqual({
      text: 'Model download failed',
      needsAction: true,
    });
  });

  it('is calm while a download runs', () => {
    expect(languagesSummary('detect', whisper, 'downloading')).toEqual({
      text: 'Detect · Downloading Whisper small',
      needsAction: false,
    });
  });
});
