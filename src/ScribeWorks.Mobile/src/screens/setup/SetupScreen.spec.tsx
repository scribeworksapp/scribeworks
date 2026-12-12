import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BackHandler, Platform } from 'react-native';
import type { ApiFailure } from '../../core/upload/RecordingsApi';
import { createFakeAdminSetupApi } from '../../core/admin/fakeAdminSetupApi';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { cardItems } from '../../core/setup/cardItems';
import { createFakeSetupStore } from '../../core/setup/fakeSetupStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme/Toast';
import { screenTestIds } from '../screenTestIds';
import { SetupScreen } from './SetupScreen';

const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockParams: Record<string, string> = {};
let mockInFront = true;
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('react').useEffect(() => (mockInFront ? effect() : undefined), [effect]),
  useRouter: () => ({
    back: mockBack,
    canGoBack: () => true,
    replace: mockReplace,
    push: jest.fn(),
  }),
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

const adminSession = () =>
  createFakeSessionStore({ ...session.get()!, me: { ...session.get()!.me, isAdmin: true } });

beforeEach(() => {
  mockBack.mockClear();
  mockReplace.mockClear();
  mockParams = {};
  mockInFront = true;
});

describe('SetupScreen', () => {
  it.each([
    ['in front', true],
    ['behind the Record screen', false],
  ])('BackAsksFirstOnlyWhileTheWizardIsInFront: %s', async (_, inFront) => {
    mockInFront = inFront;
    const listen = jest.spyOn(BackHandler, 'addEventListener');
    await render(
      <ServicesProvider
        overrides={{
          setup: createFakeSetupStore({ seen: false, steps: {} }),
          session,
          adminSetup: createFakeAdminSetupApi(),
        }}
      >
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByText('Welcome, Priya')).toBeTruthy();
    expect(listen.mock.calls.length > 0).toBe(inFront);
    listen.mockRestore();
  });

  it('BackOnTheDoneStepFinishesWithoutAsking', async () => {
    const listen = jest.spyOn(BackHandler, 'addEventListener');
    const setup = createFakeSetupStore({ seen: false, steps: {} });
    await render(
      <ServicesProvider overrides={{ setup, session, adminSetup: createFakeAdminSetupApi() }}>
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    await fireEvent.press(await screen.findByText('Set up'));
    await fireEvent.press(await screen.findByText('Skip'));
    await fireEvent.press(await screen.findByText('Skip'));
    await fireEvent.press(await screen.findByText('Next'));
    await fireEvent.press(await screen.findByText('Next'));
    expect(await screen.findByText("You're set up")).toBeTruthy();
    const press = listen.mock.calls[listen.mock.calls.length - 1][1] as () => boolean;
    await act(async () => {
      press();
    });
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(setup.get().seen).toBe(true);
    expect(screen.queryByText('Stop setting up?')).toBeNull();
    listen.mockRestore();
  });

  it('SetupScreenWalksTheCoreSteps', async () => {
    const setup = createFakeSetupStore({ seen: false, steps: {} });
    await render(
      <ServicesProvider overrides={{ setup, session, adminSetup: createFakeAdminSetupApi() }}>
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByText('Welcome, Priya')).toBeTruthy();
    expect(screen.getByText('1 of 6')).toBeTruthy();

    await fireEvent.press(screen.getByText('Set up'));
    expect(await screen.findByText('Which languages do you speak in recordings?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Skip'));
    expect(await screen.findByText('Which speech model should this phone use?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Skip'));
    expect(await screen.findByText('Let ScribeWorks record and finish the work')).toBeTruthy();
    await fireEvent.press(screen.getByText('Next'));
    expect(await screen.findByText('What leaves this phone')).toBeTruthy();
    await fireEvent.press(screen.getByText('Next'));
    expect(await screen.findByText("You're set up")).toBeTruthy();
    expect(screen.getByText('6 of 6')).toBeTruthy();
    await fireEvent.press(screen.getByText('Later'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(setup.get().steps).toMatchObject({
      welcome: 'done',
      languages: 'skipped',
      'speech-model': 'skipped',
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
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByText('1 of 8')).toBeTruthy();
  });

  it('shows one step with no progress in single mode', async () => {
    mockParams = { mode: 'single', step: 'cleanup' };
    await render(
      <ServicesProvider overrides={{ setup: createFakeSetupStore(), session }}>
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByText('Tidy transcripts after upload?')).toBeTruthy();
    expect(screen.getByText('Optional')).toBeTruthy();
    expect(screen.getByTestId(screenTestIds.setup)).toBeTruthy();
  });

  describe.each(['ios', 'android'] as const)('single-step setup on %s', (os) => {
    it.each(['languages', 'speech-model', 'permissions'])(
      'shows only the platform-appropriate close controls for %s',
      async (step) => {
        const platform = jest.replaceProperty(Platform, 'OS', os);
        mockParams = { mode: 'single', step };
        try {
          await render(
            <ServicesProvider overrides={{ setup: createFakeSetupStore(), session }}>
              <SetupScreen />
            </ServicesProvider>,
          );
          expect(await screen.findByText('Optional')).toBeOnTheScreen();
          const bodyClose = screen.queryByRole('button', { name: 'Close setup' });
          if (os === 'ios') {
            expect(bodyClose).toBeNull();
          } else {
            await fireEvent.press(screen.getByRole('button', { name: 'Close setup' }));
            expect(mockBack).toHaveBeenCalledTimes(1);
          }
        } finally {
          platform.restore();
        }
      },
    );
  });

  it('ClosingMidwayAsksThenStopsAtThatStep', async () => {
    const setup = createFakeSetupStore({ seen: true, steps: {} });
    await render(
      <ServicesProvider overrides={{ setup, session, adminSetup: createFakeAdminSetupApi() }}>
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    await fireEvent.press(await screen.findByText('Set up'));
    await screen.findByText('Which languages do you speak in recordings?');
    await fireEvent.press(screen.getByTestId('wizard-close'));

    // Asks first: nothing has moved, and the store already knows the step on screen.
    expect(await screen.findByText('Stop setting up?')).toBeTruthy();
    expect(setup.get().stoppedAt).toBe('languages');
    await fireEvent.press(screen.getByText('Keep going'));
    expect(setup.get().stoppedAt).toBe('languages');
    expect(screen.getByText('2 of 6')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('wizard-close'));
    await fireEvent.press(await screen.findByText('Stop for now'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(setup.get().stoppedAt).toBe('languages');
    expect(setup.get().steps.welcome).toBe('done');
  });

  it('AdminWithNoProviderGetsEightSteps', async () => {
    await render(
      <ServicesProvider
        overrides={{
          setup: createFakeSetupStore({ seen: false, steps: {} }),
          session: adminSession(),
          adminSetup: createFakeAdminSetupApi(),
        }}
      >
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByText('1 of 8')).toBeTruthy();
  });

  it('AdminSetupFailingGivesTheSixCoreSteps', async () => {
    const adminSetup = createFakeAdminSetupApi();
    adminSetup.failWith('setup', { status: 500 } as ApiFailure);
    await render(
      <ServicesProvider
        overrides={{
          setup: createFakeSetupStore({ seen: false, steps: {} }),
          session: adminSession(),
          adminSetup,
        }}
      >
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByText('1 of 6')).toBeTruthy();
  });

  it('SavingTheAiProviderKeepsTheWhoCanJoinStep', async () => {
    const adminSetup = createFakeAdminSetupApi();
    await render(
      <ServicesProvider
        overrides={{
          setup: createFakeSetupStore({ seen: false, steps: {} }),
          session: adminSession(),
          adminSetup,
        }}
      >
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    await screen.findByText('1 of 8');
    // The provider is saved while the run is on its first step: the server no longer offers the AI step.
    adminSetup.view = {
      aiProvider: { show: false, reason: 'configured', providerName: 'OpenRouter' },
      whoCanJoin: { show: true, reason: null },
    };
    await fireEvent.press(screen.getByText('Set up'));
    for (const n of [2, 3, 4, 5]) {
      await screen.findByText(`${n} of 8`);
      await fireEvent.press(screen.getByTestId('wizard-primary'));
    }
    expect(await screen.findByText('6 of 8')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('wizard-primary'));
    expect(await screen.findByText('7 of 8')).toBeTruthy();
  });

  it('RunSetupAgainShowsCurrentValuesAndClosesWithoutAsking', async () => {
    mockParams = { mode: 'again' };
    const setup = createFakeSetupStore();
    const before = setup.get();
    await render(
      <ServicesProvider overrides={{ setup, session, adminSetup: createFakeAdminSetupApi() }}>
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByText('1 of 6')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('wizard-close'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(screen.queryByText('Stop setting up?')).toBeNull();
    expect(setup.get()).toBe(before);
  });

  it('SingleStepReturnsWhereItCameFrom', async () => {
    mockParams = { mode: 'single', step: 'cleanup' };
    const setup = createFakeSetupStore({ steps: {} });
    await render(
      <ServicesProvider overrides={{ setup, session }}>
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    await screen.findByText('Tidy transcripts after upload?');
    await fireEvent.press(screen.getByTestId('wizard-primary'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(setup.get().steps.cleanup).toBeDefined();
  });

  const facts = {
    isAdmin: false,
    platform: 'android' as const,
    modelReady: true,
    modelFailed: false,
    modelMissing: false,
    micAllowed: true,
    languageSet: true,
    adminSteps: null,
  };
  const renderWizard = (setup: ReturnType<typeof createFakeSetupStore>) =>
    render(
      <ServicesProvider overrides={{ setup, session, adminSetup: createFakeAdminSetupApi() }}>
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );

  it('NotNowGoesToRecordingsWithoutAsking', async () => {
    const setup = createFakeSetupStore({ seen: false, steps: {} });
    await renderWizard(setup);
    await fireEvent.press(await screen.findByText('Not now'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(screen.queryByText('Stop setting up?')).toBeNull();
    expect(setup.get().stoppedAt).toBe('welcome');
    expect(setup.get().seen).toBe(true);
    expect(cardItems(setup.get(), facts).map((i) => i.step)).toEqual(
      expect.arrayContaining(['languages', 'speech-model', 'permissions', 'upload']),
    );
  });

  it('NotNowInAgainModeRecordsNothing', async () => {
    mockParams = { mode: 'again' };
    const setup = createFakeSetupStore();
    const before = setup.get();
    await renderWizard(setup);
    await fireEvent.press(await screen.findByText('Not now'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(screen.queryByText('Stop setting up?')).toBeNull();
    expect(setup.get()).toBe(before);
  });

  it('AKilledWizardLeavesTheUnreachedStepsOnTheCard', async () => {
    const setup = createFakeSetupStore({ seen: true, steps: {} });
    const view = await renderWizard(setup);
    await fireEvent.press(await screen.findByText('Set up'));
    await screen.findByText('Which languages do you speak in recordings?');
    await fireEvent.press(screen.getByText('Skip'));
    await screen.findByText('Which speech model should this phone use?');
    await fireEvent.press(screen.getByText('Skip'));
    await screen.findByText('Let ScribeWorks record and finish the work');
    await view.unmount();
    expect(setup.get().stoppedAt).toBe('permissions');
    const items = cardItems(setup.get(), { ...facts, micAllowed: false }).map((i) => i.step);
    expect(items).toEqual(
      expect.arrayContaining(['languages', 'speech-model', 'permissions', 'upload']),
    );
  });

  it('AFinishedWizardLeavesNoCoreStepOnTheCard', async () => {
    const setup = createFakeSetupStore({ seen: false, steps: {} });
    await renderWizard(setup);
    await fireEvent.press(await screen.findByText('Set up'));
    await screen.findByText('Which languages do you speak in recordings?');
    await fireEvent.press(screen.getByText('Next'));
    await screen.findByText('Which speech model should this phone use?');
    await fireEvent.press(screen.getByText('Next'));
    await screen.findByText('Let ScribeWorks record and finish the work');
    await fireEvent.press(screen.getByText('Next'));
    await screen.findByText('What leaves this phone');
    await fireEvent.press(screen.getByText('Next'));
    await fireEvent.press(await screen.findByText('Later'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const steps = cardItems(setup.get(), facts).map((i) => i.step);
    expect(setup.get().stoppedAt).toBe('done');
    for (const core of ['languages', 'speech-model', 'permissions', 'upload'])
      expect(steps).not.toContain(core);
  });

  it('AgainModeDoesNotChangeWhereItStopped', async () => {
    mockParams = { mode: 'again' };
    const setup = createFakeSetupStore({ stoppedAt: 'upload' });
    await renderWizard(setup);
    await screen.findByText('1 of 6');
    await fireEvent.press(screen.getByTestId('wizard-primary'));
    await screen.findByText('2 of 6');
    expect(setup.get().stoppedAt).toBe('upload');
  });

  it('DownloadNowOffThenNextLeavesTheDownloadItemOnTheCard', async () => {
    const models = {
      ...createFakeModelStore(),
      state: () => ({ status: 'missing' as const, progress: 0 }),
    };
    const setup = createFakeSetupStore({ seen: false, steps: {} });
    await render(
      <ServicesProvider
        overrides={{ setup, session, models, adminSetup: createFakeAdminSetupApi() }}
      >
        <ToastProvider>
          <SetupScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    await fireEvent.press(await screen.findByText('Set up'));
    await screen.findByText('Which languages do you speak in recordings?');
    await fireEvent.press(screen.getByText('Next'));
    await screen.findByText('Which speech model should this phone use?');
    await fireEvent.press(screen.getByRole('switch', { name: 'Download now' }));
    await fireEvent.press(screen.getByText('Next'));
    await screen.findByText('Let ScribeWorks record and finish the work');
    await fireEvent.press(screen.getByText('Next'));
    await screen.findByText('What leaves this phone');
    await fireEvent.press(screen.getByText('Next'));
    await fireEvent.press(await screen.findByText('Later'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(setup.get().steps['speech-model']).toBe('done');
    const items = cardItems(setup.get(), {
      ...facts,
      modelReady: false,
      modelMissing: true,
    }).map((i) => i.step);
    expect(items[0]).toBe('model-retry');
  });

  it('TheSpeechModelStepSitsRightAfterLanguages', async () => {
    const setup = createFakeSetupStore({ seen: true, steps: {} });
    await renderWizard(setup);
    await fireEvent.press(await screen.findByText('Set up'));
    expect(await screen.findByText('2 of 6')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('wizard-primary'));
    expect(await screen.findByText('3 of 6')).toBeTruthy();
    expect(screen.getByTestId('step-speech-model')).toBeTruthy();
    // The store records the step on screen, so a stop here lists it on the card after Languages.
    expect(setup.get().stoppedAt).toBe('speech-model');
    expect(setup.get().steps.languages).toBe('done');
  });
});
