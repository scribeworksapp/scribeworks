import { describe, expect, it } from 'vitest';
import type { Session, SessionStore } from '../core/session/SessionStore';
import type { Me } from '../core/upload/RecordingsApi';
import { refreshMe, refreshMeOnForeground } from './refreshMe';

const pending: Me = {
  signedIn: true,
  name: 'Sam',
  email: 'sam@example.com',
  photoUrl: null,
  state: 'pending',
  isAdmin: false,
};
const approved: Me = { ...pending, state: 'approved' };
const signedOut: Me = {
  signedIn: false,
  name: null,
  email: null,
  photoUrl: null,
  state: null,
  isAdmin: false,
};

function memorySession(me: Me) {
  let current: Session | null = {
    serverUrl: 'https://scribe.example',
    secret: 'swd_x',
    deviceId: 'd1',
    me,
  };
  const listeners = new Set<() => void>();
  let changes = 0;
  const store: SessionStore = {
    get: () => current,
    set: async (next) => {
      current = next;
      changes++;
      listeners.forEach((l) => l());
    },
    clear: async () => {
      current = null;
      changes++;
      listeners.forEach((l) => l());
    },
    subscribe: (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
  return { store, changes: () => changes };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('refreshMe', () => {
  it('updates me on foreground', async () => {
    const { store } = memorySession(pending);
    let onChange: (state: string) => void = () => undefined;
    let answer = pending;
    const stop = refreshMeOnForeground(store, async () => answer, {
      addEventListener: (_type, listener) => {
        onChange = listener;
        return { remove: () => undefined };
      },
    });
    await flush();
    expect(store.get()?.me.state).toBe('pending');

    answer = approved;
    onChange('background');
    await flush();
    expect(store.get()?.me.state).toBe('pending');
    onChange('active');
    await flush();

    expect(store.get()?.me.state).toBe('approved');
    stop();
  });

  it('writes nothing when me is unchanged', async () => {
    const { store, changes } = memorySession(approved);

    await refreshMe(store, async () => ({ ...approved }));

    expect(changes()).toBe(0);
  });

  it('signedIn false clears the session', async () => {
    const { store } = memorySession(approved);

    await refreshMe(store, async () => signedOut);

    expect(store.get()).toBeNull();
  });

  it('a failed request keeps the session', async () => {
    const { store } = memorySession(pending);

    await refreshMe(store, async () => {
      throw new Error('offline');
    });

    expect(store.get()?.me.state).toBe('pending');
  });
});
