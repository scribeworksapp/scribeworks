import { useEffect, useState } from 'react';
import type {
  ImproveTranscriptionApi,
  ImproveTranscriptionView,
} from '../../../core/account/ImproveTranscriptionApi';
import type { SessionStore } from '../../../core/session/SessionStore';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { voiceErrorCode } from '../../../core/voice/voiceErrorCode';
import { useServices } from '../../../services/ServicesProvider';

// The 409 codes the server answers a PUT with (C2). Each is a state the mock-ups draw, so the view is read again and
// shown; nothing else is worth a message of its own. The web maps the same two (ImproveTranscriptionSection.tsx).
const known409 = ['no_audio_on_server', 'improve_transcription_off'];

function isKnown409(error: unknown): boolean {
  const code = voiceErrorCode(error);
  return code !== null && known409.includes(code);
}

export interface ImproveStore {
  // The last state the server told this phone; null until it has answered once.
  get(): ImproveTranscriptionView | null;
  subscribe(listener: () => void): () => void;
  // Reads the account's state. A failed read keeps the last known state (offline).
  refresh(): Promise<void>;
  // Joins or leaves. Resolves 'changed' when the server answered a known 409: the state was read again and is shown.
  // Any other failure rejects and leaves the state as it was.
  set(joined: boolean): Promise<'saved' | 'changed'>;
}

// Which sign-in the state belongs to: a new server or a new sign-in is another account.
function signInOf(session: SessionStore): string | null {
  const s = session.get();
  return s ? `${s.serverUrl}|${s.secret}` : null;
}

function createImproveStore(api: ImproveTranscriptionApi, session: SessionStore): ImproveStore {
  let view: ImproveTranscriptionView | null = null;
  let signIn = signInOf(session);
  // Bumped when the account changes, so a read that started for the old account is dropped.
  let generation = 0;
  let reading: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: ImproveTranscriptionView) => {
    view = next;
    listeners.forEach((listener) => listener());
  };
  const store: ImproveStore = {
    get: () => view,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // One read at a time, however many rows ask.
    refresh() {
      reading ??= (async () => {
        const mine = generation;
        try {
          const next = await api.get();
          if (mine === generation) publish(next);
        } catch (error) {
          // Offline, the server is down or signed out: the last known state stays (a sign-in change clears it). Anything
          // else is a bug and surfaces.
          if (
            !(error instanceof ApiFailure) ||
            !['offline', 'server', 'unauthorized'].includes(error.kind)
          ) {
            throw error;
          }
        } finally {
          reading = null;
        }
      })();
      return reading;
    },
    async set(joined) {
      try {
        const mine = generation;
        const next = await api.set(joined);
        if (mine === generation) publish(next);
        return 'saved';
      } catch (error) {
        if (!isKnown409(error)) throw error;
        await store.refresh();
        return 'changed';
      }
    },
  };
  // Another account never sees this one's state, and a failed first read leaves the row hidden.
  session.subscribe(() => {
    const now = signInOf(session);
    if (now === signIn) return;
    signIn = now;
    generation += 1;
    reading = null;
    view = null;
    listeners.forEach((listener) => listener());
    if (now && listeners.size > 0) void store.refresh().catch(() => {});
  });
  return store;
}

// One store per API instance, so every row on the phone shows the same account state.
const stores = new WeakMap<ImproveTranscriptionApi, ImproveStore>();

export function improveStoreFor(api: ImproveTranscriptionApi, session: SessionStore): ImproveStore {
  let store = stores.get(api);
  if (!store) {
    store = createImproveStore(api, session);
    stores.set(api, store);
  }
  return store;
}

// The account's state, redrawn when it changes, and read again each time a screen with the row opens.
export function useImproveStore(): { store: ImproveStore; view: ImproveTranscriptionView | null } {
  const { improveTranscription, session } = useServices();
  const store = improveStoreFor(improveTranscription, session);
  const [, rerender] = useState(0);
  useEffect(() => {
    const off = store.subscribe(() => rerender((n) => n + 1));
    void store.refresh();
    return off;
  }, [store]);
  return { store, view: store.get() };
}

// A switch's onChange rejects with this when it only opened a question: the Toggle flips back, and nothing is shown.
export class AskedFirst extends Error {
  constructor() {
    super('asked first');
  }
}
