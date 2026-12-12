import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeAdminSetupApi } from '../../../core/admin/fakeAdminSetupApi';
import { createFakePermissions } from '../../../core/permissions/fakePermissions';
import { createFakeSessionStore } from '../../../core/session/fakeSessionStore';
import { createFakeSetupStore } from '../../../core/setup/fakeSetupStore';
import type { SetupState } from '../../../core/setup/types';
import { createFakeModelStore } from '../../../core/transcribe/fakeTranscribe';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { SetupSection } from './SetupSection';

const mockPush = jest.fn();
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, navigate: mockNavigate }),
}));

const session = (isAdmin: boolean) =>
  createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
    secret: 'swd_x',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Priya Shah',
      email: 'priya@example.com',
      photoUrl: null,
      state: 'approved',
      isAdmin,
    },
  });

// A phone that ran the wizard and finished only the core steps: four optional steps are left.
const coreOnly: Partial<SetupState> = {
  steps: { welcome: 'done', languages: 'done', permissions: 'done', upload: 'done', done: 'done' },
};

async function open(state: Partial<SetupState>, isAdmin = false) {
  const setup = createFakeSetupStore(state);
  await render(
    <ServicesProvider
      overrides={{
        setup,
        session: session(isAdmin),
        models: createFakeModelStore(),
        permissions: createFakePermissions(),
        adminSetup: createFakeAdminSetupApi(),
      }}
    >
      <SetupSection />
    </ServicesProvider>,
  );
  return setup;
}

describe('SetupSection', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockNavigate.mockClear();
  });

  it('RunSetupAgainOpensTheWizardInAgainMode', async () => {
    await open({});
    expect(screen.getByText('The 6 core steps, with your current choices')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /^Run setup again/ }));
    expect(mockPush).toHaveBeenCalledWith('/setup?mode=again');
  });

  it('RunSetupAgainSaysEightForAnAdminWithAdminSteps', async () => {
    await open({}, true);
    expect(
      await screen.findByText('The 8 core steps, with your current choices'),
    ).toBeOnTheScreen();
  });

  it('FinishSettingUpShowsOnlyWhenDismissedWithStepsLeft', async () => {
    await open({ ...coreOnly, cardDismissed: false });
    expect(screen.queryByText('Finish setting up')).toBeNull();
  });

  it('FinishSettingUpShowsHowManyAreLeftOnceDismissed', async () => {
    await open({ ...coreOnly, cardDismissed: true });
    expect(await screen.findByText('Finish setting up')).toBeOnTheScreen();
    expect(screen.getByText('4 left')).toBeOnTheScreen();
  });

  it('FinishSettingUpStaysOutWhenNothingIsLeft', async () => {
    await open({ cardDismissed: true });
    expect(screen.getByText('Run setup again')).toBeOnTheScreen();
    expect(screen.queryByText('Finish setting up')).toBeNull();
  });

  it('FinishSettingUpBringsTheCardBack', async () => {
    const setup = await open({ ...coreOnly, cardDismissed: true });
    await fireEvent.press(await screen.findByRole('button', { name: /^Finish setting up/ }));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/'));
    expect(setup.get().cardDismissed).toBe(false);
    expect(screen.queryByText('Finish setting up')).toBeNull();
  });
});
