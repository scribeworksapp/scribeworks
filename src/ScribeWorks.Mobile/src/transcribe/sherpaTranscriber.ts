import type { Segment } from '../core/recordings/types';
import type { Transcriber } from '../core/transcribe/Transcriber';
import type { ModelFiles } from '../core/transcribe/ModelStore';
import { codesAt } from '../core/languages/spans';
import { cutAtTurns, speakerOf } from '../core/speakers/turnCut';
import { phraseGain } from '../speech/phraseGain';
import { phraseLevelDb } from '../speech/phraseLevel';
import { TARGET_RATE, createPhraseSegmenter } from '../speech/phraseSegmenter';
import { decodeWithRetry } from '../speech/thinRetry';
import type { Decoder, Phrase } from '../speech/types';
import { createAfterDecode } from './afterDecode';
import { countWords } from './countWords';

export interface SherpaTranscriberDeps {
  // Loads the engine for one model; the real one is createSherpaDecoder.
  createDecoder(model: ModelFiles): Promise<Decoder>;
}

// The language when the engine never reported one (a recording that was all silence).
const UNKNOWN_LANGUAGE = 'und';

const sampleAt = (ms: number) => Math.round((ms * TARGET_RATE) / 1000);

// What a recording's `engine` calls the way it was transcribed: on this phone, at OpenRouter, or on the server.
const engineKind = (engine: ModelFiles['engine']) =>
  engine === 'openrouter' || engine === 'server' ? engine : 'sherpa-onnx';

// Pulls PCM from the decoder at fromMs, cuts it into phrases, decodes each piece and reports what survives the
// after-decode step as segments. A signal that aborts ends the run after the piece being decoded, delivers the lines
// still held and resolves with what was done so far; the caller knows why it aborted. Any other error propagates and
// the held lines are not delivered.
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
        let decodeMs = 0;
        const after = createAfterDecode((segment) => {
          words += countWords(segment.text);
          detected ||= segment.language ?? '';
          onSegment(segment);
        });

        const drain = async () => {
          for (let phrase = queue.shift(); phrase; phrase = queue.shift()) {
            const pieces = turns
              ? cutAtTurns({ startMs: phrase.startedAtMs, endMs: phrase.endedAtMs }, turns)
              : [{ startMs: phrase.startedAtMs, endMs: phrase.endedAtMs }];
            for (const piece of pieces) {
              const raw =
                pieces.length === 1
                  ? phrase.samples
                  : phrase.samples.subarray(
                      sampleAt(piece.startMs - phrase.startedAtMs),
                      sampleAt(piece.endMs - phrase.startedAtMs),
                    );
              const codes = codesAt(languages, piece.startMs);
              const decoded = await decodeWithRetry(
                (samples) => engine.decode(samples, codes),
                raw,
                phraseGain(raw),
                model.id,
              );
              decodeMs += decoded.ms;
              if (decoded.text) {
                const segment: Segment = {
                  startMs: Math.round(piece.startMs),
                  endMs: Math.round(piece.endMs),
                  text: decoded.text,
                };
                if (decoded.language) segment.language = decoded.language;
                if (turns) segment.speaker = speakerOf(piece.startMs, piece.endMs, turns);
                after.push({ segment, levelDb: phraseLevelDb(raw) });
              }
              if (signal.aborted) break;
            }
            if (rec.durationMs > 0)
              onProgress(Math.min(1, Math.max(0, phrase.endedAtMs / rec.durationMs)));
            if (signal.aborted) return;
          }
        };

        try {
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
        } catch (error) {
          if (!signal.aborted) throw error;
        }
        after.flush();
        return {
          language: detected || languages[0]?.codes[0] || UNKNOWN_LANGUAGE,
          engine: `${engineKind(model.engine)}:${model.id}`,
          words,
          decodeMs,
          vocabularyHints: engine.hotwords === true,
        };
      } finally {
        await engine.release();
      }
    },
  };
}
