import type { Pipeline } from '../../core/pipeline/Pipeline';
import {
  MicPermissionError,
  type MicPermissionPort,
  type MicSource,
} from '../../core/recorder/MicSource';
import type { LanguageSpan } from '../../core/languages/spans';
import { defaultTitle } from '../../core/recordings/defaultTitle';
import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import type { LocalRecording } from '../../core/recordings/types';
import type { LockCardNative, PendingStop } from '../../../modules/lock-card';
import { recordedAt } from './recordedAt';

const SOURCE_NAME = 'Phone mic';
const MIME_TYPE = 'audio/mp4';

// The JS side of the native recorder: permission, passthrough controls, and saving every stop (SCR-556 D7).
export function createNativeMicSource(
  lockCard: LockCardNative,
  deps: {
    repo: RecordingsRepo;
    pipeline: Pipeline;
    micPermission: MicPermissionPort;
    fileExists(uri: string): Promise<boolean>;
    // The spans a recording made now is saved with: the list's languages that are on, for the selected model.
    defaultSpans(): readonly LanguageSpan[];
  },
): MicSource {
  const { repo, pipeline, micPermission, fileExists, defaultSpans } = deps;
  const titles = new Map<string, string>();
  // Rows saved while an in-app stop() is waiting, so it can return its own; cleared when that stop() ends.
  const saved = new Map<string, LocalRecording>();
  let stopping = false;
  let running: Promise<void> | null = null;
  let again = false;

  async function save(stop: PendingStop): Promise<void> {
    if (!(await fileExists(stop.fileUri))) {
      console.warn(`Pending stop ${stop.id} skipped: its audio file is missing`);
      await lockCard.ackStop(stop.id);
      titles.delete(stop.id);
      return;
    }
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
      mimeType: MIME_TYPE,
      bookmarksMs: stop.bookmarksMs,
      ...(stop.startedFrom === 'lockScreen' ? { startedFrom: 'lockScreen' as const } : {}),
    });
    if (stopping) saved.set(stop.id, recording);
    pipeline.kick();
    await lockCard.ackStop(stop.id);
    titles.delete(stop.id);
  }

  async function drainOnce(): Promise<void> {
    for (const stop of await lockCard.pendingStops()) {
      try {
        await save(stop);
      } catch (error) {
        console.warn(
          `Pending stop ${stop.id} not saved, kept for the next drain: ${error instanceof Error ? error.message : String(error)}`,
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

  lockCard.addListener('onStopped', () => {
    drain().catch((error) => console.warn(`Draining pending stops failed: ${String(error)}`));
  });

  return {
    async start() {
      let permission = await micPermission.get();
      if (!permission.granted) permission = await micPermission.request();
      if (!permission.granted) throw new MicPermissionError(permission.canAskAgain);
      await lockCard.start();
    },
    pause: () => lockCard.pause(),
    resume: () => lockCard.resume(),
    bookmark: () => lockCard.bookmark(),
    setTitle(title) {
      const { id } = lockCard.getStatus();
      if (id) titles.set(id, title);
    },
    languages: () => defaultSpans(),
    setLanguages() {
      // TODO: record the change at the status's elapsed time and save the spans on the row at stop.
    },
    async stop() {
      stopping = true;
      try {
        const stop = await lockCard.stop();
        await drain();
        const recording = saved.get(stop.id);
        if (!recording) throw new Error(`Recording ${stop.id} was not saved; it stays pending`);
        return recording;
      } finally {
        stopping = false;
        saved.clear();
      }
    },
    discard: () => lockCard.discard(),
    status: () => lockCard.getStatus(),
    subscribe(listener) {
      const subscription = lockCard.addListener('onStatus', listener);
      return () => subscription.remove();
    },
    drain,
  };
}
