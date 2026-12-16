import { render, screen } from '@testing-library/react-native';
import { createFakeAdminSetupApi } from '../../core/admin/fakeAdminSetupApi';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { DoneStep, doneTestIds } from './DoneStep';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example',
  secret: 'swd_x',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Ada',
    email: 'ada@acme.example',
    photoUrl: null,
    state: 'approved',
    isAdmin: true,
  },
});

async function show(show: boolean) {
  const adminSetup = createFakeAdminSetupApi({
    setup: {
      aiProvider: { show: false, reason: null, providerName: null },
      whoCanJoin: { show, reason: 'unknown' },
    },
    signUp: { mode: 'unknown', allowedDomains: [], modeLocked: false, domainsLocked: false },
  });
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ session, adminSetup }}>
        <DoneStep
          mode="first"
          progress={{ index: 4, count: 5 }}
          next={jest.fn()}
          skip={jest.fn()}
          close={jest.fn()}
        />
      </ServicesProvider>
    </ToastProvider>,
  );
}

describe('DoneStep with a value the app has never seen', () => {
  it('an unknown who-can-join mode claims neither approval nor invites', async () => {
    await show(true);
    expect(await screen.findByText('Set on your server')).toBeOnTheScreen();
    expect(screen.queryByText('People you approve')).toBeNull();
    expect(screen.queryByText('Only people you invite')).toBeNull();
  });

  it('an unknown admin step reason follows the servers show', async () => {
    await show(false);
    await screen.findByTestId(doneTestIds.aiProvider);
    expect(screen.queryByTestId(doneTestIds.whoCanJoin)).toBeNull();
  });
});
