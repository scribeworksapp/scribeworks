import { screen } from '@testing-library/react-native';
import { setupRecording as setup } from '../../test-support/recordingPage';
import { remainingLabel, seekFraction, whenLabel } from './segmentLogic';

// The player and its helpers.
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../test-support/expoRouterStack').Stack,
}));

describe('recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("recording: audio gone says it's on the server", async () => {
    await setup({ audioUri: null });
    expect(screen.getByText('Audio is on your server')).toBeOnTheScreen();
    expect(screen.queryByTestId('recording-player')).toBeNull();
  });

  it('recording: shows elapsed and remaining time', async () => {
    await setup();
    expect(screen.getAllByText('00:00:00').length).toBeGreaterThan(1);
    expect(screen.getByText('-00:01:00')).toBeOnTheScreen();
  });
});

describe('player and date helpers', () => {
  it('maps a touch on the track to a fraction, clamped', () => {
    expect(seekFraction(50, 200)).toBe(0.25);
    expect(seekFraction(-5, 200)).toBe(0);
    expect(seekFraction(300, 200)).toBe(1);
    expect(seekFraction(10, 0)).toBe(0);
  });

  it('writes the time left', () => {
    expect(remainingLabel(711_000, 2_538_000)).toBe('-00:30:27');
  });

  it('says Today for today and the weekday otherwise', () => {
    const now = new Date(2026, 11, 5, 10, 48);
    expect(whenLabel('2026-12-05T10:02:00+07:00', now)).toBe('Today 10:02');
    expect(whenLabel('2026-12-01T12:44:00+07:00', now)).toBe('Tue 12:44');
  });
});
