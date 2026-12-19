import type { LiveConnection, LiveConnectionOptions } from '@scribeworks/core';
import { createFakeLiveConnection, type FakeLiveConnection } from '@scribeworks/core/testing';
import { describe, expect, it } from 'vitest';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { Session } from '../core/session/SessionStore';
import type { Me } from '../core/upload/RecordingsApi';
import { refreshMe } from '../session/refreshMe';
import { createFakePipeline } from '../core/pipeline/fakePipeline';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { liveConnector, serverRowKicker, startLive, type AppStateNow } from './startLive';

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
    const pending: Me = { ...approved, state: 'pending' };
    const { store, latest, answer, fetches } = run({
      session: { ...signedIn, me: pending },
      answer: pending,
    });
    latest().goLive();
    await flush();
    expect(store.get()?.me.state).toBe('pending');
    answer(approved);

    latest().deliver({ type: 'accountChanged' });
    await flush();

    expect(fetches()).toBe(2);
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
    expect(fetches()).toBe(1);
    latest().refuse(401);
    await flush();
    app.change('background');
    app.change('active');

    expect(fetches()).toBe(2);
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

  // An accountChanged sent after the foreground's /api/me answered but before the hub joined the group is lost.
  it('startLive_WhenFirstLive_ShouldRefreshMeOnce', async () => {
    const { latest, fetches } = run();
    await flush();
    expect(fetches()).toBe(0);

    latest().goLive();
    latest().goLive();
    latest().deliver({ type: 'devicesChanged' });
    await flush();

    expect(fetches()).toBe(1);
  });

  it('startLive_WhenLiveAgain_ShouldRefreshMeOnce', async () => {
    const { latest, fetches } = run();
    latest().goLive();
    await flush();
    expect(fetches()).toBe(1);

    latest().drop();
    latest().goLive();
    await flush();
    latest().deliver({ type: 'devicesChanged' });
    await flush();

    expect(fetches()).toBe(2);
  });

  it('startLive_WhenClosedOrRefused_ShouldRemoveItsListeners', () => {
    const app = fakeAppState();
    const store = createFakeSessionStore(signedIn);
    const counts: { added: number; removed: number }[] = [];
    const fakes: FakeLiveConnection[] = [];
    const counted = (): LiveConnection => {
      const fake = createFakeLiveConnection();
      fakes.push(fake);
      const count = { added: 0, removed: 0 };
      counts.push(count);
      const track =
        <T>(add: (listener: (value: T) => void) => () => void) =>
        (listener: (value: T) => void) => {
          count.added++;
          const off = add(listener);
          return () => {
            count.removed++;
            off();
          };
        };
      return {
        ...fake,
        onState: track(fake.onState),
        onEvent: track(fake.onEvent),
        onRefused: track(fake.onRefused),
      };
    };
    startLive(
      store,
      app,
      counted,
      () => undefined,
      () => undefined,
    );

    app.change('background');
    app.change('active');
    fakes[1].refuse(401);

    expect(counts).toEqual([
      { added: 3, removed: 3 },
      { added: 3, removed: 3 },
    ]);
  });

  it('startLive_WhenRecordingEvent_ShouldIgnoreIt', async () => {
    const { store, latest, fetches } = run();
    const before = store.get();
    latest().goLive();
    await flush();
    const afterLive = fetches();

    latest().deliver({ type: 'recordingChanged', recordingId: 'r1' });
    latest().deliver({ type: 'recordingDeleted', recordingId: 'r1' });
    latest().deliver({ type: 'peopleChanged' });
    await flush();

    expect(fetches()).toBe(afterLive);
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
    expect(seen[0].hubPath).toBe('/api/app/hubs/live');
    expect(first).toBe('swd_x');
    expect(token()).toBeNull();
  });
});

describe('recordingChanged for a row waiting on the server', () => {
  async function wired() {
    const repo = createMemoryRepo();
    const pipeline = createFakePipeline();
    const store = createFakeSessionStore(signedIn);
    const app = fakeAppState();
    const connections: FakeLiveConnection[] = [];
    startLive(
      store,
      app,
      () => {
        const c = createFakeLiveConnection();
        connections.push(c);
        return c;
      },
      () => undefined,
      () => undefined,
      serverRowKicker(repo, pipeline),
    );
    const add = async (externalId: string, serverId: string, stage: 'on_server' | 'uploaded') => {
      const { recording } = await repo.add({
        sourceKind: 'mic',
        sourceName: 'Phone mic',
        externalId,
        title: externalId,
        recordedAt: '2026-12-18T07:00:00+07:00',
        durationMs: 1000,
        audioUri: null,
        mimeType: 'audio/mp4',
        stage,
      });
      return repo.update(recording.id, {
        serverId,
        server: { state: 'running', progressPct: 10, checkAfter: Date.now() + 60_000 },
      });
    };
    return {
      repo,
      pipeline,
      add,
      event: (id: string) => connections[0].deliver({ type: 'recordingChanged', recordingId: id }),
    };
  }

  it('startLive_WhenRecordingChangedForAServerRow_ShouldKickAndLiftItsWait', async () => {
    const { repo, pipeline, add, event } = await wired();
    const row = await add('a', 'srv-a', 'on_server');

    event('srv-a');
    await flush();

    expect(pipeline.kicks).toBe(1);
    expect((await repo.get(row.id))?.server?.checkAfter).toBeUndefined();
  });

  it('startLive_WhenRecordingChangedForAnotherRow_ShouldNotKick', async () => {
    const { pipeline, add, event } = await wired();
    await add('a', 'srv-a', 'on_server');
    await add('b', 'srv-b', 'uploaded');

    event('srv-b');
    event('srv-unknown');
    await flush();

    expect(pipeline.kicks).toBe(0);
  });
});
