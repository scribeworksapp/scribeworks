import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeHapticsSettings } from '../../core/haptics/fakeHapticsSettings';
import { createFakeLockStartSetup } from '../../core/recorder/fakeLockStartSetup';
import { RecordingStartSection } from '../../screens/settings/sections/RecordingStartSection';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { QuickStartStep } from './QuickStartStep';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useRouter: () => ({ push: jest.fn() }),
  };
});

async function show(
  hapticsSettings = createFakeHapticsSettings(),
  next = jest.fn(),
  os: 'android' | 'ios' = 'android',
) {
  await render(
    <ToastProvider>
      <ServicesProvider
        overrides={{
          hapticsSettings,
          lockStart: createFakeLockStartSetup({ enabled: true, platform: os }),
        }}
      >
        <QuickStartStep mode="single" next={next} skip={jest.fn()} close={jest.fn()} />
      </ServicesProvider>
    </ToastProvider>,
  );
  return next;
}

describe('QuickStartStep', () => {
  it('QuickStartStepShowsTheRecordingStartSection', async () => {
    const next = await show();
    expect(await screen.findByText('Start from the lock screen')).toBeOnTheScreen();
    expect(screen.getByText('Haptics')).toBeOnTheScreen();
    expect(screen.getByText('Record without unlocking?')).toBeOnTheScreen();
    expect(screen.getByText('Optional')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Done'));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('QuickStartStepSaysTileOnAndroidAndActionButtonOnIphone', async () => {
    await show();
    expect(await screen.findByText(/Quick Settings tile/)).toBeOnTheScreen();
    await screen.unmount();
    await show(undefined, undefined, 'ios');
    expect(await screen.findByText(/Lock Screen control.*Action button/)).toBeOnTheScreen();
    expect(screen.queryByText(/Quick Settings tile/)).toBeNull();
  });

  it('QuickStartStepAndSettingsWriteTheSameHapticsSetting', async () => {
    const haptics = createFakeHapticsSettings(true);
    await show(haptics);
    await screen.findByText('Haptics');
    await fireEvent.press(screen.getByRole('switch', { name: 'Haptics' }));
    expect(await haptics.isEnabled()).toBe(false);
    await screen.unmount();
    await render(
      <ToastProvider>
        <ServicesProvider
          overrides={{ hapticsSettings: haptics, lockStart: createFakeLockStartSetup() }}
        >
          <RecordingStartSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    await screen.findByText('Haptics');
    expect(screen.getByRole('switch', { name: 'Haptics' })).not.toBeChecked();
  });
});
