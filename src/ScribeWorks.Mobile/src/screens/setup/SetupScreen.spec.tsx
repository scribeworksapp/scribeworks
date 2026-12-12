import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeAdminSetupApi } from '../../core/admin/fakeAdminSetupApi';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { createFakeSetupStore } from '../../core/setup/fakeSetupStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { screenTestIds } from '../screenTestIds';
import { SetupScreen } from './SetupScreen';

const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, canGoBack: () => true, replace: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com',
  secret: 'swd_x',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Priya Shah',
    email: 'p@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
});

beforeEach(() => {
  mockBack.mockClear();
  mockParams = {};
});

describe('SetupScreen', () => {
  it('SetupScreenWalksTheCoreSteps', async () => {
    const setup = createFakeSetupStore({ seen: false, steps: {} });
    await render(
      <ServicesProvider overrides={{ setup, session, adminSetup: createFakeAdminSetupApi() }}>
        <SetupScreen />
      </ServicesProvider>,
    );
    expect(await screen.findByText('Welcome, Priya')).toBeTruthy();
    expect(screen.getByText('1 of 5')).toBeTruthy();

    await fireEvent.press(screen.getByText('Set up'));
    expect(await screen.findByText('Which languages do you speak in recordings?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Skip'));
    expect(await screen.findByText('Let ScribeWorks record and finish the work')).toBeTruthy();
    await fireEvent.press(screen.getByText('Next'));
    expect(await screen.findByText('What leaves this phone')).toBeTruthy();
    await fireEvent.press(screen.getByText('Next'));
    expect(await screen.findByText("You're set up")).toBeTruthy();
    expect(screen.getByText('5 of 5')).toBeTruthy();
    await fireEvent.press(screen.getByText('Finish'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(setup.get().steps).toMatchObject({
      welcome: 'done',
      languages: 'skipped',
      permissions: 'done',
      upload: 'done',
      done: 'done',
    });
    expect(setup.get().seen).toBe(true);
  });

  it('adds the admin steps for an admin on a server with no AI provider', async () => {
    const admin = createFakeSessionStore({
      ...session.get()!,
      me: { ...session.get()!.me, isAdmin: true },
    });
    await render(
      <ServicesProvider
        overrides={{
          setup: createFakeSetupStore({ seen: false, steps: {} }),
          session: admin,
          adminSetup: createFakeAdminSetupApi(),
        }}
      >
        <SetupScreen />
      </ServicesProvider>,
    );
    expect(await screen.findByText('1 of 7')).toBeTruthy();
  });

  it('shows one step with no progress in single mode', async () => {
    mockParams = { mode: 'single', step: 'cleanup' };
    await render(
      <ServicesProvider overrides={{ setup: createFakeSetupStore(), session }}>
        <SetupScreen />
      </ServicesProvider>,
    );
    expect(await screen.findByText('Tidy transcripts after upload?')).toBeTruthy();
    expect(screen.getByText('Optional')).toBeTruthy();
    expect(screen.getByTestId(screenTestIds.setup)).toBeTruthy();
  });

  it('closing in first mode records where it stopped and marks the phone seen', async () => {
    const setup = createFakeSetupStore({ seen: false, steps: {} });
    await render(
      <ServicesProvider overrides={{ setup, session, adminSetup: createFakeAdminSetupApi() }}>
        <SetupScreen />
      </ServicesProvider>,
    );
    await await fireEvent.press(await screen.findByTestId('wizard-close'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(setup.get().stoppedAt).toBe('welcome');
    expect(setup.get().seen).toBe(true);
  });
});
