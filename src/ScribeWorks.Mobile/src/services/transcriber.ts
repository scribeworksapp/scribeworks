import type { Transcriber } from '../core/transcribe/Transcriber';
import type { VocabularyStore } from '../core/vocabulary/VocabularyStore';
import { createSherpaDecoder } from '../speech/createSherpaDecoder';
import { expoHotwordFiles } from '../speech/expoHotwordFiles';
import { createSherpaTranscriber } from '../transcribe/sherpaTranscriber';

// Each new transcription loads the stored vocabulary when its decoder is created (D7): a decoder already running is
// never changed, and Whisper ignores the words.
export function createTranscriber(vocabularyStore: VocabularyStore): Transcriber {
  return createSherpaTranscriber({
    createDecoder: async (model, language) => {
      const stored = await vocabularyStore.load();
      return createSherpaDecoder(model, language, {
        words: stored?.hotwords ?? [],
        files: expoHotwordFiles,
      });
    },
  });
}
