import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeHapticsSettings } from '../../core/haptics/fakeHapticsSettings';
import { createFakeLockStartSetup } from '../../core/recorder/fakeLockStartSetup';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { RecordingSection } from './RecordingSection';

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
) {
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ lockStart, hapticsSettings }}>
        <RecordingSection />
      </ServicesProvider>
    </ToastProvider>,
  );
}

describe('RecordingSection', () => {
  beforeEach(() => mockPush.mockClear());

  it('RecordingSection_ShowsOffAndOpensSetup', async () => {
    await show(createFakeLockStartSetup({ enabled: false }));
    expect(await screen.findByText('RECORDING')).toBeOnTheScreen();
    expect(screen.getByText('Off')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Start from the lock screen'));
    expect(mockPush).toHaveBeenCalledWith('/lock-screen-start');
  });

  it('RecordingSection_ShowsOn', async () => {
    await show(createFakeLockStartSetup({ enabled: true }));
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
