import type { Diarizer, WindowAudio, WindowResult } from '../core/speakers/Diarizer';
import { abortError, loadDiarizationBinding, requireDiarizationBinding } from './sherpaDiarization';

// C1 settings: a speaker's centroid is the mean of up to 20 of its longest turns of at least 1 s.
const CENTROID_TURNS = 20;
const CENTROID_MIN_TURN_SECONDS = 1;
const SAMPLE_RATE = 16_000;

let nextRequest = 0;
const SAMPLES_PER_MS = 16;

const toMs = (window: WindowAudio, seconds: number) =>
  Math.min(window.endMs, Math.max(window.startMs, window.startMs + Math.round(seconds * 1000)));

// C1 Diarizer over the patched react-native-sherpa-onnx: one native sample buffer per window, released when the window
// is done, so only one window's samples are held at a time.
export function createNativeDiarizer(): Diarizer {
  return {
    available: async () => (await loadDiarizationBinding()) !== null,
    diarizeWindow: async (window, options, onProgress, signal) => {
      if (signal.aborted) throw abortError();
      const native = await requireDiarizationBinding();
      // A missing role reaches the binding as an empty path, which it rejects with its own "not found" message (the
      // Android helper checks both files exist before it builds the native object).
      const segmentation = options.models.files.segmentation ?? '';
      const embedding = options.models.files.embedding ?? '';

      // The window's length in samples sizes the Android buffer once.
      const buffer = new native.SampleBuffer(
        undefined,
        (window.endMs - window.startMs) * SAMPLES_PER_MS,
      );
      let extractor: Awaited<ReturnType<typeof native.createExtractor>> | null = null;

      nextRequest += 1;
      const requestId = `window-${window.index}-${Date.now()}-${nextRequest}`;
      let onAbort: (() => void) | null = null;
      let diarizing = false;
      // sherpa-onnx 1.12.35 cannot stop a native run, so an abort rejects at once and the native run finishes in the
      // background; cancelDiarization makes the binding discard its late result.
      const aborted = new Promise<never>((_resolve, reject) => {
        onAbort = () => {
          if (diarizing) void native.cancelDiarization(requestId).catch(() => undefined);
          reject(abortError());
        };
        signal.addEventListener('abort', onAbort, { once: true });
      });
      aborted.catch(() => undefined);
      const unlessAborted = <T>(work: Promise<T>): Promise<T> => {
        work.catch(() => undefined);
        return Promise.race([work, aborted]);
      };
      try {
        for await (const chunk of window.chunks) {
          if (signal.aborted) throw abortError();
          await buffer.append(chunk.samples);
        }
        if (signal.aborted) throw abortError();

        diarizing = true;
        const diarized = await unlessAborted(
          native.diarizeBuffer(buffer, {
            requestId,
            segmentationModel: segmentation,
            embeddingModel: embedding,
            numClusters: options.expectedSpeakers,
            threshold: options.threshold,
            numThreads: options.threads,
            onProgress: (processed, total) =>
              onProgress(total > 0 ? Math.min(1, Math.max(0, processed / total)) : 0),
          }),
        );
        diarizing = false;

        // After the run, so the embedding model is not loaded twice while it works.
        extractor = await native.createExtractor(embedding, options.threads);
        const centroids = await unlessAborted(
          native.speakerCentroids(extractor.handle, buffer, diarized.turns, {
            sampleRate: SAMPLE_RATE,
            maxTurnsPerSpeaker: CENTROID_TURNS,
            minTurnSeconds: CENTROID_MIN_TURN_SECONDS,
          }),
        );
        if (signal.aborted) throw abortError();

        const speechMs = new Map<number, number>();
        for (const turn of diarized.turns) {
          const ms = toMs(window, turn.end) - toMs(window, turn.start);
          speechMs.set(turn.speaker, (speechMs.get(turn.speaker) ?? 0) + ms);
        }
        const result: WindowResult = {
          index: window.index,
          startMs: window.startMs,
          endMs: window.endMs,
          turns: diarized.turns.map((turn) => ({
            startMs: toMs(window, turn.start),
            endMs: toMs(window, turn.end),
            local: turn.speaker,
          })),
          speakers: [...speechMs].map(([local, ms]) => ({
            local,
            centroid: centroids.get(local) ?? null,
            speechMs: ms,
          })),
        };
        onProgress(1);
        return result;
      } finally {
        if (onAbort) signal.removeEventListener('abort', onAbort);
        if (extractor) await native.release(extractor.handle).catch(() => undefined);
        await buffer.release().catch(() => undefined);
      }
    },
  };
}
