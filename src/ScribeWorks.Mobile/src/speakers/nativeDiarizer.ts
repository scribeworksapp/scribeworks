import type { Diarizer, WindowAudio, WindowResult } from '../core/speakers/Diarizer';
import { abortError, loadDiarizationBinding, requireDiarizationBinding } from './sherpaDiarization';

// C1 settings: a speaker's centroid is the mean of up to 20 of its longest turns of at least 1 s.
const CENTROID_TURNS = 20;
const CENTROID_MIN_TURN_SECONDS = 1;
const SAMPLE_RATE = 16_000;

let nextRequest = 0;

const toMs = (window: WindowAudio, seconds: number) =>
  Math.min(window.endMs, Math.max(window.startMs, window.startMs + Math.round(seconds * 1000)));

// C1 Diarizer over the patched react-native-sherpa-onnx: one native sample buffer per window, released when the window
// is done, so a window's samples are never held twice and never on the Java heap.
export function createNativeDiarizer(): Diarizer {
  return {
    available: async () => (await loadDiarizationBinding()) !== null,
    diarizeWindow: async (window, options, onProgress, signal) => {
      if (signal.aborted) throw abortError();
      const native = await requireDiarizationBinding();
      // A missing role reaches the binding as an empty path, which it rejects with its own "not found" message.
      const segmentation = options.models.files.segmentation ?? '';
      const embedding = options.models.files.embedding ?? '';

      const buffer = new native.SampleBuffer();
      let extractor: Awaited<ReturnType<typeof native.createExtractor>> | null = null;
      try {
        for await (const chunk of window.chunks) {
          if (signal.aborted) throw abortError();
          await buffer.append(chunk.samples);
        }
        if (signal.aborted) throw abortError();
        extractor = await native.createExtractor(embedding, options.threads);
        if (signal.aborted) throw abortError();

        nextRequest += 1;
        const requestId = `window-${window.index}-${nextRequest}`;
        const cancel = () => {
          void native.cancelDiarization(requestId).catch(() => undefined);
        };
        signal.addEventListener('abort', cancel, { once: true });
        let diarized;
        try {
          diarized = await native.diarizeBuffer(buffer, {
            requestId,
            segmentationModel: segmentation,
            embeddingModel: embedding,
            numClusters: options.expectedSpeakers,
            threshold: options.threshold,
            numThreads: options.threads,
            onProgress: (processed, total) =>
              onProgress(total > 0 ? Math.min(1, Math.max(0, processed / total)) : 0),
          });
        } catch (error) {
          if (signal.aborted) throw abortError();
          throw error;
        } finally {
          signal.removeEventListener('abort', cancel);
        }
        if (signal.aborted) throw abortError();

        const centroids = await native.speakerCentroids(extractor.handle, buffer, diarized.turns, {
          sampleRate: SAMPLE_RATE,
          maxTurnsPerSpeaker: CENTROID_TURNS,
          minTurnSeconds: CENTROID_MIN_TURN_SECONDS,
        });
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
        if (extractor) await native.release(extractor.handle).catch(() => undefined);
        await buffer.release().catch(() => undefined);
      }
    },
  };
}
