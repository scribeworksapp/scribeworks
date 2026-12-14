import { useEffect, useState } from 'react';
import type {
  ImproveTranscriptionApi,
  ImproveTranscriptionView,
} from '../../../core/account/ImproveTranscriptionApi';
import { voiceErrorCode } from '../../../core/voice/voiceErrorCode';
import { useServices } from '../../../services/ServicesProvider';

// The 409 codes the server answers a PUT with (C2). Each is a state the mock-ups draw, so the view is read again and
// shown; nothing else is worth a message of its own. The web maps the same two (ImproveTranscriptionSection.tsx).
const known409 = ['no_audio_on_server', 'improve_transcription_off'];

function isKnown409(error: unknown): boolean {
  const code = voiceErrorCode(error) ?? (error instanceof Error ? error.message : null);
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

function createImproveStore(api: ImproveTranscriptionApi): ImproveStore {
  let view: ImproveTranscriptionView | null = null;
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
    async refresh() {
      try {
        publish(await api.get());
      } catch {
        // Offline or the server is down: the last known state stays, and so does the row.
      }
    },
    async set(joined) {
      try {
        publish(await api.set(joined));
        return 'saved';
      } catch (error) {
        if (!isKnown409(error)) throw error;
        await store.refresh();
        return 'changed';
      }
    },
  };
  return store;
}

// One store per API instance, so every row on the phone shows the same account state.
const stores = new WeakMap<ImproveTranscriptionApi, ImproveStore>();

export function improveStoreFor(api: ImproveTranscriptionApi): ImproveStore {
  let store = stores.get(api);
  if (!store) {
    store = createImproveStore(api);
    stores.set(api, store);
  }
  return store;
}

// The account's state, redrawn when it changes, and read again each time a screen with the row opens.
export function useImproveStore(): { store: ImproveStore; view: ImproveTranscriptionView | null } {
  const { improveTranscription } = useServices();
  const store = improveStoreFor(improveTranscription);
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
