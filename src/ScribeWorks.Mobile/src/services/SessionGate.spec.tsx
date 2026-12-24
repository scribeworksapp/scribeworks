import { createFakeLiveConnection, type FakeLiveConnection } from '@scribeworks/core/testing';
import { act, render, screen, waitFor, within } from '@testing-library/react-native';
import { Text } from 'react-native';
import { createFakeRecordingsRepo } from '../core/recordings/fakeRecordingsRepo';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { Session } from '../core/session/SessionStore';
import type { Me, RecordingsApi } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../core/upload/fakeUpload';
import { screenTestIds } from '../screens/screenTestIds';
import { ServicesProvider } from './ServicesProvider';
import { refreshMe } from '../session/refreshMe';
import { SessionGate, gateTestIds, signedOutHref } from './SessionGate';

const me = (state: Me['state']): Me => ({
  signedIn: true,
  name: 'Sam',
  email: 'sam@example.com',
  photoUrl: null,
  state,
  isAdmin: false,
});
const sessionWith = (m: Me): Session => ({
  serverUrl: 'https://scribe.example',
  secret: 'swd_x',
  deviceId: 'd1',
  me: m,
});

const signedOut: Me = {
  signedIn: false,
  name: null,
  email: null,
  photoUrl: null,
  state: null,
  isAdmin: false,
};

function mount(
  session: ReturnType<typeof createFakeSessionStore>,
  answer: Me | (() => Me),
  connections: FakeLiveConnection[] = [],
  repo = createFakeRecordingsRepo(),
  syncVoicePrint: () => Promise<void> = async () => undefined,
  overrides: Partial<RecordingsApi> = {},
) {
  const api = {
    ...createFakeRecordingsApi(),
    ...overrides,
    me: async () => (typeof answer === 'function' ? answer() : answer),
  };
  const live = () => {
    const connection = createFakeLiveConnection();
    connections.push(connection);
    return connection;
  };
  return render(
    <ServicesProvider overrides={{ session, api, live, repo, syncVoicePrint }}>
      <SessionGate>
        <Text testID="app">app</Text>
      </SessionGate>
    </ServicesProvider>,
  );
}

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => '/',
  // SignInScreen reads the notice param; at '/' there is none.
  useLocalSearchParams: () => ({}),
}));

beforeEach(() => mockReplace.mockClear());

describe('gate', () => {
  it('no session shows sign-in', async () => {
    await mount(createFakeSessionStore(), me('approved'));

    expect(screen.getByTestId(screenTestIds.signIn)).toBeOnTheScreen();
    expect(screen.queryByTestId('app')).toBeNull();
  });

  it('SessionGate: a pending account shows one banner', async () => {
    await mount(createFakeSessionStore(sessionWith(me('pending'))), me('pending'));

    const banner = screen.getByTestId(gateTestIds.waiting);
    expect(within(banner).getByText('Waiting for an admin')).toBeOnTheScreen();
    expect(within(banner).getByText(/nothing uploads yet/)).toBeOnTheScreen();
    expect(screen.getAllByTestId(gateTestIds.waiting)).toHaveLength(1);
    expect(screen.getByTestId('app')).toBeOnTheScreen();
  });

  it('pending shows waiting for approval', async () => {
    await mount(createFakeSessionStore(sessionWith(me('pending'))), me('pending'));

    expect(screen.getByTestId(gateTestIds.waiting)).toBeOnTheScreen();
    expect(screen.getByTestId('app')).toBeOnTheScreen();
  });

  it('an account state this build does not know shows its own banner, not the approved app alone', async () => {
    await mount(createFakeSessionStore(sessionWith(me('unknown'))), me('unknown'));

    const banner = screen.getByTestId(gateTestIds.unknownState);
    expect(within(banner).getByText('Account status not recognised')).toBeOnTheScreen();
    expect(screen.queryByTestId(gateTestIds.waiting)).toBeNull();
    expect(screen.getByTestId('app')).toBeOnTheScreen();
  });

  it('a rejected account shows its own banner and not the approved app alone', async () => {
    await mount(createFakeSessionStore(sessionWith(me('rejected'))), me('rejected'));

    const banner = screen.getByTestId(gateTestIds.rejected);
    expect(within(banner).getByText('This account was not approved')).toBeOnTheScreen();
    expect(screen.queryByTestId(gateTestIds.unknownState)).toBeNull();
  });

  it('approval on launch refresh clears the banner', async () => {
    const session = createFakeSessionStore(sessionWith(me('pending')));
    await mount(session, me('approved'));

    await waitFor(() => expect(screen.queryByTestId(gateTestIds.waiting)).toBeNull());
    expect(session.get()?.me.state).toBe('approved');
  });

  it('signed-out me clears session', async () => {
    const session = createFakeSessionStore(sessionWith(me('approved')));
    await mount(session, signedOut);

    await waitFor(() => expect(screen.getByTestId(screenTestIds.signIn)).toBeOnTheScreen());
    expect(session.get()).toBeNull();
  });

  it('live approval clears the banner', async () => {
    const session = createFakeSessionStore(sessionWith(me('pending')));
    const connections: FakeLiveConnection[] = [];
    let answer = me('pending');
    await mount(session, () => answer, connections);
    expect(connections).toHaveLength(1);

    answer = me('approved');
    await act(async () => {
      connections[0].goLive();
      connections[0].deliver({ type: 'accountChanged' });
    });

    await waitFor(() => expect(screen.queryByTestId(gateTestIds.waiting)).toBeNull());
  });

  it('a recording takes the name the server gives it, on opening and on a live change', async () => {
    const repo = createFakeRecordingsRepo();
    const { recording } = await repo.add({
      sourceKind: 'mic',
      sourceName: 'Phone mic',
      externalId: 'a',
      title: 'Phone mic · 18 Dec 11:32',
      recordedAt: '2026-12-18T11:32:00+07:00',
      durationMs: 1000,
      audioUri: null,
      mimeType: 'audio/mp4',
    });
    await repo.update(recording.id, { stage: 'uploaded', serverId: 'srv-1' });
    let title = 'Planning board launch dates';
    const listMine = jest.fn(async () => [{ id: 'srv-1', title }]);
    const connections: FakeLiveConnection[] = [];
    await mount(
      createFakeSessionStore(sessionWith(me('approved'))),
      me('approved'),
      connections,
      repo,
      undefined,
      { listMine },
    );
    await waitFor(async () => expect((await repo.get(recording.id))?.title).toBe(title));

    title = 'Launch dates';
    await act(async () =>
      connections[0].deliver({ type: 'recordingChanged', recordingId: 'srv-1' }),
    );

    await waitFor(async () => expect((await repo.get(recording.id))?.title).toBe('Launch dates'));
    const reads = listMine.mock.calls.length;
    await act(async () =>
      connections[0].deliver({ type: 'recordingChanged', recordingId: 'other' }),
    );
    expect(listMine).toHaveBeenCalledTimes(reads);
  });

  it('live accountChanged syncs the voice print', async () => {
    const session = createFakeSessionStore(sessionWith(me('approved')));
    const connections: FakeLiveConnection[] = [];
    const syncVoicePrint = jest.fn(async () => undefined);
    await mount(session, me('approved'), connections, createFakeRecordingsRepo(), syncVoicePrint);
    // Once at start.
    expect(syncVoicePrint).toHaveBeenCalledTimes(1);

    await act(async () => {
      connections[0].deliver({ type: 'accountChanged' });
    });

    expect(syncVoicePrint).toHaveBeenCalledTimes(2);
  });

  it('session ended from the web signs out', async () => {
    const session = createFakeSessionStore(sessionWith(me('approved')));
    const connections: FakeLiveConnection[] = [];
    let answer = me('approved');
    await mount(session, () => answer, connections);

    answer = signedOut;
    await act(async () => {
      connections[0].goLive();
      connections[0].drop();
      connections[0].refuse(401);
    });

    await waitFor(() => expect(screen.getByTestId(screenTestIds.signIn)).toBeOnTheScreen());
    expect(session.get()).toBeNull();
  });

  it('a 401 goes to sign-in with the signed-out notice and leaves the upload queue alone', async () => {
    const session = createFakeSessionStore(sessionWith(me('approved')));
    const repo = createFakeRecordingsRepo();
    await repo.add({
      sourceKind: 'file',
      sourceName: 'Phone',
      externalId: 'x1',
      title: 'Queued note',
      recordedAt: '2026-12-05T01:00:00Z',
      durationMs: 1000,
      audioUri: 'file:///a.m4a',
      mimeType: 'audio/mp4',
    });
    await mount(session, signedOut, [], repo);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/sign-in?notice=signed_out'));
    expect(signedOutHref).toBe('/sign-in?notice=signed_out');
    expect(session.get()).toBeNull();
    expect((await repo.list()).map((r) => r.title)).toEqual(['Queued note']);
  });

  it('a 401 found by another screen (home list, shared recording) leads to the notice too', async () => {
    const session = createFakeSessionStore(sessionWith(me('approved')));
    await mount(session, me('approved'));
    expect(mockReplace).not.toHaveBeenCalled();

    // What RecordingsScreen and SharedRecordingScreen do after a 401: re-check me with the same helper.
    await act(async () => {
      await refreshMe(session, async () => signedOut);
    });

    expect(mockReplace).toHaveBeenCalledWith(signedOutHref);
    expect(session.get()).toBeNull();
  });

  it('a remounted gate navigates once, not once per mount', async () => {
    const session = createFakeSessionStore(sessionWith(me('approved')));
    const first = await mount(session, me('approved'));
    await first.unmount();
    await mount(session, me('approved'));
    mockReplace.mockClear();

    await act(async () => {
      await refreshMe(session, async () => signedOut);
    });

    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it('signing out on the phone does not show the notice', async () => {
    const session = createFakeSessionStore(sessionWith(me('approved')));
    await mount(session, me('approved'));

    await act(async () => {
      await session.clear();
    });

    expect(screen.getByTestId(screenTestIds.signIn)).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
