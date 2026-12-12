import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';
import { createFakeLockedSync } from '../../../core/lockedSync/fakeLockedSync';
import { createFakeHapticsSettings } from '../../../core/haptics/fakeHapticsSettings';
import { createFakeLockStartSetup } from '../../../core/recorder/fakeLockStartSetup';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { ToastProvider } from '../../../theme';
import { RecordingStartSection } from './RecordingStartSection';

const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useRouter: () => ({ push: mockPush }),
  };
});

async function show(
  lockStart: ReturnType<typeof createFakeLockStartSetup>,
  hapticsSettings = createFakeHapticsSettings(),
  lockedSync = createFakeLockedSync(),
) {
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ lockStart, hapticsSettings, lockedSync }}>
        <RecordingStartSection />
      </ServicesProvider>
    </ToastProvider>,
  );
}

describe('RecordingSection', () => {
  beforeEach(() => mockPush.mockClear());

  it('RecordingSection_ShowsOffAndOpensSetup', async () => {
    await show(createFakeLockStartSetup({ enabled: false }));
    expect(await screen.findByText('Start from the lock screen')).toBeOnTheScreen();
    expect(screen.getByText('Off')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Start from the lock screen'));
    expect(mockPush).toHaveBeenCalledWith('/lock-screen-start');
  });

  it('RecordingSection_ShowsOn', async () => {
    const lockedSync = createFakeLockedSync();
    lockedSync.setCardAllowed(false);
    await show(
      createFakeLockStartSetup({ enabled: true }),
      createFakeHapticsSettings(),
      lockedSync,
    );
    expect(await screen.findByText('On')).toBeOnTheScreen();
  });

  it('RecordingSection_Unsupported_ShowsNeedsIos18', async () => {
    await show(createFakeLockStartSetup({ supported: false, platform: 'ios', tileAdded: null }));
    expect(await screen.findByText('Needs iOS 18')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Start from the lock screen'));
    expect(mockPush).not.toHaveBeenCalled();
  });
  it('RecordingSection: the haptics switch turns haptics off and on', async () => {
    const hapticsSettings = createFakeHapticsSettings(true);
    await show(createFakeLockStartSetup({ enabled: false }), hapticsSettings);
    expect(
      await screen.findByText('A light tap when you start, stop or pick something'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Haptics' })).toBeChecked();

    await fireEvent.press(screen.getByRole('switch', { name: 'Haptics' }));
    expect(await hapticsSettings.isEnabled()).toBe(false);
    expect(screen.getByRole('switch', { name: 'Haptics' })).not.toBeChecked();

    await fireEvent.press(screen.getByRole('switch', { name: 'Haptics' }));
    expect(await hapticsSettings.isEnabled()).toBe(true);
    expect(screen.getByRole('switch', { name: 'Haptics' })).toBeChecked();
  });
});

const platform = (os: 'android' | 'ios') =>
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

describe('LockedSyncSection', () => {
  const realOs = Platform.OS;
  afterEach(() => platform(realOs as 'android' | 'ios'));

  async function setupCard(os: 'android' | 'ios' = 'android') {
    platform(os);
    const lockedSync = createFakeLockedSync();
    return {
      lockedSync,
      render: async () => {
        await render(
          <ToastProvider>
            <ServicesProvider
              overrides={{
                lockedSync,
                lockStart: createFakeLockStartSetup({
                  supported: false,
                  platform: 'ios',
                  tileAdded: null,
                }),
              }}
            >
              <RecordingStartSection />
            </ServicesProvider>
          </ToastProvider>,
        );
        await screen.findByText('Start from the lock screen');
      },
    };
  }

  it('LockedSyncSection_CardRowOnShowsOn', async () => {
    const t = await setupCard();
    t.lockedSync.setCardAllowed(true);
    await t.render();
    expect(await screen.findByText('On')).toBeOnTheScreen();
    expect(screen.queryByText('Off')).toBeNull();
  });
  it('LockedSyncSection_CardRowOffOpensSettings', async () => {
    const t = await setupCard();
    t.lockedSync.setCardAllowed(false);
    await t.render();
    expect(await screen.findByText('Off')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Lock-screen card'));
    expect(t.lockedSync.calls).toContainEqual({ method: 'openCardSettings' });
  });
  it('LockedSyncSection_AndroidSaysNotifications', async () => {
    const t = await setupCard('android');
    await t.render();
    expect(await screen.findByText(/^Notifications are on/)).toBeOnTheScreen();
    expect(screen.queryByText(/Live Activities/)).toBeNull();
    expect(screen.queryByText(/needs iOS 26/)).toBeNull();
  });
  it('LockedSyncSection_IosSaysLiveActivities', async () => {
    const t = await setupCard('ios');
    t.lockedSync.setContinuedSupported(true);
    await t.render();
    expect(await screen.findByText(/^Live Activities are on/)).toBeOnTheScreen();
    expect(screen.queryByText(/needs iOS 26/)).toBeNull();
  });
  it('LockedSyncSection_CardRowRefreshesWhenAppBecomesActive', async () => {
    const t = await setupCard();
    t.lockedSync.setCardAllowed(false);
    let onChange: (state: string) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      onChange = listener as (state: string) => void;
      return { remove: () => undefined };
    });
    await t.render();
    expect(await screen.findByText('Off')).toBeOnTheScreen();
    t.lockedSync.setCardAllowed(true);
    await act(async () => onChange('active'));
    expect(await screen.findByText('On')).toBeOnTheScreen();
    await screen.unmount();
  });
  it('LockedSyncSection_CardRowNeutralBeforeFirstRead', async () => {
    const t = await setupCard();
    let settle: (allowed: boolean) => void = () => undefined;
    jest.spyOn(t.lockedSync, 'cardAllowed').mockReturnValue(new Promise((r) => (settle = r)));
    await t.render();
    expect(screen.queryByText('On')).toBeNull();
    expect(screen.queryByText('Off')).toBeNull();
    expect(screen.queryByText(/are (on|off)/)).toBeNull();
    await act(async () => settle(true));
    expect(await screen.findByText('On')).toBeOnTheScreen();
  });
});
