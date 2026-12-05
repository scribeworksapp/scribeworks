import { render, screen, waitFor } from '@testing-library/react-native';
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

function mount(session: ReturnType<typeof createFakeSessionStore>, answer: Me) {
  const api = { ...createFakeRecordingsApi(), me: async () => answer };
  return render(
    <ServicesProvider overrides={{ session, api }}>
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
    await mount(session, {
      signedIn: false,
      name: null,
      email: null,
      photoUrl: null,
      state: null,
      isAdmin: false,
    });

    await waitFor(() => expect(screen.getByTestId(screenTestIds.signIn)).toBeOnTheScreen());
    expect(session.get()).toBeNull();
  });
});
