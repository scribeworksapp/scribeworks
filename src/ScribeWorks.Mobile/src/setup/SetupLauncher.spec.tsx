import { act, render, waitFor } from '@testing-library/react-native';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { Me } from '../core/upload/RecordingsApi';
import { createFakeSetupStore } from '../core/setup/fakeSetupStore';
import { createStoredSetupStore } from './storedSetupStore';
import { ServicesProvider } from '../services/ServicesProvider';
import { SetupLauncher } from './SetupLauncher';

const mockReplace = jest.fn();
let mockPathname = '/';
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => mockPathname,
}));

const me = (state: Me['state']): Me => ({
  signedIn: true,
  name: 'Priya Shah',
  email: 'p@example.com',
  photoUrl: null,
  state,
  isAdmin: false,
});
const sessionFor = (state: Me['state']) =>
  createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
    secret: 'swd_x',
    deviceId: 'd1',
    me: me(state),
  });

beforeEach(() => {
  mockReplace.mockClear();
  mockPathname = '/';
});

describe('SetupLauncher', () => {
  it('FirstSignInOpensTheWizardOnce', async () => {
    const setup = createFakeSetupStore({ seen: false, steps: {} });
    const view = await render(
      <ServicesProvider overrides={{ setup, session: sessionFor('approved') }}>
        <SetupLauncher />
      </ServicesProvider>,
    );
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/setup?mode=first'));
    await waitFor(() => expect(setup.get().seen).toBe(true));
    await view.rerender(
      <ServicesProvider overrides={{ setup, session: sessionFor('approved') }}>
        <SetupLauncher />
      </ServicesProvider>,
    );
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it('ExistingInstallGetsNoWizard', async () => {
    // No stored file and a session already held at launch: marked seen on the first load (D10, D24).
    const setup = createStoredSetupStore(
      { load: async () => null, save: async () => undefined },
      () => true,
    );
    await render(
      <ServicesProvider overrides={{ setup, session: sessionFor('approved') }}>
        <SetupLauncher />
      </ServicesProvider>,
    );
    await setup.load();
    await act(async () => undefined);
    expect(setup.get().seen).toBe(true);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('PendingPersonGetsNoWizardUntilApproved', async () => {
    const setup = createFakeSetupStore({ seen: false, steps: {} });
    const session = sessionFor('pending');
    await render(
      <ServicesProvider overrides={{ setup, session }}>
        <SetupLauncher />
      </ServicesProvider>,
    );
    await act(async () => undefined);
    expect(mockReplace).not.toHaveBeenCalled();
    expect(setup.get().seen).toBe(false);

    await act(async () => {
      await session.set({ ...session.get()!, me: me('approved') });
    });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/setup?mode=first'));
  });

  it('ReopeningTheAppGoesToRecordings', async () => {
    // The wizard was opened (and so marked seen) and closed part-way: the next launch stays on Recordings.
    const setup = createFakeSetupStore({
      seen: true,
      steps: { welcome: 'done' },
      stoppedAt: 'languages',
    });
    await render(
      <ServicesProvider overrides={{ setup, session: sessionFor('approved') }}>
        <SetupLauncher />
      </ServicesProvider>,
    );
    await act(async () => undefined);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('does not open while already on the setup route', async () => {
    mockPathname = '/setup';
    const setup = createFakeSetupStore({ seen: false, steps: {} });
    await render(
      <ServicesProvider overrides={{ setup, session: sessionFor('approved') }}>
        <SetupLauncher />
      </ServicesProvider>,
    );
    await act(async () => undefined);
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
