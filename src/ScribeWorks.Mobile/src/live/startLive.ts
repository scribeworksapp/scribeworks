import type { LiveConnection, LiveConnectionOptions } from '@scribeworks/core';
import type { SessionStore } from '../core/session/SessionStore';
import type { ForegroundEvents } from '../session/refreshMe';

// The slice of React Native's AppState this needs, so it runs under Vitest.
export interface AppStateNow extends ForegroundEvents {
  readonly currentState?: string | null;
}

// A connection to the session's server with its secret (contract L4). Called only while a session exists. The token is
// read on each (re)connect, so a later sign-out sends none.
export function liveConnector(
  session: SessionStore,
  live: (options: LiveConnectionOptions) => LiveConnection,
): () => LiveConnection {
  return () =>
    live({
      baseUrl: session.get()!.serverUrl,
      accessToken: () => session.get()?.secret ?? null,
    });
}

// Holds a live connection while the app is in the foreground and signed in (D2). Only accountChanged matters to the
// phone: it shows no server recordings or devices, so every other event is ignored.
// - accountChanged calls onAccountChanged, and so does each return to 'live' after a lost connection, since an event
//   sent while it was away is not sent again.
// - A refusal (401 or 403) calls onRefused. The phone learns that a session was ended from the web this way: the server
//   aborts the socket, the reconnect's negotiate gets 401. onRefused re-reads me, and a signed-out me clears the session.
// Returns the stop function.
export function startLive(
  session: SessionStore,
  appState: AppStateNow,
  connect: () => LiveConnection,
  onAccountChanged: () => void,
  onRefused: (status: 401 | 403) => void,
): () => void {
  // At launch the state can still be unknown (null, or 'unknown' on iOS) while the app is on screen; only a launch in
  // the background (a headless task) waits for 'active'.
  let foreground = appState.currentState !== 'background';
  let connection: LiveConnection | null = null;
  // The secret the connection was opened with: a different one (signed in again) needs a new connection.
  let secret: string | null = null;

  const close = () => {
    if (!connection) return;
    const closing = connection;
    connection = null;
    secret = null;
    void closing.stop();
  };

  const open = () => {
    const current = session.get();
    if (!foreground || !current) return close();
    if (connection && secret === current.secret) return;
    close();
    const opened = connect();
    connection = opened;
    secret = current.secret;
    let wasLive = false;
    let lost = false;
    opened.onState((state) => {
      if (state === 'reconnecting' && wasLive) lost = true;
      if (state !== 'live') return;
      wasLive = true;
      if (!lost) return;
      lost = false;
      onAccountChanged();
    });
    opened.onEvent((e) => {
      if (e.type === 'accountChanged') onAccountChanged();
    });
    opened.onRefused((status) => {
      // A refused connection never retries: the next foreground opens a new one.
      if (connection === opened) {
        connection = null;
        secret = null;
      }
      onRefused(status);
    });
    opened.start();
  };

  const appSubscription = appState.addEventListener('change', (state) => {
    if (state === 'active') {
      foreground = true;
      open();
    } else if (state === 'background') {
      // 'inactive' (iOS: the app switcher, a system sheet) keeps the connection.
      foreground = false;
      close();
    }
  });
  const unsubscribeSession = session.subscribe(open);
  open();

  return () => {
    appSubscription.remove();
    unsubscribeSession();
    close();
  };
}
