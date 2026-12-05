import { createFakeLiveConnection, type FakeLiveConnection } from '@scribeworks/core/testing';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { Session } from '../core/session/SessionStore';
import type { Me } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../core/upload/fakeUpload';
import { screenTestIds } from '../screens/screenTestIds';
import { ServicesProvider } from './ServicesProvider';
import { SessionGate, gateTestIds } from './SessionGate';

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
) {
  const api = {
    ...createFakeRecordingsApi(),
    me: async () => (typeof answer === 'function' ? answer() : answer),
  };
  const live = () => {
    const connection = createFakeLiveConnection();
    connections.push(connection);
    return connection;
  };
  return render(
    <ServicesProvider overrides={{ session, api, live }}>
      <SessionGate>
        <Text testID="app">app</Text>
      </SessionGate>
    </ServicesProvider>,
  );
}

describe('gate', () => {
  it('no session shows sign-in', async () => {
    await mount(createFakeSessionStore(), me('approved'));

    expect(screen.getByTestId(screenTestIds.signIn)).toBeOnTheScreen();
    expect(screen.queryByTestId('app')).toBeNull();
  });

  it('pending shows waiting for approval', async () => {
    await mount(createFakeSessionStore(sessionWith(me('pending'))), me('pending'));

    expect(screen.getByTestId(gateTestIds.waiting)).toBeOnTheScreen();
    expect(screen.getByTestId('app')).toBeOnTheScreen();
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
});
