import type { HeadStarts } from '../core/headStart/HeadStart';
import type { Stage } from '../core/pipeline/Pipeline';
import { transcribeAccepts } from '../core/pipeline/Pipeline';
import { transcriptionMayStart } from '../core/speakers/speakerState';
import type { AudioDecoder } from '../core/audio/AudioDecoder';
import type { TranscriptionRun } from '../core/recordings/types';
import type { ModelStore } from '../core/transcribe/ModelStore';
import type { PowerPolicy } from '../core/transcribe/PowerPolicy';
import type { ThermalPolicy } from '../core/transcribe/ThermalPolicy';
import type { Transcriber } from '../core/transcribe/Transcriber';
import { recordingSpans } from '../core/transcribe/modelLanguages';
import { mainLanguage } from '../core/languages/heard';
import { countWords } from './countWords';

// D12: below this level, and not charging, transcription waits.
export const PAUSE_BELOW_LEVEL = 0.2;

export interface TranscribeStageDeps {
  transcriber: Transcriber;
  decoder: AudioDecoder;
  models: ModelStore;
  power: PowerPolicy;
  // Pauses transcription while the phone is hot.
  thermal?: ThermalPolicy;
  // What the head start did while recording.
  headStarts: HeadStarts;
  // The app and OS versions written with a finished transcription (D32).
  device?: { appVersion?: string; osVersion?: string };
  // The finish time, ISO 8601 with an offset. Defaults to the clock.
  now?: () => string;
}

// Transcribes a queued or battery-paused recording. Segments are appended as they come, so a stop for any reason
// resumes from the last segment's end.
export function createTranscribeStage({
  transcriber,
  decoder,
  models,
  power,
  thermal,
  device,
  now = () => new Date().toISOString(),
}: TranscribeStageDeps): Stage {
  const lowOnPower = () => power.level < PAUSE_BELOW_LEVEL && !power.charging;
  const tooHot = () => thermal?.hot === true;
  return {
    name: 'transcribe',
    accepts: (rec) => transcribeAccepts(rec) && transcriptionMayStart(rec),
    async run(rec, { repo, signal, onProgress }) {
      if (rec.audioUri === null) throw new Error('The recording has no audio file.');
      // The store answers 'missing' for every model until its start-up scan has run, so nothing is decided before.
      await models.whenLoaded();
      const done = await repo.segments(rec.id);
      // D33: a resume finishes with the model the transcription started with. When that model is gone from the phone
      // and there are lines, they are cleared and it starts again with the selected one.
      const started = rec.transcription;
      const startedReady =
        started !== undefined &&
        models.catalog().some((entry) => entry.id === started.modelId) &&
        models.state(started.modelId).status === 'ready';
      const restarted = started !== undefined && !startedReady && done.length > 0;
      if (restarted) await repo.clearSegments(rec.id);
      const selected = startedReady ? started.modelId : models.selectedId();
      // The counters of a run that is still going carry on, lines or not; a new run (first upload, or Transcribe
      // again, which clears the row's run) or a restart on another model starts at nothing.
      let run: TranscriptionRun =
        started !== undefined && !restarted
          ? { ...started, modelId: selected }
          : { modelId: selected, transcribingMs: 0, heatPauses: 0, batteryPauses: 0 };
      // Kicks re-run a row that is already paused; only the move into a pause counts.
      if (lowOnPower()) {
        if (rec.stage !== 'paused_battery') run = { ...run, batteryPauses: run.batteryPauses + 1 };
        await repo.update(rec.id, { stage: 'paused_battery', transcription: run });
        return;
      }
      if (tooHot()) {
        if (rec.stage !== 'paused_hot') run = { ...run, heatPauses: run.heatPauses + 1 };
        await repo.update(rec.id, { stage: 'paused_hot', transcription: run });
        return;
      }
      await repo.update(rec.id, { stage: 'transcribing', transcription: run });

      const fromMs = restarted ? 0 : (done.at(-1)?.endMs ?? 0);
      // Only a row whose speakers are found has turns to cut at (D5); skipped, failed and old rows transcribe as before.
      const turns = rec.speakers?.state === 'done' ? await repo.turns(rec.id) : undefined;
      const model = await models.ensure(selected, () => {}, signal);
      // A row without spans (made before several languages, or a lock-screen start) takes the list's languages (D9).
      const info = models.catalog().find((entry) => entry.id === selected);
      const languages =
        rec.languages ??
        (info ? recordingSpans(models.languages(), info) : [{ fromMs: 0, codes: [] }]);
      // Written to the row so every later step (and the upload) reads the spans this run used.
      if (!rec.languages) await repo.update(rec.id, { languages });

      // The transcriber ends its run when this aborts, which is how a low battery stops it between phrases.
      const stop = new AbortController();
      const abortOnSignal = () => stop.abort();
      signal.addEventListener('abort', abortOnSignal);
      // Why the run stopped. A low battery outranks heat: it can start while a hot stop is already in progress.
      let paused: 'battery' | 'hot' | null = null;
      const checkPower = () => {
        if (lowOnPower() && paused !== 'battery') {
          paused = 'battery';
          stop.abort();
        } else if (paused === null && tooHot()) {
          paused = 'hot';
          stop.abort();
        }
      };
      let appending: Promise<void> = Promise.resolve();
      // A transcriber that throws loses this run's decode time (the result never arrives); that is the one known gap.
      try {
        const result = await transcriber.transcribe(rec, {
          decoder,
          model,
          languages,
          fromMs,
          turns,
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
        run = {
          ...run,
          transcribingMs: run.transcribingMs + result.decodeMs,
          vocabularyHints: (run.vocabularyHints ?? false) || result.vocabularyHints,
        };
        // A stop from outside (a locked-sync window ending, the app coming to the front) keeps the time spent.
        if (signal.aborted) {
          await repo.update(rec.id, { transcription: run });
          throw new Error('Transcription was stopped.');
        }
        run = {
          ...run,
          ...(paused === 'battery' ? { batteryPauses: run.batteryPauses + 1 } : {}),
          ...(paused === 'hot' ? { heatPauses: run.heatPauses + 1 } : {}),
        };
        if (paused) {
          await repo.update(rec.id, {
            stage: paused === 'battery' ? 'paused_battery' : 'paused_hot',
            transcription: run,
          });
          return;
        }
        // The main language comes from every line, including those of an earlier run that was stopped (D6).
        const lines = await repo.segments(rec.id);
        const words = lines.reduce((n, s) => n + countWords(s.text), 0);
        await repo.update(rec.id, {
          stage: 'transcribed',
          progress: 1,
          words,
          language: mainLanguage(lines, languages),
          engine: result.engine,
          transcription: {
            ...run,
            finishedAt: now(),
            ...(info?.fileVersion ? { modelFileVersion: info.fileVersion } : {}),
            ...(device ?? {}),
          },
        });
      } finally {
        signal.removeEventListener('abort', abortOnSignal);
        await appending.catch(() => undefined);
      }
    },
  };
}
