import type { Segment } from '../core/recordings/types';
import type { Transcriber } from '../core/transcribe/Transcriber';
import type { ModelFiles } from '../core/transcribe/ModelStore';
import { codesAt } from '../core/languages/spans';
import { cutAtTurns, speakerOf } from '../core/speakers/turnCut';
import { TARGET_RATE, createPhraseSegmenter } from '../speech/phraseSegmenter';
import type { Decoder, Phrase } from '../speech/types';
import { countWords } from './countWords';

export interface SherpaTranscriberDeps {
  // Loads the engine for one model; the real one is createSherpaDecoder.
  createDecoder(model: ModelFiles): Promise<Decoder>;
}

// The language when the engine never reported one (a recording that was all silence).
const UNKNOWN_LANGUAGE = 'und';

const sampleAt = (ms: number) => Math.round((ms * TARGET_RATE) / 1000);

// Pulls PCM from the decoder at fromMs, cuts it into phrases, decodes each and reports it as a segment. A signal that
// aborts ends the run between phrases and resolves with what was done so far; the caller knows why it aborted.
// What a recording's `engine` calls the way it was transcribed: on this phone, at OpenRouter, or on the server.
const engineKind = (engine: ModelFiles['engine']) =>
  engine === 'openrouter' || engine === 'server' ? engine : 'sherpa-onnx';

export function createSherpaTranscriber({ createDecoder }: SherpaTranscriberDeps): Transcriber {
  return {
    async transcribe(
      rec,
      { decoder, model, languages, fromMs, turns, signal, onSegment, onProgress },
    ) {
      const engine = await createDecoder(model);
      try {
        const queue: Phrase[] = [];
        const segmenter = createPhraseSegmenter(fromMs, (phrase) => queue.push(phrase));
        let detected = '';
        let words = 0;

        const drain = async () => {
          for (let phrase = queue.shift(); phrase; phrase = queue.shift()) {
            const pieces = turns
              ? cutAtTurns({ startMs: phrase.startedAtMs, endMs: phrase.endedAtMs }, turns)
              : [{ startMs: phrase.startedAtMs, endMs: phrase.endedAtMs }];
            for (const piece of pieces) {
              const samples =
                pieces.length === 1
                  ? phrase.samples
                  : phrase.samples.subarray(
                      sampleAt(piece.startMs - phrase.startedAtMs),
                      sampleAt(piece.endMs - phrase.startedAtMs),
                    );
              const decoded = await engine.decode(samples, codesAt(languages, piece.startMs));
              if (!decoded.text) continue;
              words += countWords(decoded.text);
              detected ||= decoded.language;
              const segment: Segment = {
                startMs: Math.round(piece.startMs),
                endMs: Math.round(piece.endMs),
                text: decoded.text,
              };
              if (decoded.language) segment.language = decoded.language;
              if (turns) segment.speaker = speakerOf(piece.startMs, piece.endMs, turns);
              onSegment(segment);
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
          language: detected || languages[0]?.codes[0] || UNKNOWN_LANGUAGE,
          engine: `${engineKind(model.engine)}:${model.id}`,
          words,
        };
      } finally {
        await engine.release();
      }
    },
  };
}
