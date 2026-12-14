import type { VoiceProfileApi } from './VoiceProfileApi';
import type { VoicePrintStore } from './VoicePrintStore';
import { decodePrint } from './printCodec';

// A phone drops its copy after this long without a sync (D10).
export const PRINT_STALE_DAYS = 30;

const dayMs = 24 * 60 * 60 * 1000;

export interface SyncVoicePrintDeps {
  api: Pick<VoiceProfileApi, 'phoneProfile'>;
  store: VoicePrintStore;
  // ISO 8601 time.
  now: () => string;
}

export async function syncVoicePrint({ api, store, now }: SyncVoicePrintDeps): Promise<void> {
  const held = await store.load();
  let view;
  try {
    view = await api.phoneProfile(held?.version ?? null);
  } catch {
    if (held && Date.parse(now()) - Date.parse(held.syncedAt) > PRINT_STALE_DAYS * dayMs) {
      await store.clear();
    }
    return;
  }
  // A state this build doesn't know changes nothing: the copy stays, and syncedAt stays, so the limit for an old copy
  // still applies.
  if (view.state === 'unknown') return;
  if (view.state !== 'ready') {
    await store.clear();
    return;
  }
  const { version, modelSha, dim, print, matchAt, marginAt } = view;
  if (
    version === null ||
    modelSha === null ||
    dim === null ||
    print === null ||
    matchAt === null ||
    marginAt === null
  ) {
    throw new Error('The server sent a ready voice print with missing fields');
  }
  if (held?.version === version) {
    await store.save({ ...held, syncedAt: now() });
    return;
  }
  await store.save({
    version,
    modelSha,
    dim,
    print: decodePrint(print),
    matchAt,
    marginAt,
    syncedAt: now(),
  });
}
