import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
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
    // The transcript's times are m:ss since REC-transcript (D5), so 00:00:00 is the player's elapsed time only.
    expect(within(screen.getByTestId('recording-player')).getByText('00:00:00')).toBeOnTheScreen();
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

describe('RecordingPlayer', () => {
  it('RecordingPlayer: plays and pauses', async () => {
    await setup();
    const player = jest.mocked(useAudioPlayer)(null);
    await fireEvent.press(screen.getByLabelText('Play'));
    expect(player.play).toHaveBeenCalled();
  });

  it('RecordingPlayer: Pause pauses while playing', async () => {
    const status = jest.mocked(useAudioPlayerStatus);
    const idle = status.getMockImplementation()!;
    status.mockImplementation((...args) => ({ ...idle(...args), playing: true }));
    try {
      await setup();
      const player = jest.mocked(useAudioPlayer)(null);
      jest.mocked(player.play).mockClear();
      await fireEvent.press(screen.getByLabelText('Pause'));
      expect(player.pause).toHaveBeenCalled();
      expect(player.play).not.toHaveBeenCalled();
    } finally {
      status.mockImplementation(idle);
    }
  });

  it('RecordingPlayer: dragging the scrubber seeks', async () => {
    await setup();
    const player = jest.mocked(useAudioPlayer)(null);
    const scrubber = screen.getByTestId('recording-scrubber');
    await act(async () => scrubber.props.onLayout({ nativeEvent: { layout: { width: 200 } } }));
    const touch = {
      touchActive: true,
      startPageX: 50,
      startPageY: 0,
      currentPageX: 50,
      currentPageY: 0,
      previousPageX: 50,
      previousPageY: 0,
      startTimeStamp: 1,
      currentTimeStamp: 1,
      previousTimeStamp: 1,
    };
    const event = {
      nativeEvent: { locationX: 50 },
      touchHistory: {
        touchBank: [touch],
        numberActiveTouches: 1,
        indexOfSingleActiveTouch: 0,
        mostRecentTimeStamp: 1,
      },
    };
    await act(async () => {
      scrubber.props.onResponderGrant(event);
      scrubber.props.onResponderRelease(event);
    });
    expect(player.seekTo).toHaveBeenCalledWith(15);
  });

  it('RecordingPlayer: says the audio is on the server when there is none', async () => {
    await setup({ audioUri: null });
    expect(screen.getByText('Audio is on your server')).toBeOnTheScreen();
  });
});
