import type { Session, SessionStore } from './SessionStore';

export function createFakeSessionStore(initial: Session | null = null): SessionStore {
  let session = initial;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  return {
    get: () => session,
    set: async (next) => {
      session = next;
      notify();
    },
    clear: async () => {
      session = null;
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
