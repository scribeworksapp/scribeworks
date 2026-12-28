import { HEAD_START_SLACK_MS, type HeadStart, type HeadStarts } from '../core/headStart/HeadStart';
import type { VoicePrintStore } from '../core/voice/VoicePrintStore';
import type { AudioDecoder, PcmChunk } from '../core/audio/AudioDecoder';
import type { Stage, StageContext } from '../core/pipeline/Pipeline';
import type { RecordingPatch, RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { SpeakerEngine } from '../core/speakers/SpeakerEngine';
import type { SpeakerSettings } from '../core/speakers/SpeakerSettings';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import type { WindowAudio, WindowResult } from '../core/speakers/Diarizer';
import { joinWindows } from '../core/speakers/speakerJoin';
import {
  afterFailure,
  afterStop,
  diarizeAccepts,
  done,
  skip,
  startTry,
} from '../core/speakers/speakerState';
import {
  FOLD_MIN_SECONDS,
  FOLD_MIN_SHARE,
  APART_SECONDS,
  APART_THRESHOLD,
  JOIN_THRESHOLD,
  MIN_PHONE_RAM_BYTES,
  WINDOW_MS,
} from '../core/speakers/speakerTuning';
import type { LocalRecording, PhoneSpeakers } from '../core/recordings/types';
import { ownerOfRun } from './ownerOfRun';
import type { ModelDownloads } from '../core/transcribe/ModelStore';
import type { PowerPolicy } from '../core/transcribe/PowerPolicy';
import type { ThermalPolicy } from '../core/transcribe/ThermalPolicy';

export interface DiarizeStageDeps {
  repo: RecordingsRepo;
  decoder: AudioDecoder;
  engine: SpeakerEngine;
  windows: SpeakerWindowStore;
  speakerModels: ModelDownloads;
  speakerSettings: SpeakerSettings;
  power: PowerPolicy;
  thermal: ThermalPolicy;
  // The owner's voice print on this phone, if any.
  voicePrints: VoicePrintStore;
  // What the head start did while recording.
  headStarts: HeadStarts;
  // Null when the phone does not say.
  deviceRamBytes: number | null;
}

// D12: below this level, and not charging, finding speakers waits, as transcription does.
export const PAUSE_BELOW_LEVEL = 0.2;
export const SPEAKER_ENGINE = 'pyannote-segmentation-3.0';
const THREADS = 2;
const SAMPLES_PER_MS = 16;

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

// The decoder's chunks from the window's start up to its end, the last one cut to fit.
async function* windowChunks(
  decoder: AudioDecoder,
  uri: string,
  startMs: number,
  endMs: number,
  signal: AbortSignal,
): AsyncGenerator<PcmChunk> {
  for await (const chunk of decoder.decode(uri, { fromMs: startMs, signal })) {
    if (chunk.startMs >= endMs) return;
    const room = Math.floor((endMs - chunk.startMs) * SAMPLES_PER_MS);
    yield room >= chunk.samples.length
      ? chunk
      : { startMs: chunk.startMs, samples: chunk.samples.subarray(0, room) };
    if (room < chunk.samples.length) return;
  }
}

// The windows from the head start when they run from 0 without a gap and end no later than the recording plus the slack.
function usableWindows(headStart: HeadStart, durationMs: number): WindowResult[] | null {
  let at = 0;
  for (const [position, window] of headStart.windows.entries()) {
    if (window.index !== position || window.startMs !== at || window.endMs <= window.startMs)
      return null;
    at = window.endMs;
  }
  return at <= durationMs + HEAD_START_SLACK_MS ? headStart.windows : null;
}

export interface DiarizeRunOptions {
  // A retry runs on a row whose transcript is done: its pipeline stage is left exactly as it is.
  keepStage: boolean;
}

// Finds the speakers of one row in 10 minute windows, after the windows the head start found while recording. Each
// window's result is saved as it comes, so a stop for any reason resumes where the saved windows end. A failure gets one
// more try in the same run (D15).
export async function diarizeRow(
  deps: DiarizeStageDeps,
  rec: LocalRecording,
  ctx: StageContext,
  options: DiarizeRunOptions,
): Promise<void> {
  const { decoder, engine, windows, speakerModels, speakerSettings, power, thermal } = deps;
  const { repo, signal, onProgress } = ctx;
  const lowOnPower = () => power.level < PAUSE_BELOW_LEVEL && !power.charging;
  const tooHot = () => thermal.hot;
  const save = (patch: RecordingPatch) => {
    if (options.keepStage) {
      const rest = { ...patch };
      delete rest.stage;
      return repo.update(rec.id, rest);
    }
    return repo.update(rec.id, patch);
  };
  if (!rec.speakers) return;
  let s: PhoneSpeakers = rec.speakers;
  const skipWith = async (reason: Parameters<typeof skip>[1]) => {
    await save({ stage: 'queued', speakers: skip(s, reason) });
  };
  if (!speakerSettings.get().onPhone) return skipWith('off');
  if (deps.deviceRamBytes !== null && deps.deviceRamBytes < MIN_PHONE_RAM_BYTES)
    return skipWith('too_slow');
  const modelId = speakerModels.selectedId();
  if (speakerModels.state(modelId).status !== 'ready') return skipWith('no_models');
  if (rec.audioUri === null || !(await engine.diarizer.available())) return skipWith('unavailable');
  const uri = rec.audioUri;

  // The wait for the head start is not a try, and the row stays as it is while it lasts. It is outside the engine turn:
  // the head start's job may be waiting for that turn itself.
  let fromHeadStart = 0;
  // A windows file that can't be read means no head start; the loop below meets it as it does on main.
  const savedBefore = await windows.load(rec.id).then(
    (found) => found.length,
    () => null,
  );
  if (savedBefore === 0) {
    const headStart = await deps.headStarts.finish(rec.externalId, signal);
    const fresh = await repo.get(rec.id);
    if (!fresh?.speakers || fresh.deletedAt) return;
    s = fresh.speakers;
    if (headStart) {
      const usable = usableWindows(headStart, rec.durationMs);
      if (usable) {
        try {
          for (const window of usable) await windows.append(rec.id, window);
          fromHeadStart = usable.length === 0 ? 0 : usable[usable.length - 1]!.endMs;
        } catch {
          // Stored in part or not at all: go on as without a head start. Neither step counts as a try.
          await windows.clear(rec.id).catch(() => undefined);
          await deps.headStarts.clear(rec.externalId);
        }
      } else {
        await deps.headStarts.clear(rec.externalId);
      }
    }
  }
  const progressOf = (atMs: number) => Math.min(1, atMs / Math.max(1, rec.durationMs));
  if (fromHeadStart > 0) onProgress(progressOf(fromHeadStart));

  const triesBefore = s.tries;
  for (;;) {
    s = startTry(s);
    await save({ stage: 'diarizing', speakers: s });
    // Why the run stopped; a low battery outranks heat.
    const pause: { reason: 'battery' | 'hot' | null } = { reason: null };
    const stop = new AbortController();
    const abortOnSignal = () => stop.abort();
    signal.addEventListener('abort', abortOnSignal);
    const checkPower = () => {
      if (lowOnPower() && pause.reason !== 'battery') {
        pause.reason = 'battery';
        stop.abort();
      } else if (pause.reason === null && tooHot()) {
        pause.reason = 'hot';
        stop.abort();
      }
    };
    try {
      const models = await speakerModels.ensure(modelId, () => {}, stop.signal);
      const saved = await windows.load(rec.id);
      let index = saved.length;
      let coveredMs = saved.length === 0 ? 0 : saved[saved.length - 1]!.endMs;
      while (index === 0 || coveredMs < rec.durationMs) {
        checkPower();
        if (pause.reason || signal.aborted) break;
        const startMs = coveredMs;
        const endMs = Math.min(startMs + WINDOW_MS, rec.durationMs);
        const audio: WindowAudio = {
          index,
          startMs,
          endMs,
          chunks: windowChunks(decoder, uri, startMs, endMs, stop.signal),
        };
        const result: WindowResult = await engine.diarizer.diarizeWindow(
          audio,
          { models, threshold: JOIN_THRESHOLD, threads: THREADS },
          (fraction) => {
            onProgress(progressOf(startMs + fraction * (endMs - startMs)));
            checkPower();
          },
          stop.signal,
        );
        await windows.append(rec.id, result);
        onProgress(progressOf(endMs));
        index++;
        coveredMs = endMs;
      }
      if (!pause.reason && !signal.aborted) {
        const found = await windows.load(rec.id);
        const joined = joinWindows(found, {
          threshold: JOIN_THRESHOLD,
          apartSeconds: APART_SECONDS,
          apartThreshold: APART_THRESHOLD,
          numClusters: s.expected,
          minShare: FOLD_MIN_SHARE,
          minSeconds: FOLD_MIN_SECONDS,
        });
        await repo.saveTurns(rec.id, joined.turns);
        // Always written, a value or null: every later speakerState change spreads this object.
        const owner = await ownerOfRun(found, joined.speakerOf, deps.voicePrints);
        await save({
          stage: 'queued',
          progress: 1,
          speakers: { ...done(s, { engine: SPEAKER_ENGINE, count: joined.count }), owner },
        });
        return;
      }
    } catch (error) {
      if (!pause.reason && !signal.aborted) {
        const failure = afterFailure(s, error instanceof Error ? error.message : String(error));
        s = failure.speakers;
        if (failure.next === 'retry') continue;
        await save({ stage: 'queued', speakers: s });
        return;
      }
      if (signal.aborted && !pause.reason) {
        await save({
          stage: 'queued',
          speakers: afterStop(s, triesBefore),
        });
        throw isAbort(error) ? error : abortError();
      }
    } finally {
      signal.removeEventListener('abort', abortOnSignal);
    }
    // Stopped by the caller, the battery or heat: the try does not count and the saved windows stay.
    const restored = afterStop(s, triesBefore);
    if (signal.aborted && !pause.reason) {
      await save({ stage: 'queued', speakers: restored });
      throw abortError();
    }
    await save({
      stage: pause.reason === 'battery' ? 'paused_battery' : 'paused_hot',
      speakers: restored,
    });
    return;
  }
}

// Finds the speakers of a queued or paused recording, before transcription.
export function createDiarizeStage(deps: DiarizeStageDeps): Stage {
  return {
    name: 'diarize',
    accepts: diarizeAccepts,
    run: (rec, ctx) => diarizeRow(deps, rec, ctx, { keepStage: false }),
  };
}
