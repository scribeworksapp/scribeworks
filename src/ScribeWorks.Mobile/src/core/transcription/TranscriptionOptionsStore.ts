import type { SessionStore } from '../session/SessionStore';
import { ApiFailure } from '../upload/RecordingsApi';
import type { TranscriptionApi, TranscriptionOptions } from './TranscriptionApi';

// What the server offers this person, cached so the picker and the Record screen read it without a request each time. Usable
// outside React; screens read it with useTranscriptionOptions().
export interface TranscriptionOptionsStore {
  // The last options the server gave this person on this phone; null until it has answered once.
  get(): TranscriptionOptions | null;
  // Resolves once the options kept from the last run of the app have been read. Never rejects. Await it before deciding
  // something on get() outside a screen: a recording can be added right after the app starts, with no connection.
  ready(): Promise<void>;
  subscribe(listener: () => void): () => void;
  // Reads the options. A failed read (offline, server down, signed out) keeps the last view; a server that has no such endpoint
  // offers nothing, so the view is null.
  refresh(): Promise<void>;
}

export interface SavedTranscriptionOptions {
  // Which sign-in these belong to: another server or person never gets them.
  owner: string;
  options: TranscriptionOptions;
}

// Where the last options are kept between runs of the app.
export interface TranscriptionOptionsPort {
  load(): Promise<SavedTranscriptionOptions | null>;
  save(saved: SavedTranscriptionOptions | null): Promise<void>;
}

// Which sign-in the options belong to: a new server or a new sign-in is another person.
function signInOf(session: SessionStore): string | null {
  const s = session.get();
  return s ? `${s.serverUrl}|${s.secret}` : null;
}

// The same sign-in, fit to write to a file: each sign-in has its own device id, and it is no secret.
function ownerOf(session: SessionStore): string | null {
  const s = session.get();
  return s ? `${s.serverUrl}|${s.deviceId}` : null;
}

export function createTranscriptionOptionsStore(
  api: TranscriptionApi,
  session: SessionStore,
  port: TranscriptionOptionsPort = { load: async () => null, save: async () => undefined },
): TranscriptionOptionsStore {
  let view: TranscriptionOptions | null = null;
  let signIn = signInOf(session);
  // Bumped when the account changes, so a read that started for the old account is dropped.
  let generation = 0;
  // True once the server has answered this sign-in: what was kept is then out of date.
  let answered = false;
  let reading: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const show = (next: TranscriptionOptions | null) => {
    view = next;
    listeners.forEach((listener) => listener());
  };
  // The server's answer. What is kept only helps the next start, so a failed save changes nothing now.
  const answer = (next: TranscriptionOptions | null) => {
    answered = true;
    show(next);
    const owner = ownerOf(session);
    void port.save(next && owner ? { owner, options: next } : null).catch(() => undefined);
  };
  const loadKept = async () => {
    const mine = generation;
    const owner = ownerOf(session);
    if (!owner) return;
    try {
      const kept = await port.load();
      if (mine === generation && !answered && kept?.owner === owner) show(kept.options);
    } catch {
      // A file that can't be read is the same as none.
    }
  };
  let loading = loadKept();
  // Also called on each use: a session that a locked phone could not read at the start appears later without an event.
  function followSession(): void {
    const now = signInOf(session);
    if (now === signIn) return;
    signIn = now;
    generation += 1;
    answered = false;
    reading = null;
    show(null);
    loading = loadKept();
    if (now && listeners.size > 0) void store.refresh().catch(() => {});
  }
  const store: TranscriptionOptionsStore = {
    get: () => view,
    ready() {
      followSession();
      return loading;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    // One read at a time, however many screens ask.
    refresh() {
      followSession();
      reading ??= (async () => {
        const mine = generation;
        try {
          const next = await api.getOptions();
          if (mine === generation) answer(next);
        } catch (error) {
          if (error instanceof ApiFailure && error.status === 404) {
            if (mine === generation) answer(null);
          } else if (
            !(error instanceof ApiFailure) ||
            !['offline', 'server', 'unauthorized'].includes(error.kind)
          ) {
            throw error;
          }
        } finally {
          // A read for an earlier sign-in must not clear the one that replaced it.
          if (mine === generation) reading = null;
        }
      })();
      return reading;
    },
  };
  session.subscribe(followSession);
  return store;
}
