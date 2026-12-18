import type { CloudKeyStore } from '../core/transcribe/CloudKeyStore';
import type { Transcriber } from '../core/transcribe/Transcriber';
import type { TranscriptionApi } from '../core/transcribe/TranscriptionApi';
import type { VocabularyStore } from '../core/vocabulary/VocabularyStore';
import { cloudCatalog } from '../models/cloudCatalog';
import { createOpenRouterDecoder } from '../speech/createOpenRouterDecoder';
import { createServerDecoder } from '../speech/createServerDecoder';
import { createSherpaDecoder } from '../speech/createSherpaDecoder';
import { expoHotwordFiles } from '../speech/expoHotwordFiles';
import { createSherpaTranscriber } from '../transcribe/sherpaTranscriber';

// Each new transcription loads the stored vocabulary when its decoder is created (D7): a decoder already running is
// never changed, and Whisper ignores the words. A cloud model reads the OpenRouter key at the same moment, so a removed
// key stops the next run with a message instead of sending audio without it. The server's own model is called with the
// phone's sign-in, read at the same moment.
export function createTranscriber(
  vocabularyStore: VocabularyStore,
  cloudKey: CloudKeyStore,
  transcription: TranscriptionApi,
): Transcriber {
  return createSherpaTranscriber({
    createDecoder: async (model) => {
      if (model.engine === 'server') return createServerDecoder({ api: transcription });
      if (model.engine === 'openrouter') {
        const remote = cloudCatalog.find((entry) => entry.info.id === model.id)?.info.remoteModel;
        if (!remote) throw new Error(`Unknown OpenRouter model ${model.id}`);
        const key = await cloudKey.load();
        if (!key) throw new Error('Add your OpenRouter key in Settings › Speech model.');
        return createOpenRouterDecoder({ key, model: remote });
      }
      const stored = await vocabularyStore.load();
      return createSherpaDecoder(model, {
        words: stored?.hotwords ?? [],
        files: expoHotwordFiles,
      });
    },
  });
}
