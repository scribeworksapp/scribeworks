import { describe, expect, it } from 'vitest';
import { languages } from '../core/languages/languages';
import { modelCatalog } from './modelCatalog';

describe('model catalog', () => {
  it('gives every model a file version of id@7 hex', () => {
    for (const { info } of modelCatalog)
      expect(info.fileVersion).toMatch(new RegExp(`^${info.id.replace('.', '\\.')}@[0-9a-f]{7}$`));
  });

  it('has the four speech models, by id', () => {
    expect(modelCatalog.map((m) => m.info.id)).toEqual([
      'whisper-small',
      'gigaspeech2-thai',
      'sense-voice-small',
      'parakeet-tdt-0.6b-int8',
    ]);
    expect(modelCatalog.map((m) => m.info.engine)).toEqual([
      'whisper',
      'transducer',
      'sense_voice',
      'nemo_transducer',
    ]);
  });

  it('allows Parakeet, SenseVoice and the Thai model while recording, and not Whisper', () => {
    expect(modelCatalog.map((m) => [m.info.id, m.info.whileRecording === true])).toEqual([
      ['whisper-small', false],
      ['gigaspeech2-thai', true],
      ['sense-voice-small', true],
      ['parakeet-tdt-0.6b-int8', true],
    ]);
  });

  it('gives every file a checksum, a size and an https URL with a fixed revision', () => {
    for (const { files } of modelCatalog) {
      for (const file of files) {
        expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(file.bytes).toBeGreaterThan(0);
        expect(file.url).toMatch(/^https:\/\/huggingface\.co\/.+\/resolve\/[0-9a-f]{40}\//);
      }
    }
  });

  it('names only languages of the table', () => {
    const codes = new Set(languages.map((l) => l.code));
    for (const { info } of modelCatalog) {
      for (const code of info.languages) expect(codes.has(code)).toBe(true);
    }
  });

  it('has Whisper know every language, and Parakeet 25', () => {
    const byId = (id: string) => modelCatalog.find((m) => m.info.id === id)!.info;
    const whisper = byId('whisper-small');
    const parakeet = byId('parakeet-tdt-0.6b-int8');
    expect(whisper.languages).toHaveLength(languages.length);
    expect(parakeet.languages).toHaveLength(25);
  });

  it('keeps the Thai model’s bpe vocabulary under the name the engine looks for', () => {
    const thai = modelCatalog.find((m) => m.info.id === 'gigaspeech2-thai');
    expect(thai?.files.find((f) => f.role === 'bpe')?.name).toBe('bpe.vocab');
  });
});
