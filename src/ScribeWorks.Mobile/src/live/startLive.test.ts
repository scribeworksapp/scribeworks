import type { LiveConnectionOptions } from '@scribeworks/core';
import { createFakeLiveConnection, type FakeLiveConnection } from '@scribeworks/core/testing';
import { describe, expect, it } from 'vitest';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { Session } from '../core/session/SessionStore';
import type { Me } from '../core/upload/RecordingsApi';
import { refreshMe } from '../session/refreshMe';
import { liveConnector, startLive, type AppStateNow } from './startLive';

const approved: Me = {
  signedIn: true,
  name: 'Sam',
  email: 'sam@example.com',
  photoUrl: null,
  state: 'approved',
  isAdmin: false,
};
const signedOut: Me = {
  signedIn: false,
  name: null,
  email: null,
  photoUrl: null,
  state: null,
  isAdmin: false,
};
const signedIn: Session = {
  serverUrl: 'https://scribe.example',
  secret: 'swd_x',
  deviceId: 'd1',
  me: approved,
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeAppState(initial = 'active') {
  let listener: (state: string) => void = () => undefined;
  const appState: { currentState: string } & AppStateNow & { change(state: string): void } = {
    currentState: initial,
    addEventListener: (_type, l) => {
      listener = l;
      return { remove: () => (listener = () => undefined) };
    },
    change(state) {
      appState.currentState = state;
      listener(state);
    },
  };
  return appState;
}

// startLive wired as SessionGate wires it: accountChanged and refusals re-read me through refreshMe.
function run({
  session = signedIn as Session | null,
  appState = 'active',
  answer = approved,
} = {}) {
  const store = createFakeSessionStore(session);
  const app = fakeAppState(appState);
  const connections: FakeLiveConnection[] = [];
  let me = answer;
  let fetches = 0;
  const fetchMe = async () => {
    fetches++;
    return me;
  };
  const refresh = () => void refreshMe(store, fetchMe);
  const stop = startLive(
    store,
    app,
    () => {
      const c = createFakeLiveConnection();
      connections.push(c);
      return c;
    },
    refresh,
    refresh,
  );
  return {
    store,
    app,
    connections,
    stop,
    fetches: () => fetches,
    answer: (next: Me) => (me = next),
    latest: () => connections[connections.length - 1],
  };
}

describe('startLive', () => {
  it('startLive_WhenForegroundAndSignedIn_ShouldStart', () => {
    const { connections } = run();

    expect(connections).toHaveLength(1);
    expect(connections[0].starts).toBe(1);
  });

  it('startLive_WhenBackgroundOrSignedOutAtLaunch_ShouldNotStart', () => {
    expect(run({ appState: 'background' }).connections).toHaveLength(0);
    expect(run({ session: null }).connections).toHaveLength(0);
  });

  it('startLive_WhenStateUnknownAtLaunch_ShouldStart', () => {
    expect(run({ appState: 'unknown' }).connections).toHaveLength(1);
  });

  it('startLive_WhenLaunchedInBackground_ShouldStartOnActive', () => {
    const { app, connections } = run({ appState: 'background' });

    app.change('active');

    expect(connections).toHaveLength(1);
  });

  it('startLive_WhenBackgrounded_ShouldStop', () => {
    const { app, connections } = run();

    app.change('inactive');
    expect(connections[0].stops).toBe(0);
    app.change('background');
    expect(connections[0].stops).toBe(1);
    app.change('active');

    expect(connections).toHaveLength(2);
    expect(connections[1].starts).toBe(1);
  });

  it('startLive_WhenSignedOut_ShouldStop', async () => {
    const { store, app, connections } = run();

    await store.clear();
    app.change('background');
    app.change('active');

    expect(connections).toHaveLength(1);
    expect(connections[0].stops).toBe(1);
  });

  it('startLive_WhenSignedInAgain_ShouldConnectWithTheNewSecret', async () => {
    const { store, connections } = run();

    await store.set({ ...signedIn, me: { ...approved, name: 'Sam S' } });
    expect(connections).toHaveLength(1);
    await store.set({ ...signedIn, secret: 'swd_y' });

    expect(connections).toHaveLength(2);
    expect(connections[0].stops).toBe(1);
    expect(connections[1].starts).toBe(1);
  });

  it('startLive_WhenStopped_ShouldStopTheConnectionAndIgnoreTheApp', () => {
    const { app, connections, stop } = run();

    stop();
    app.change('active');

    expect(connections).toHaveLength(1);
    expect(connections[0].stops).toBe(1);
  });

  it('startLive_WhenAccountChanged_ShouldRefreshMe', async () => {
    const { store, latest, answer, fetches } = run({
      session: { ...signedIn, me: { ...approved, state: 'pending' } },
    });
    latest().goLive();
    answer(approved);

    latest().deliver({ type: 'accountChanged' });
    await flush();

    expect(fetches()).toBe(1);
    expect(store.get()?.me.state).toBe('approved');
  });

  it('startLive_WhenRefused401_ShouldSignOut', async () => {
    const { store, latest, answer } = run();
    latest().goLive();
    answer(signedOut);

    latest().refuse(401);
    await flush();

    expect(store.get()).toBeNull();
  });

  it('startLive_WhenDroppedThenRefused_ShouldSignOut', async () => {
    // The session was ended from the web: the server aborts the socket, and the reconnect's negotiate gets 401.
    const { store, app, connections, latest, answer, fetches } = run();
    latest().goLive();
    answer(signedOut);

    latest().drop();
    await flush();
    expect(fetches()).toBe(0);
    latest().refuse(401);
    await flush();
    app.change('background');
    app.change('active');

    expect(fetches()).toBe(1);
    expect(store.get()).toBeNull();
    expect(connections).toHaveLength(1);
  });

  it('startLive_WhenRefused_ShouldConnectAgainOnTheNextForeground', async () => {
    const { app, connections, latest } = run();
    latest().refuse(403);
    await flush();

    app.change('background');
    app.change('active');

    expect(connections).toHaveLength(2);
    expect(connections[1].starts).toBe(1);
  });

  it('startLive_WhenLiveAgain_ShouldRefreshMeOnce', async () => {
    const { latest, fetches } = run();
    latest().goLive();
    await flush();
    expect(fetches()).toBe(0);

    latest().drop();
    latest().goLive();
    await flush();
    latest().deliver({ type: 'devicesChanged' });
    await flush();

    expect(fetches()).toBe(1);
  });

  it('startLive_WhenRecordingEvent_ShouldIgnoreIt', async () => {
    const { store, latest, fetches } = run();
    const before = store.get();
    latest().goLive();

    latest().deliver({ type: 'recordingChanged', recordingId: 'r1' });
    latest().deliver({ type: 'recordingDeleted', recordingId: 'r1' });
    latest().deliver({ type: 'peopleChanged' });
    await flush();

    expect(fetches()).toBe(0);
    expect(store.get()).toBe(before);
  });
});

describe('liveConnector', () => {
  it('liveConnector_WhenConnecting_ShouldUseTheSessionServerAndCurrentSecret', async () => {
    const store = createFakeSessionStore(signedIn);
    const seen: LiveConnectionOptions[] = [];
    const connect = liveConnector(store, (options) => {
      seen.push(options);
      return createFakeLiveConnection();
    });

    connect();
    const token = seen[0].accessToken!;
    const first = token();
    await store.clear();

    expect(seen[0].baseUrl).toBe('https://scribe.example');
    expect(first).toBe('swd_x');
    expect(token()).toBeNull();
  });
});
