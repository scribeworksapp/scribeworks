import type { SessionStore } from '../session/SessionStore';
import { ApiFailure } from '../upload/RecordingsApi';
import type { TranscriptionApi, TranscriptionOptions } from './TranscriptionApi';

// What the server offers this person, cached so the picker and the Record screen read it without a request each time. Usable
// outside React; screens read it with useTranscriptionOptions().
export interface TranscriptionOptionsStore {
  // The last options the server gave this phone; null until it has answered once.
  get(): TranscriptionOptions | null;
  subscribe(listener: () => void): () => void;
  // Reads the options. A failed read (offline, server down, signed out) keeps the last view.
  refresh(): Promise<void>;
}

// Which sign-in the options belong to: a new server or a new sign-in is another person.
function signInOf(session: SessionStore): string | null {
  const s = session.get();
  return s ? `${s.serverUrl}|${s.secret}` : null;
}

export function createTranscriptionOptionsStore(
  api: TranscriptionApi,
  session: SessionStore,
): TranscriptionOptionsStore {
  let view: TranscriptionOptions | null = null;
  let signIn = signInOf(session);
  // Bumped when the account changes, so a read that started for the old account is dropped.
  let generation = 0;
  let reading: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const store: TranscriptionOptionsStore = {
    get: () => view,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // One read at a time, however many screens ask.
    refresh() {
      reading ??= (async () => {
        const mine = generation;
        try {
          const next = await api.getOptions();
          if (mine === generation) {
            view = next;
            listeners.forEach((listener) => listener());
          }
        } catch (error) {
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
  };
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
