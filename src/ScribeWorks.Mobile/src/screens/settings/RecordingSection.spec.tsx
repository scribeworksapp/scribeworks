import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeLockStartSetup } from '../../core/recorder/fakeLockStartSetup';
import { ServicesProvider } from '../../services/ServicesProvider';
import { RecordingSection } from './RecordingSection';

const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useRouter: () => ({ push: mockPush }),
  };
});

async function show(lockStart: ReturnType<typeof createFakeLockStartSetup>) {
  await render(
    <ServicesProvider overrides={{ lockStart }}>
      <RecordingSection />
    </ServicesProvider>,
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
});
