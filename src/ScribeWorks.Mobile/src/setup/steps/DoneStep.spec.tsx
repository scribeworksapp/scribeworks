import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { createFakeAdminSetupApi } from '../../core/admin/fakeAdminSetupApi';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { createFakeUploadSettings } from '../../core/upload/fakeUpload';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { DoneStep, doneTestIds } from './DoneStep';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

const session = (isAdmin: boolean) =>
  createFakeSessionStore({
    serverUrl: 'https://scribe.example',
    secret: 'swd_x',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Ada',
      email: 'ada@acme.example',
      photoUrl: null,
      state: 'approved',
      isAdmin,
    },
  });

async function show(overrides: Parameters<typeof ServicesProvider>[0]['overrides'] = {}) {
  const next = jest.fn();
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ session: session(false), ...overrides }}>
        <DoneStep
          mode="first"
          progress={{ index: 4, count: 5 }}
          next={next}
          skip={jest.fn()}
          close={jest.fn()}
        />
      </ServicesProvider>
    </ToastProvider>,
  );
  return next;
}

const text = (id: string) => screen.getByTestId(id);

describe('DoneStep', () => {
  beforeEach(() => mockPush.mockClear());

  it('TheDoneStepHasNoCross', async () => {
    await show();
    expect(screen.queryByTestId('wizard-close')).toBeNull();
  });

  it('DoneListsWhatWasSet', async () => {
    const models = createFakeModelStore();
    await models.setLanguages([
      { code: 'th', on: true },
      { code: 'de', on: false },
      { code: 'en', on: true },
    ]);
    const uploadSettings = createFakeUploadSettings();
    await uploadSettings.set({ keepAudioDays: 30 });
    await show({ models, uploadSettings });
    expect(screen.getByText("You're set up")).toBeOnTheScreen();
    expect(await screen.findByText('Allowed')).toBeOnTheScreen();
    expect(text(doneTestIds.languages)).toHaveTextContent(/Thai, English/);
    expect(text(doneTestIds.model)).toHaveTextContent(/Whisper small/);
    expect(text(doneTestIds.upload)).toHaveTextContent(/Audio uploaded on Wi-Fi/);
    expect(text(doneTestIds.upload)).toHaveTextContent(/Kept 30 days/);
    expect(screen.queryByTestId(doneTestIds.aiProvider)).toBeNull();
  });

  it('DoneSaysAnyLanguageWhenNoneIsOn', async () => {
    await show({ models: createFakeModelStore() });
    expect(text(doneTestIds.languages)).toHaveTextContent(/Any language/);
  });

  it('DoneShowsTheModelDownloadProgress', async () => {
    const models = createFakeModelStore();
    models.state = () => ({ status: 'downloading', progress: 0.42 });
    await show({ models });
    expect(within(text(doneTestIds.model)).getByText('Downloading 42%')).toBeOnTheScreen();
    expect(screen.getByTestId(doneTestIds.modelProgress)).toBeOnTheScreen();
  });

  it('AdminDoneAddsTheProviderAndWhoCanJoin', async () => {
    const adminSetup = createFakeAdminSetupApi({
      setup: {
        aiProvider: { show: false, reason: 'configured', providerName: 'OpenRouter' },
        whoCanJoin: { show: true, reason: null },
      },
    });
    await show({ session: session(true), adminSetup });
    expect(await screen.findByText('OpenRouter')).toBeOnTheScreen();
    expect(text(doneTestIds.aiProvider)).toHaveTextContent(/AI on your server/);
    expect(await screen.findByText('People you approve')).toBeOnTheScreen();
    expect(text(doneTestIds.whoCanJoin)).toHaveTextContent(/example.com/);
    expect(screen.getByText(/More for admins/)).toBeOnTheScreen();
  });

  it('AdminDoneSaysNotSetUpWhenThereIsNoProvider', async () => {
    await show({ session: session(true), adminSetup: createFakeAdminSetupApi() });
    expect(await screen.findByText('Not set up')).toBeOnTheScreen();
    expect(text(doneTestIds.aiProvider)).toHaveTextContent(/Set up on the web/);
  });

  it('AdminDoneLeavesOutALineThatFailsToLoad', async () => {
    const adminSetup = createFakeAdminSetupApi();
    adminSetup.failWith('setup', 'locked_by_environment');
    await show({ session: session(true), adminSetup });
    expect(await screen.findByText('People you approve')).toBeOnTheScreen();
    expect(screen.queryByTestId(doneTestIds.aiProvider)).toBeNull();
    await screen.unmount();
    const other = createFakeAdminSetupApi();
    other.failWith('signUp', 'locked_by_environment');
    await show({ session: session(true), adminSetup: other });
    expect(await screen.findByText('Not set up')).toBeOnTheScreen();
    expect(screen.queryByTestId(doneTestIds.whoCanJoin)).toBeNull();
  });

  it('RecordATestOpensTheRecorderInTestMode', async () => {
    await show();
    await fireEvent.press(screen.getByText('Record a test'));
    expect(mockPush).toHaveBeenCalledWith('/record?test=1');
  });

  it('LaterFinishesTheStep', async () => {
    const next = await show();
    await fireEvent.press(screen.getByText('Later'));
    expect(next).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });
});
