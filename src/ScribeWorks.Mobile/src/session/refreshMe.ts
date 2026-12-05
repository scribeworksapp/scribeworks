import type { SessionStore } from '../core/session/SessionStore';
import type { Me } from '../core/upload/RecordingsApi';

const sameMe = (a: Me, b: Me) =>
  a.signedIn === b.signedIn &&
  a.name === b.name &&
  a.email === b.email &&
  a.photoUrl === b.photoUrl &&
  a.state === b.state &&
  a.isAdmin === b.isAdmin;

// The one place a session ends because the server said so (S13): refreshMe tells these listeners after it clears the
// session, whoever called it. A person signing out on the phone clears the session directly and is not announced here.
const serverSignedOut = new Set<() => void>();
export function onServerSignedOut(listener: () => void): () => void {
  serverSignedOut.add(listener);
  return () => void serverSignedOut.delete(listener);
}

// GET /api/me with the session's bearer (C3). A fresh answer replaces `me` when it differs, and that session change is what
// kicks the pipeline; signedIn: false means the secret was ended or expired, so the session is cleared. A failed request
// (offline, server down) leaves the session as it is: the next foreground tries again.
export async function refreshMe(session: SessionStore, fetchMe: () => Promise<Me>): Promise<void> {
  const before = session.get();
  if (!before) return;
  let me: Me;
  try {
    me = await fetchMe();
  } catch {
    return;
  }
  // Signed out, or signed in as someone else, while the request was out.
  if (session.get()?.secret !== before.secret) return;
  if (!me.signedIn) {
    await session.clear();
    serverSignedOut.forEach((listener) => listener());
    return;
  }
  if (!sameMe(before.me, me)) await session.set({ ...before, me });
}

// The slice of React Native's AppState this needs, so it runs under Vitest.
export interface ForegroundEvents {
  addEventListener(type: 'change', listener: (state: string) => void): { remove(): void };
}

// Refreshes now and each time the app comes back to the foreground. Returns the stop function.
export function refreshMeOnForeground(
  session: SessionStore,
  fetchMe: () => Promise<Me>,
  appState: ForegroundEvents,
): () => void {
  void refreshMe(session, fetchMe);
  const subscription = appState.addEventListener('change', (state) => {
    if (state === 'active') void refreshMe(session, fetchMe);
  });
  return () => subscription.remove();
}
