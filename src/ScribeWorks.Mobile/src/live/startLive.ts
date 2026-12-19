import type { LiveConnection, LiveConnectionOptions } from '@scribeworks/core';
import { LIVE_HUB_PATH } from '@scribeworks/core';
import type { Pipeline } from '../core/pipeline/Pipeline';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { SessionStore } from '../core/session/SessionStore';
import { appPath } from '../upload/appUrl';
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
      hubPath: appPath(LIVE_HUB_PATH),
      accessToken: () => session.get()?.secret ?? null,
    });
}

// What the live 'recordingChanged' event does for the phone: when it names a row waiting on the server, that row is asked
// about at once, not at its next check time. Any other recording is ignored.
export function serverRowKicker(
  repo: RecordingsRepo,
  pipeline: Pipeline,
): (recordingId: string) => void {
  return (recordingId) => {
    void (async () => {
      const row = (await repo.list()).find(
        (r) => r.serverId === recordingId && r.stage === 'on_server',
      );
      if (!row) return;
      if (row.server?.checkAfter !== undefined)
        await repo.update(row.id, { server: { ...row.server, checkAfter: undefined } });
      pipeline.kick();
    })().catch(() => undefined);
  };
}

// Holds a live connection while the app is in the foreground and signed in (D2). Only accountChanged matters to the
// phone: it shows no server recordings or devices, so every other event is ignored, except recordingChanged, which goes to
// onRecordingChanged when one is given (a row waiting for the server's lines).
// - accountChanged calls onAccountChanged, and so does each move into 'live': the first one, since an event sent after
//   the foreground's /api/me answered but before the hub joined the group is lost, and each return after a lost
//   connection, since an event sent while it was away is not sent again.
// - A refusal (401 or 403) calls onRefused. The phone learns that a session was ended from the web this way: the server
//   aborts the socket, the reconnect's negotiate gets 401. onRefused re-reads me, and a signed-out me clears the session.
// Returns the stop function.
export function startLive(
  session: SessionStore,
  appState: AppStateNow,
  connect: () => LiveConnection,
  onAccountChanged: () => void,
  onRefused: (status: 401 | 403) => void,
  onRecordingChanged?: (recordingId: string) => void,
): () => void {
  // At launch the state can still be unknown (null, or 'unknown' on iOS) while the app is on screen; only a launch in
  // the background (a headless task) waits for 'active'.
  let foreground = appState.currentState !== 'background';
  let connection: LiveConnection | null = null;
  // The secret the connection was opened with: a different one (signed in again) needs a new connection.
  let secret: string | null = null;
  // Removes this module's listeners from the current connection.
  let detach: () => void = () => undefined;

  const close = () => {
    if (!connection) return;
    const closing = connection;
    connection = null;
    secret = null;
    detach();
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
    const offState = opened.onState((state) => {
      if (state === 'live') onAccountChanged();
    });
    const offEvent = opened.onEvent((e) => {
      if (e.type === 'accountChanged') onAccountChanged();
      else if (e.type === 'recordingChanged') onRecordingChanged?.(e.recordingId);
    });
    const offRefused = opened.onRefused((status) => {
      // A refused connection never retries: the next foreground opens a new one.
      if (connection === opened) {
        connection = null;
        secret = null;
        detach();
      }
      onRefused(status);
    });
    detach = () => {
      offState();
      offEvent();
      offRefused();
      detach = () => undefined;
    };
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
