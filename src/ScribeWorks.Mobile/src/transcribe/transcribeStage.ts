import type { Stage } from '../core/pipeline/Pipeline';
import { transcribeAccepts } from '../core/pipeline/Pipeline';
import type { AudioDecoder } from '../core/audio/AudioDecoder';
import type { ModelStore } from '../core/transcribe/ModelStore';
import type { PowerPolicy } from '../core/transcribe/PowerPolicy';
import type { ThermalPolicy } from '../core/transcribe/ThermalPolicy';
import type { Transcriber } from '../core/transcribe/Transcriber';
import { countWords } from './countWords';

// D12: below this level, and not charging, transcription waits.
export const PAUSE_BELOW_LEVEL = 0.2;

export interface TranscribeStageDeps {
  transcriber: Transcriber;
  decoder: AudioDecoder;
  models: ModelStore;
  power: PowerPolicy;
  // Pauses transcription while the phone is hot; declared here, used once the thermal pause is built.
  thermal?: ThermalPolicy;
}

// Transcribes a queued or battery-paused recording. Segments are appended as they come, so a stop for any reason
// resumes from the last segment's end.
export function createTranscribeStage({
  transcriber,
  decoder,
  models,
  power,
}: TranscribeStageDeps): Stage {
  const lowOnPower = () => power.level < PAUSE_BELOW_LEVEL && !power.charging;
  return {
    name: 'transcribe',
    accepts: (rec) => transcribeAccepts.includes(rec.stage),
    async run(rec, { repo, signal, onProgress }) {
      if (rec.audioUri === null) throw new Error('The recording has no audio file.');
      if (lowOnPower()) {
        await repo.update(rec.id, { stage: 'paused_battery' });
        return;
      }
      await repo.update(rec.id, { stage: 'transcribing' });

      const done = await repo.segments(rec.id);
      const fromMs = done.at(-1)?.endMs ?? 0;
      const model = await models.ensure(models.selectedId(), () => {}, signal);

      // The transcriber ends its run when this aborts, which is how a low battery stops it between phrases.
      const stop = new AbortController();
      const abortOnSignal = () => stop.abort();
      signal.addEventListener('abort', abortOnSignal);
      let paused = false;
      const checkPower = () => {
        if (!paused && lowOnPower()) {
          paused = true;
          stop.abort();
        }
      };
      let appending: Promise<void> = Promise.resolve();
      try {
        const result = await transcriber.transcribe(rec, {
          decoder,
          model,
          language: models.language(),
          fromMs,
          signal: stop.signal,
          onSegment: (segment) => {
            appending = appending.then(() => repo.appendSegments(rec.id, [segment]));
            checkPower();
          },
          onProgress: (fraction) => {
            onProgress(fraction);
            checkPower();
          },
        });
        await appending;
        if (signal.aborted) throw new Error('Transcription was stopped.');
        if (paused) {
          await repo.update(rec.id, { stage: 'paused_battery' });
          return;
        }
        const words = (await repo.segments(rec.id)).reduce((n, s) => n + countWords(s.text), 0);
        await repo.update(rec.id, {
          stage: 'transcribed',
          progress: 1,
          words,
          language: result.language,
          engine: result.engine,
        });
      } finally {
        signal.removeEventListener('abort', abortOnSignal);
        await appending.catch(() => undefined);
      }
    },
  };
}
