import { describe, expect, it, vi } from 'vitest';

vi.mock('../../services/ServicesProvider', () => ({ useServices: () => ({}) }));

import type { ModelInfo } from '../../core/transcribe/ModelStore';
import { languagesSummary } from './languages';

const whisper: ModelInfo = {
  id: 'whisper-small',
  name: 'Whisper small',
  shortName: 'Whisper small',
  sizeLabel: '375 MB',
  engine: 'whisper',
  languages: ['en', 'th', 'ja', 'fr'],
};
const thai: ModelInfo = {
  id: 'gigaspeech2-thai',
  name: 'GigaSpeech 2 Thai',
  shortName: 'GigaSpeech 2 Thai',
  sizeLabel: '157 MB',
  engine: 'transducer',
  languages: ['th'],
};
const on = (...codes: string[]) => codes.map((code) => ({ code, on: true }));

describe('languages summary', () => {
  it('names the languages on and the model', () => {
    expect(languagesSummary(on('en'), whisper, 'ready')).toEqual({
      text: 'English · Whisper small',
      needsAction: false,
    });
    expect(languagesSummary(on('en', 'th'), whisper, 'ready').text).toBe(
      'English, Thai · Whisper small',
    );
  });

  it('names two languages at most, then counts the rest', () => {
    expect(languagesSummary(on('en', 'th', 'ja', 'fr'), whisper, 'ready').text).toBe(
      'English, Thai +2 · Whisper small',
    );
  });

  it('leaves out languages that are off', () => {
    const list = [
      { code: 'en', on: true },
      { code: 'th', on: false },
    ];
    expect(languagesSummary(list, whisper, 'ready').text).toBe('English · Whisper small');
  });

  it('says Any language for an empty list', () => {
    expect(languagesSummary([], whisper, 'ready').text).toBe('Any language · Whisper small');
  });

  it('SummaryNeedsActionWithNoModel', () => {
    expect(languagesSummary(on('en'), whisper, 'missing')).toEqual({
      text: 'No speech model yet',
      needsAction: true,
    });
  });

  it('SummaryNeedsActionWhenTheDownloadFailed', () => {
    expect(languagesSummary(on('en'), whisper, 'failed')).toEqual({
      text: 'Model download failed',
      needsAction: true,
    });
  });

  it('is red when the model does not know the default language', () => {
    expect(languagesSummary(on('en', 'th'), thai, 'ready')).toEqual({
      text: "Model doesn't know English",
      needsAction: true,
    });
  });

  it('never asks for a phone model while the server transcribes', () => {
    for (const status of ['missing', 'failed', 'downloading', 'ready'] as const)
      expect(languagesSummary(on('en', 'th'), thai, status, true)).toEqual({
        text: 'English, Thai · On your server',
        needsAction: false,
      });
  });

  it('puts a missing or failed download before the missing language', () => {
    expect(languagesSummary(on('en'), thai, 'failed').text).toBe('Model download failed');
  });

  it('is calm while a download runs', () => {
    expect(languagesSummary([], whisper, 'downloading')).toEqual({
      text: 'Any language · Downloading Whisper small',
      needsAction: false,
    });
  });
});
