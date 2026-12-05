import type { Transcriber } from '../core/transcribe/Transcriber';
import type { ModelFiles } from '../core/transcribe/ModelStore';
import { createPhraseSegmenter } from '../speech/phraseSegmenter';
import type { Decoder, Phrase } from '../speech/types';
import { countWords } from './countWords';

export interface SherpaTranscriberDeps {
  // Loads the engine for one model and language; the real one is createSherpaDecoder.
  createDecoder(model: ModelFiles, language: string): Promise<Decoder>;
}

// The language when the engine never reported one (a recording that was all silence).
const UNKNOWN_LANGUAGE = 'und';

// Pulls PCM from the decoder at fromMs, cuts it into phrases, decodes each and reports it as a segment. A signal that
// aborts ends the run between phrases and resolves with what was done so far; the caller knows why it aborted.
export function createSherpaTranscriber({ createDecoder }: SherpaTranscriberDeps): Transcriber {
  return {
    async transcribe(rec, { decoder, model, language, fromMs, signal, onSegment, onProgress }) {
      const engine = await createDecoder(model, language);
      try {
        const queue: Phrase[] = [];
        const segmenter = createPhraseSegmenter(fromMs, (phrase) => queue.push(phrase));
        let detected = '';
        let words = 0;

        const drain = async () => {
          for (let phrase = queue.shift(); phrase; phrase = queue.shift()) {
            const decoded = await engine.decode(phrase.samples);
            if (decoded.text) {
              words += countWords(decoded.text);
              detected ||= decoded.language;
              onSegment({
                startMs: Math.round(phrase.startedAtMs),
                endMs: Math.round(phrase.endedAtMs),
                text: decoded.text,
              });
            }
            if (rec.durationMs > 0)
              onProgress(Math.min(1, Math.max(0, phrase.endedAtMs / rec.durationMs)));
            if (signal.aborted) return;
          }
        };

        for await (const chunk of decoder.decode(rec.audioUri ?? '', { fromMs, signal })) {
          if (signal.aborted) break;
          segmenter.push(chunk.samples);
          await drain();
          if (signal.aborted) break;
        }
        if (!signal.aborted) {
          segmenter.flush();
          await drain();
        }
        return {
          language: detected || (language === 'detect' ? UNKNOWN_LANGUAGE : language),
          engine: `sherpa-onnx:${model.id}`,
          words,
        };
      } finally {
        await engine.release();
      }
    },
  };
}
