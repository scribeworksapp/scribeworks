import type { PendingName, PendingNames } from '../core/speakers/PendingNames';
import type { SpeakersApi } from '../core/speakers/SpeakersApi';
import { ApiFailure } from '../core/upload/RecordingsApi';

let running: Promise<void> | null = null;

// Sends the waiting names in order and removes each one the server took. It stops at the first failure that means
// "not now" (offline, signed out, waiting for approval, a server error) and keeps the rest. A 409 (the server is busy
// finding speakers) keeps that name for the next flush and carries on. A 404 or 400 (the speaker or recording is gone,
// or the name is refused) drops the name, since sending it again can't work. Calls while a flush runs share it.
export function flushPendingNames(deps: {
  speakers: SpeakersApi;
  pendingNames: PendingNames;
}): Promise<void> {
  running ??= flush(deps).finally(() => {
    running = null;
  });
  return running;
}

async function flush({
  speakers,
  pendingNames,
}: {
  speakers: SpeakersApi;
  pendingNames: PendingNames;
}) {
  for (const item of await pendingNames.list()) {
    try {
      await speakers.name(item.serverId, item.speakerId, item.name);
    } catch (error) {
      if (!(error instanceof ApiFailure)) throw error;
      if (error.kind === 'client' && error.status === 409) continue;
      if (error.kind === 'client') {
        await removeIfUnchanged(pendingNames, item);
        continue;
      }
      return;
    }
    await removeIfUnchanged(pendingNames, item);
  }
}

// A name retyped while the old one was being sent is newer: it stays for the next flush.
async function removeIfUnchanged(pendingNames: PendingNames, sent: PendingName) {
  const now = (await pendingNames.list()).find(
    (i) => i.serverId === sent.serverId && i.speakerId === sent.speakerId,
  );
  if (now && now.name === sent.name) await pendingNames.remove(sent);
}
