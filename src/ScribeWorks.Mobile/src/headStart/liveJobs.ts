import type { HeadStartPiece } from '../core/headStart/HeadStart';
import type { LiveJobs } from '../core/headStart/LiveJobs';
import type { EngineTurn } from '../core/headStart/engineTurn';
import type { Diarizer } from '../core/speakers/Diarizer';
import { JOIN_THRESHOLD } from '../core/speakers/speakerTuning';
import type { DownloadedFiles, ModelFiles, ModelState } from '../core/transcribe/ModelStore';
import { phraseCapMs } from '../speech/phraseCap';
import { createPhraseSegmenter } from '../speech/phraseSegmenter';
import type { Decoder, Phrase } from '../speech/types';
import { decodePhrase } from '../transcribe/decodePhrase';
import type { LiveAudioReader } from './liveAudioReader';

const THREADS = 2;

// What the jobs use of a model store: the speaker models and the speech models both fit.
interface ModelsOnPhone<F> {
  whenLoaded(): Promise<void>;
  state(id: string): ModelState;
  ensure(id: string, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<F>;
}

export interface HeadStartLiveJobsDeps {
  // The plain diarizer: the jobs take the turn themselves, as 'live'.
  diarizer: Diarizer;
  turn: EngineTurn;
  models: ModelsOnPhone<ModelFiles>;
  speakerModels: ModelsOnPhone<DownloadedFiles> & { selectedId(): string };
  reader: LiveAudioReader;
  createDecoder(model: ModelFiles): Promise<Decoder>;
}

// ensure() downloads what is missing, and a model is hundreds of MB: so the model has to be on the phone already.
async function readyFiles<F>(store: ModelsOnPhone<F>, id: string): Promise<F> {
  await store.whenLoaded();
  if (store.state(id).status !== 'ready') throw new Error(`The model ${id} is not on the phone`);
  return store.ensure(id, () => {}, new AbortController().signal);
}

export function createLiveJobs(deps: HeadStartLiveJobsDeps): LiveJobs {
  const { diarizer, turn, models, speakerModels, reader, createDecoder } = deps;
  return {
    findSpeakers(audio, window, mayStart) {
      return turn.run('live', null, async () => {
        if (!mayStart()) return null;
        const files = await readyFiles(speakerModels, speakerModels.selectedId());
        const source = await reader.open(audio);
        try {
          return await diarizer.diarizeWindow(
            {
              index: window.index,
              startMs: window.startMs,
              endMs: window.endMs,
              chunks: source.read(window.startMs, window.endMs),
            },
            { models: files, threshold: JOIN_THRESHOLD, threads: THREADS },
            () => {},
            new AbortController().signal,
          );
        } finally {
          source.close();
        }
      });
    },

    transcription(modelId, fromMs) {
      const queue: Phrase[] = [];
      // The open phrase waits inside the segmenter between calls; the audio read so far is `readToMs`.
      const segmenter = createPhraseSegmenter(
        fromMs,
        (phrase) => queue.push(phrase),
        phraseCapMs(modelId),
      );
      let readToMs = fromMs;
      let coveredToMs = fromMs;

      return {
        advance(input) {
          return turn.run('live', null, async () => {
            const pieces: HeadStartPiece[] = [];
            const nothing = { pieces, coveredToMs, decodeMs: 0, vocabularyHints: false };
            if (input.toMs <= readToMs || !input.keepGoing()) return nothing;
            const files = await readyFiles(models, modelId);
            const source = await reader.open(input.audio);
            try {
              const engine = await createDecoder(files);
              try {
                let going = true;
                let decodeMs = 0;
                const drain = async () => {
                  for (let phrase = queue.shift(); phrase && going; phrase = queue.shift()) {
                    const decoded = await decodePhrase({
                      engine,
                      phrase,
                      turns: input.turns,
                      cutTurns: input.cutTurns,
                      languages: input.languages,
                      modelId,
                      onPiece: (piece) => pieces.push(piece),
                      keepGoing: () => (going = input.keepGoing()),
                    });
                    decodeMs += decoded.decodeMs;
                    coveredToMs = going ? phrase.endedAtMs : decoded.stoppedAtMs;
                  }
                };
                for await (const chunk of source.read(readToMs, input.toMs)) {
                  segmenter.push(chunk.samples);
                  readToMs = chunk.startMs + chunk.samples.length / 16;
                  await drain();
                  // A long silent stretch decodes nothing, so keepGoing is also asked once per chunk read.
                  if (!going || !(going = input.keepGoing())) break;
                }
                return { pieces, coveredToMs, decodeMs, vocabularyHints: engine.hotwords === true };
              } finally {
                await engine.release();
              }
            } finally {
              source.close();
            }
          });
        },
      };
    },
  };
}
