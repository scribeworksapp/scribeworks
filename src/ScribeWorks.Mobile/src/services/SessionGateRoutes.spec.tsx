import { createFakeLiveConnection } from '@scribeworks/core/testing';
import { renderRouter, screen } from 'expo-router/testing-library';
import { Slot, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { createFakeRecordingsRepo } from '../core/recordings/fakeRecordingsRepo';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { Me } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../core/upload/fakeUpload';
import { ServicesProvider } from './ServicesProvider';
import { SessionGate } from './SessionGate';

// expo-router/testing-library registers its own reanimated mock, which throws under jest and leaves `{}`, replacing the
// hand-written fake in jest.setup.ts that the theme's controls need. Skip it (jest.setup.ts already sets up gesture-handler
// and worklets) and keep the one thing of its that renderRouter needs: a fixed link scheme.
jest.mock('expo-router/build/testing-library/mocks', () => ({}));
jest.mock('expo-linking', () => ({
  ...jest.requireActual('expo-linking'),
  createURL: (path: string) => `yourscheme://${path}`,
  resolveScheme: () => 'yourscheme',
  addEventListener: () => ({ remove: () => undefined }),
}));

const signedOut: Me = {
  signedIn: false,
  name: null,
  email: null,
  photoUrl: null,
  state: null,
  isAdmin: false,
};
const approved: Me = {
  signedIn: true,
  name: 'Sam',
  email: 'sam@example.com',
  photoUrl: null,
  state: 'approved',
  isAdmin: false,
};

// Stands in for SignInScreen's notice line, which reads the `notice` search param.
function SignInRoute() {
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  return (
    <Text testID="sign-in-route">
      {notice === 'signed_out' ? 'This phone was signed out on the web.' : 'Sign in'}
    </Text>
  );
}

// The real route structure: a root layout with the gate around the navigator, as app/_layout.tsx has it.
describe('SessionGate over the router', () => {
  it('a server sign-out ends on /sign-in showing the signed-out notice', async () => {
    const session = createFakeSessionStore({
      serverUrl: 'https://scribe.example',
      secret: 'swd_x',
      deviceId: 'd1',
      me: approved,
    });
    const api = { ...createFakeRecordingsApi(), me: async () => signedOut };
    await renderRouter(
      {
        _layout: () => (
          <ServicesProvider
            overrides={{
              session,
              api,
              repo: createFakeRecordingsRepo(),
              live: () => createFakeLiveConnection(),
            }}
          >
            <SessionGate>
              <Slot />
            </SessionGate>
          </ServicesProvider>
        ),
        index: () => <Text testID="home">home</Text>,
        'sign-in': SignInRoute,
      },
      { initialUrl: '/' },
    );

    expect(await screen.findByText('This phone was signed out on the web.')).toBeOnTheScreen();
    expect(screen).toHavePathname('/sign-in');
    expect(screen).toHaveSearchParams({ notice: 'signed_out' });
    expect(session.get()).toBeNull();
  });
});
