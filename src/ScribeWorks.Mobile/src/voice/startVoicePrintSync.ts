import type { SessionStore } from '../core/session/SessionStore';
import type { AppStateNow } from '../live/startLive';

export interface VoicePrintSyncRun {
  // The live connection's accountChanged: the person's profile may have changed on the web or another phone.
  accountChanged(): void;
  stop(): void;
}

// Syncs the voice print while signed in: now, each time the app comes back to the foreground, and on accountChanged.
// Signed out, it does nothing. Only the React tree calls this, never a background task.
export function startVoicePrintSync(
  session: SessionStore,
  appState: AppStateNow,
  sync: () => Promise<void>,
): VoicePrintSyncRun {
  const run = () => {
    if (session.get()) void sync();
  };
  const subscription = appState.addEventListener('change', (state) => {
    if (state === 'active') run();
  });
  run();
  return { accountChanged: run, stop: () => subscription.remove() };
}
