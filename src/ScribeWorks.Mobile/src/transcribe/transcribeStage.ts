import { HEAD_START_SLACK_MS, type HeadStart, type HeadStarts } from '../core/headStart/HeadStart';
import type { Stage } from '../core/pipeline/Pipeline';
import { transcribeAccepts } from '../core/pipeline/Pipeline';
import { transcriptionMayStart } from '../core/speakers/speakerState';
import { cutTurnsFor } from '../core/speakers/speakerVersion';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import { FOLD_MIN_SECONDS, FOLD_MIN_SHARE } from '../core/speakers/speakerTuning';
import type { AudioDecoder } from '../core/audio/AudioDecoder';
import type { TranscriptionRun } from '../core/recordings/types';
import type { ModelStore } from '../core/transcribe/ModelStore';
import type { PowerPolicy } from '../core/transcribe/PowerPolicy';
import type { ThermalPolicy } from '../core/transcribe/ThermalPolicy';
import type { Transcriber } from '../core/transcribe/Transcriber';
import { recordingSpans } from '../core/transcribe/modelLanguages';
import { mainLanguage } from '../core/languages/heard';
import { countWords } from './countWords';
import { dropChangedLanguages, pickSwitchOver } from './switchOver';
import type { HeadStartCover } from './switchOver';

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
  // The speaker windows saved on the phone.
  windows: SpeakerWindowStore;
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
  headStarts,
  windows,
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
      // Where the rule only names the speakers, the audio is cut at the join without it, of the saved windows again.
      // Windows that can't be read leave the cuts at the stored turns.
      const cutTurns = turns
        ? await windows
            .load(rec.id)
            .then((found) =>
              cutTurnsFor(selected, found, {
                numClusters: rec.speakers?.expected ?? null,
                minShare: FOLD_MIN_SHARE,
                minSeconds: FOLD_MIN_SECONDS,
              }),
            )
            .catch(() => undefined)
        : undefined;
      const model = await models.ensure(selected, () => {}, signal);
      // A row without spans (made before several languages, or a lock-screen start) takes the list's languages (D9).
      const info = models.catalog().find((entry) => entry.id === selected);
      const languages =
        rec.languages ??
        (info ? recordingSpans(models.languages(), info) : [{ fromMs: 0, codes: [] }]);
      // Written to the row so every later step (and the upload) reads the spans this run used.
      if (!rec.languages) await repo.update(rec.id, { languages });

      // What was decoded while recording is asked for by a run with no lines yet. It is never asked for inside an engine
      // turn: the wait is for a job that holds one.
      let head: HeadStart | null = null;
      // A record is used once: a run that starts with lines (after a kill, say) never reads it, and drops it.
      if (!restarted && done.length > 0) await headStarts.clear(rec.externalId);
      if (restarted || done.length === 0) {
        head = await headStarts.finish(rec.externalId, signal);
        // A recording deleted while we waited is not written to again.
        const row = await repo.get(rec.id);
        if (!row || row.deletedAt) {
          if (head) await headStarts.clear(rec.externalId);
          return;
        }
      }
      // The record is used only when it fits this run; otherwise it is dropped and the run is as without one.
      let handOver: HeadStartCover | undefined;
      if (head) {
        const longest = rec.durationMs + HEAD_START_SLACK_MS;
        const fits =
          head.modelId === selected &&
          head.cut === (turns ? 'turns' : 'none') &&
          head.coveredToMs <= longest &&
          (head.pieces.at(-1)?.endMs ?? 0) <= longest;
        if (fits) handOver = pickSwitchOver(dropChangedLanguages(head, languages));
        else {
          await headStarts.clear(rec.externalId);
          head = null;
        }
      }
      // The record's decode time and hints are counted in the run that spends its pieces; a run that leaves the record
      // for the next one counts nothing, so they are counted once.
      const withHead = (r: TranscriptionRun): TranscriptionRun => {
        if (!head || !handOver?.pieces.length) return r;
        return {
          ...r,
          transcribingMs: r.transcribingMs + head.decodeMs,
          vocabularyHints: (r.vocabularyHints ?? false) || head.vocabularyHints,
        };
      };
      // A run stopped or paused before a line is stored leaves the record for the next one.
      let stored = 0;
      let keepHead = false;
      let headCleared = false;
      const dropHead = async () => {
        if (!head || headCleared) return;
        headCleared = true;
        await headStarts.clear(rec.externalId);
      };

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
          ...(handOver ? { headStart: handOver } : {}),
          turns,
          ...(cutTurns ? { cutTurns } : {}),
          signal: stop.signal,
          onSegment: (segment) => {
            const first = ++stored === 1;
            // Cleared before the first line is stored: a kill in between only loses the head start.
            appending = appending.then(async () => {
              if (first) await dropHead();
              await repo.appendSegments(rec.id, [segment]);
            });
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
          keepHead = stored === 0;
          if (!keepHead) run = withHead(run);
          await repo.update(rec.id, { transcription: run });
          throw new Error('Transcription was stopped.');
        }
        run = {
          ...run,
          ...(paused === 'battery' ? { batteryPauses: run.batteryPauses + 1 } : {}),
          ...(paused === 'hot' ? { heatPauses: run.heatPauses + 1 } : {}),
        };
        if (paused) {
          keepHead = stored === 0;
          if (!keepHead) run = withHead(run);
          await repo.update(rec.id, {
            stage: paused === 'battery' ? 'paused_battery' : 'paused_hot',
            transcription: run,
          });
          return;
        }
        // The main language comes from every line, including those of an earlier run that was stopped (D6).
        run = withHead(run);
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
        if (!keepHead) await dropHead();
      }
    },
  };
}
