import type { Segment } from '../core/recordings/types';
import type { Transcriber } from '../core/transcribe/Transcriber';
import type { ModelFiles } from '../core/transcribe/ModelStore';
import { speakerOf } from '../core/speakers/turnCut';
import { phraseCapMs } from '../speech/phraseCap';
import { createPhraseSegmenter, TARGET_RATE } from '../speech/phraseSegmenter';
import type { Decoder, Phrase } from '../speech/types';
import type { PcmChunk } from '../core/audio/AudioDecoder';
import { createAfterDecode } from './afterDecode';
import { decodePhrase } from './decodePhrase';
import { countWords } from './countWords';

export interface SherpaTranscriberDeps {
  // Loads the engine for one model; the real one is createSherpaDecoder.
  createDecoder(model: ModelFiles): Promise<Decoder>;
}

// The language when the engine never reported one (a recording that was all silence).
const UNKNOWN_LANGUAGE = 'und';

// How much audio before the switch-over the phrase finder listens to.
const WARM_MS = 10_000;

// Pulls PCM from the decoder at fromMs, cuts it into phrases, decodes each piece and reports what survives the
// after-decode step as segments. A signal that aborts ends the run after the piece being decoded, delivers the lines
// still held and resolves with what was done so far; the caller knows why it aborted. Any other error propagates and
// the held lines are not delivered.
export function createSherpaTranscriber({ createDecoder }: SherpaTranscriberDeps): Transcriber {
  return {
    async transcribe(
      rec,
      {
        decoder,
        model,
        languages,
        fromMs,
        headStart,
        turns,
        cutTurns,
        signal,
        onSegment,
        onProgress,
      },
    ) {
      const engine = await createDecoder(model);
      try {
        const queue: Phrase[] = [];
        // Times can be fractional (turn cuts fall on half milliseconds); the lines and the read start are whole ms.
        const readFromMs = headStart ? Math.round(headStart.coveredToMs) : fromMs;
        const segmenter = createPhraseSegmenter(
          readFromMs,
          (phrase) => queue.push(phrase),
          phraseCapMs(model.id),
        );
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
            const decoded = await decodePhrase({
              engine,
              phrase,
              turns,
              cutTurns,
              languages,
              modelId: model.id,
              onPiece: (piece) => {
                const segment: Segment = {
                  startMs: Math.round(piece.startMs),
                  endMs: Math.round(piece.endMs),
                  text: piece.text,
                };
                if (piece.language) segment.language = piece.language;
                if (turns) segment.speaker = speakerOf(piece.startMs, piece.endMs, turns);
                after.push({ segment, levelDb: piece.levelDb });
              },
              keepGoing: () => !signal.aborted,
            });
            decodeMs += decoded.decodeMs;
            if (rec.durationMs > 0)
              onProgress(Math.min(1, Math.max(0, phrase.endedAtMs / rec.durationMs)));
            if (signal.aborted) return;
          }
        };

        try {
          if (headStart) {
            if (rec.durationMs > 0)
              onProgress(Math.min(1, Math.max(0, headStart.coveredToMs / rec.durationMs)));
            // The joiner is not flushed after the pieces, so a line can join across the switch-over.
            for (const piece of headStart.pieces) {
              if (signal.aborted) break;
              const segment: Segment = {
                startMs: Math.round(piece.startMs),
                endMs: Math.round(piece.endMs),
                text: piece.text,
              };
              if (piece.language) segment.language = piece.language;
              if (turns) segment.speaker = speakerOf(piece.startMs, piece.endMs, turns);
              after.push({ segment, levelDb: piece.levelDb });
            }
          }
          // From the middle of a recording the phrase finder does not know the room yet: it listens to the audio just before
          // the switch-over for its noise level, and cuts no phrase from it.
          const warmMs = headStart ? Math.min(WARM_MS, readFromMs) : 0;
          // Nothing left to read when the switch-over is at or past the end.
          const atEnd =
            headStart !== undefined && rec.durationMs > 0 && readFromMs >= rec.durationMs;
          const chunks = atEnd
            ? (async function* (): AsyncGenerator<PcmChunk> {})()
            : decoder.decode(rec.audioUri ?? '', { fromMs: readFromMs - warmMs, signal });
          for await (const chunk of chunks) {
            if (signal.aborted) break;
            const before = Math.max(
              0,
              Math.min(
                chunk.samples.length,
                Math.round(((readFromMs - chunk.startMs) * TARGET_RATE) / 1000),
              ),
            );
            if (headStart && before > 0) segmenter.warm(chunk.samples.subarray(0, before));
            segmenter.push(headStart ? chunk.samples.subarray(before) : chunk.samples);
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
          engine: `sherpa-onnx:${model.id}`,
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
