import { describe, expect, it } from 'vitest';
import { vocabularyHint } from './hintWording';

describe('vocabularyHint', () => {
  it('Parakeet gets the settled sentence, without hotword claims', () => {
    const hint = vocabularyHint('parakeet-tdt-0.6b-int8');
    expect(hint).toBe(
      'Your vocabulary also helps on-device transcription where the model supports it. The server clean-up always applies it.',
    );
    expect(hint).not.toMatch(/hotword/i);
  });

  it('Whisper only says the server applies it', () => {
    expect(vocabularyHint('whisper-small')).toBe('The server clean-up always applies it.');
  });
});
