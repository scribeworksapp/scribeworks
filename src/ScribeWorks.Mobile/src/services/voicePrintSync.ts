import type { SessionStore } from '../core/session/SessionStore';
import type { VoicePrintStore } from '../core/voice/VoicePrintStore';
import type { VoiceProfileApi } from '../core/voice/VoiceProfileApi';
import { syncVoicePrint } from '../core/voice/syncVoicePrint';

// The sync the services object offers. Best effort, like the vocabulary's: a failure leaves the stored print as it is and
// the next occasion tries again. Signed out, there is nothing to fetch and no request is made.
//
// The print is cleared when the session store tells its listeners the session is gone, never by reading null: a locked
// keychain makes get() read null without a sign-out. The occasions that call it (start, foreground, accountChanged) live
// in the React tree (startVoicePrintSync), because a headless background task builds the services too.
export function createVoicePrintSync(
  session: SessionStore,
  api: VoiceProfileApi,
  store: VoicePrintStore,
): () => Promise<void> {
  session.subscribe(() => {
    if (session.get() === null) void store.clear();
  });
  return async () => {
    try {
      if (!session.get()) return;
      await syncVoicePrint({ api, store, now: () => new Date().toISOString() });
    } catch {
      // Nothing to do: see above.
    }
  };
}
