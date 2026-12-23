import type { ModelFiles } from '../core/transcribe/ModelStore';
import type { Transcriber } from '../core/transcribe/Transcriber';
import type { VocabularyStore } from '../core/vocabulary/VocabularyStore';
import { createSherpaDecoder } from '../speech/createSherpaDecoder';
import { expoHotwordFiles } from '../speech/expoHotwordFiles';
import type { Decoder } from '../speech/types';
import { createSherpaTranscriber } from '../transcribe/sherpaTranscriber';

// Each new decoder loads the stored vocabulary when it is created (D7): a decoder already running is never changed, and
// Whisper ignores the words. The transcriber and the head start's jobs both create theirs here.
export function createVocabularyDecoder(
  vocabularyStore: VocabularyStore,
): (model: ModelFiles) => Promise<Decoder> {
  return async (model) => {
    const stored = await vocabularyStore.load();
    return createSherpaDecoder(model, {
      words: stored?.hotwords ?? [],
      files: expoHotwordFiles,
    });
  };
}

export function createTranscriber(vocabularyStore: VocabularyStore): Transcriber {
  return createSherpaTranscriber({ createDecoder: createVocabularyDecoder(vocabularyStore) });
}
