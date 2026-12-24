import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import { takeServerTitles } from '../core/recordings/serverTitles';
import type { RecordingsApi } from '../core/upload/RecordingsApi';
import type { AppStateNow } from './startLive';

export interface TitleSyncRun {
  // The live connection's recordingChanged: a summary may have named the recording, or a person renamed it on the web.
  recordingChanged(serverId: string): void;
  stop(): void;
}

// Reads the server's names for the phone's recordings: now, each time the app comes back to the foreground, and when the
// server says one of them changed. Events that arrive during a read share the one read after it. A failed read is left
// for the next one.
export function startTitleSync(
  repo: RecordingsRepo,
  api: Pick<RecordingsApi, 'listMine'>,
  appState: AppStateNow,
): TitleSyncRun {
  let running = false;
  let again = false;
  let stopped = false;
  const run = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      await takeServerTitles(repo, api).catch(() => undefined);
    } while (again && !stopped);
    running = false;
  };
  const subscription = appState.addEventListener('change', (state) => {
    if (state === 'active') void run();
  });
  void run();
  return {
    recordingChanged(serverId) {
      void repo
        .list()
        .then((rows) => (rows.some((r) => r.serverId === serverId) ? run() : undefined))
        .catch(() => undefined);
    },
    stop() {
      stopped = true;
      subscription.remove();
    },
  };
}
