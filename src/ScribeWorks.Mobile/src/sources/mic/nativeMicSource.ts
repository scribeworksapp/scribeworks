import type { HeadStarts } from '../../core/headStart/HeadStart';
import type { Pipeline } from '../../core/pipeline/Pipeline';
import {
  MicPermissionError,
  type MicPermissionPort,
  type MicSource,
} from '../../core/recorder/MicSource';
import { withChange, type LanguageSpan } from '../../core/languages/spans';
import { defaultTitle } from '../../core/recordings/defaultTitle';
import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import type { LocalRecording } from '../../core/recordings/types';
import type {
  LiveCopy,
  LockCardNative,
  PendingStop,
  RecorderStatus,
} from '../../../modules/lock-card';
import { recordedAt } from './recordedAt';

const SOURCE_NAME = 'Phone mic';
const MIME_TYPE = 'audio/mp4';
const WAV_MIME_TYPE = 'audio/wav';
// A leftover copy shorter than this is not worth a recording.
const MIN_RECOVERED_MS = 1000;

const isWav = (uri: string) => uri.endsWith('.wav');
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

// The JS side of the native recorder: permission, passthrough controls, and saving every stop (SCR-556 D7).
export function createNativeMicSource(
  lockCard: LockCardNative,
  deps: {
    repo: RecordingsRepo;
    pipeline: Pipeline;
    // Told to clear a recording's head start when the recording is discarded.
    headStarts: HeadStarts;
    micPermission: MicPermissionPort;
    fileExists(uri: string): Promise<boolean>;
    // The spans a recording made now is saved with: the list's languages that are on, for the selected model.
    defaultSpans(): readonly LanguageSpan[];
  },
): MicSource {
  const { repo, pipeline, headStarts, micPermission, fileExists, defaultSpans } = deps;
  const titles = new Map<string, string>();
  // The languages of each recording by time, keyed by the native recording's id; kept in memory like titles.
  const spans = new Map<string, readonly LanguageSpan[]>();
  const changeListeners = new Set<(status: RecorderStatus) => void>();
  // Rows saved while an in-app stop() is waiting, so it can return its own; cleared when that stop() ends.
  const saved = new Map<string, LocalRecording>();
  // Native ids this runtime saw stop, by onStopped or by its own stop(). A pending stop with another id was found after
  // the app was killed, possibly before native compared the copy's length with the finished file.
  const reported = new Set<string>();
  let stopping = false;
  let running: Promise<void> | null = null;
  let again = false;

  function forget(id: string): void {
    titles.delete(id);
    spans.delete(id);
    reported.delete(id);
  }

  // The first time JS sees a recording's id in an active status, it starts with the defaults then (D22).
  function observe(status: RecorderStatus): string | null {
    if (status.phase === 'idle' || !status.id) return null;
    if (!spans.has(status.id)) spans.set(status.id, defaultSpans());
    return status.id;
  }

  async function save(stop: PendingStop): Promise<void> {
    if (!(await fileExists(stop.fileUri))) {
      console.warn(`Pending stop ${stop.id} skipped: its audio file is missing`);
      await lockCard.ackStop(stop.id);
      forget(stop.id);
      return;
    }
    // Before the row exists: the pipeline may pick the row up as soon as it is there. Clearing too often only costs time.
    // A recovered .wav is the copy itself, so what was done from it fits and stays.
    if (!isWav(stop.fileUri) && !reported.has(stop.id)) await headStarts.clear(stop.id);
    const at = recordedAt(stop.startedAtMs, stop.utcOffsetMinutes);
    const typed = titles.get(stop.id)?.trim();
    const { recording } = await repo.add({
      sourceKind: 'mic',
      sourceName: SOURCE_NAME,
      externalId: stop.id,
      title: typed ? typed : defaultTitle(SOURCE_NAME, at),
      recordedAt: at,
      durationMs: stop.durationMs,
      audioUri: stop.fileUri,
      mimeType: isWav(stop.fileUri) ? WAV_MIME_TYPE : MIME_TYPE,
      bookmarksMs: stop.bookmarksMs,
      languages: [...(spans.get(stop.id) ?? defaultSpans())],
      ...(stop.startedFrom === 'lockScreen' ? { startedFrom: 'lockScreen' as const } : {}),
    });
    try {
      await lockCard.removeLiveCopy(stop.id);
    } catch (error) {
      console.warn(`Copy of ${stop.id} not removed, left for the next drain: ${messageOf(error)}`);
    }
    // The server transcribes this one, so the head start is of no use.
    if (recording.transcribeOn) await headStarts.clear(stop.id);
    if (stopping) saved.set(stop.id, recording);
    pipeline.kick();
    await lockCard.ackStop(stop.id);
    forget(stop.id);
  }

  // Every copy that is not being written, or none when native can't list them.
  async function leftoverCopies(): Promise<LiveCopy[]> {
    try {
      return await lockCard.liveCopies();
    } catch (error) {
      console.warn(`Leftover copies not listed: ${messageOf(error)}`);
      return [];
    }
  }

  // What to do with a copy that no pending stop holds: drop it when its recording is saved already or too short to
  // matter, otherwise make it the recording.
  async function settleCopy(copy: LiveCopy): Promise<'removed' | 'recovered' | 'failed'> {
    try {
      if (copy.durationMs < MIN_RECOVERED_MS || (await repo.hasExternalId('mic', copy.id))) {
        await lockCard.removeLiveCopy(copy.id);
        return 'removed';
      }
      await lockCard.recoverLiveCopy(copy.id);
      return 'recovered';
    } catch (error) {
      console.warn(`Copy ${copy.id} not settled, left for the next drain: ${messageOf(error)}`);
      return 'failed';
    }
  }

  // A recovery that died after it made the pending stop and before it moved the file leaves a stop whose file is not
  // there. Saving it as it is would drop it, so finish the move first.
  async function finishRecovery(stop: PendingStop): Promise<'done' | 'skipped' | 'failed'> {
    try {
      // Once a stop is acked native can't tell its recording was saved, so a saved one is never recovered.
      if (await repo.hasExternalId('mic', stop.id)) return 'skipped';
      await lockCard.recoverLiveCopy(stop.id);
      return 'done';
    } catch (error) {
      console.warn(
        `Recovery of ${stop.id} not finished, kept for the next drain: ${messageOf(error)}`,
      );
      return 'failed';
    }
  }

  async function needsRecovery(stop: PendingStop): Promise<boolean> {
    if (!isWav(stop.fileUri)) return false;
    try {
      return !(await fileExists(stop.fileUri));
    } catch {
      return false;
    }
  }

  // The copies are listed before the stops: a recording that stops in between is then a stop, never a leftover copy that
  // would be saved a second time.
  async function drainOnce(): Promise<void> {
    const copies = await leftoverCopies();
    let stops = await lockCard.pendingStops();
    const held = new Set<string>();
    const recovered = new Set<string>();
    const stopIds = new Set(stops.map((stop) => stop.id));
    for (const copy of copies) {
      if (stopIds.has(copy.id)) continue;
      const outcome = await settleCopy(copy);
      if (outcome === 'recovered') recovered.add(copy.id);
      // It may have made its pending stop and died before moving the file: that stop waits for the next drain.
      if (outcome === 'failed') held.add(copy.id);
    }
    for (const stop of stops) {
      if (!(await needsRecovery(stop))) continue;
      const outcome = await finishRecovery(stop);
      if (outcome === 'done') recovered.add(stop.id);
      if (outcome === 'failed') held.add(stop.id);
    }
    if (recovered.size > 0) {
      try {
        stops = await lockCard.pendingStops();
      } catch (error) {
        // The first list is still right for the stops that were not touched; the recovered ones wait for the next drain.
        console.warn(`Pending stops not read again: ${messageOf(error)}`);
        stops = stops.filter((stop) => !recovered.has(stop.id));
      }
    }
    for (const stop of stops) {
      if (held.has(stop.id)) continue;
      try {
        await save(stop);
      } catch (error) {
        console.warn(
          `Pending stop ${stop.id} not saved, kept for the next drain: ${messageOf(error)}`,
        );
      }
    }
  }

  // One drain in flight; a call during it runs once more after it, and resolves when that has finished.
  function drain(): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await drainOnce();
        } while (again);
      } finally {
        running = null;
      }
    })();
    return running;
  }

  lockCard.addListener('onStatus', observe);
  lockCard.addListener('onStopped', (stop) => {
    reported.add(stop.id);
    drain().catch((error) => console.warn(`Draining pending stops failed: ${String(error)}`));
  });

  return {
    async start() {
      let permission = await micPermission.get();
      if (!permission.granted) permission = await micPermission.request();
      if (!permission.granted) throw new MicPermissionError(permission.canAskAgain);
      observe(await lockCard.start());
    },
    pause: () => lockCard.pause(),
    resume: () => lockCard.resume(),
    bookmark: () => lockCard.bookmark(),
    setTitle(title) {
      const { id } = lockCard.getStatus();
      if (id) titles.set(id, title);
    },
    languages() {
      const id = observe(lockCard.getStatus());
      return (id && spans.get(id)) || defaultSpans();
    },
    setLanguages(codes) {
      const status = lockCard.getStatus();
      const id = observe(status);
      if (!id) return;
      const current = spans.get(id) ?? [];
      const next = withChange(current, status.elapsedMs, codes);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      spans.set(id, next);
      changeListeners.forEach((listener) => listener(status));
    },
    async stop() {
      stopping = true;
      try {
        const stop = await lockCard.stop();
        reported.add(stop.id);
        await drain();
        const recording = saved.get(stop.id);
        if (!recording) throw new Error(`Recording ${stop.id} was not saved; it stays pending`);
        return recording;
      } finally {
        stopping = false;
        saved.clear();
      }
    },
    async discard() {
      const { id } = lockCard.getStatus();
      await lockCard.discard();
      if (id) forget(id);
    },
    status: () => lockCard.getStatus(),
    subscribe(listener) {
      const subscription = lockCard.addListener('onStatus', listener);
      changeListeners.add(listener);
      return () => {
        subscription.remove();
        changeListeners.delete(listener);
      };
    },
    drain,
  };
}
