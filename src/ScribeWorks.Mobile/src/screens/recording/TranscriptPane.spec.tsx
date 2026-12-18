import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useAudioPlayer } from 'expo-audio';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import { createFakeUploadSettings } from '../../core/upload/fakeUpload';
import { createFakeAuthHeaderSource } from '../../auth/fakeAuthHeaderSource';
import {
  cleanupGolden,
  setupRecording as setup,
  setupWithSpeakers,
} from '../../test-support/recordingPage';
import type { IdentifyingLineProps } from './speakers/IdentifyingLine';
import type { NameSpeakerSheetProps } from './speakers/NameSpeakerSheet';
import type { NoSpeakersNoticeProps } from './speakers/NoSpeakersNotice';
import type { SpeakersTranscriptProps } from './speakers/SpeakersTranscript';

// The transcript: the segment list, phone speakers and the speakers transcript.
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../test-support/expoRouterStack').Stack,
}));
// What each part was last given, so a spec can call its callbacks. The real part still draws.
const mockProps: {
  transcript?: SpeakersTranscriptProps;
  line?: IdentifyingLineProps;
  sheet?: NameSpeakerSheetProps;
  notice?: NoSpeakersNoticeProps;
} = {};

jest.mock('./speakers/SpeakersTranscript', () => ({
  SpeakersTranscript: (props: SpeakersTranscriptProps) => {
    const { SpeakersTranscript: Actual } = jest.requireActual('./speakers/SpeakersTranscript');
    mockProps.transcript = props;
    return <Actual {...props} />;
  },
}));
jest.mock('./speakers/IdentifyingLine', () => ({
  IdentifyingLine: (props: IdentifyingLineProps) => {
    const { IdentifyingLine: Actual } = jest.requireActual('./speakers/IdentifyingLine');
    mockProps.line = props;
    return <Actual {...props} />;
  },
}));
jest.mock('./speakers/NameSpeakerSheet', () => ({
  NameSpeakerSheet: (props: NameSpeakerSheetProps) => {
    const { NameSpeakerSheet: Actual } = jest.requireActual('./speakers/NameSpeakerSheet');
    mockProps.sheet = props;
    return <Actual {...props} />;
  },
}));
jest.mock('./speakers/NoSpeakersNotice', () => ({
  NoSpeakersNotice: (props: NoSpeakersNoticeProps) => {
    const { NoSpeakersNotice: Actual } = jest.requireActual('./speakers/NoSpeakersNotice');
    mockProps.notice = props;
    return <Actual {...props} />;
  },
}));

describe('recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('recording: tap segment seeks', async () => {
    await setup();
    await fireEvent.press(screen.getByTestId('segment-1'));
    expect(jest.mocked(useAudioPlayer).mock.results[0]?.value.seekTo).toHaveBeenCalledWith(4);
  });

  it('TranscriptPane: each line has its transcript-line test id', async () => {
    await setup();
    expect(screen.getByTestId('transcript-line-0')).toBeOnTheScreen();
    expect(screen.getByTestId('transcript-line-1')).toBeOnTheScreen();
    expect(screen.getAllByTestId(/^transcript-line-/)).toHaveLength(
      screen.getAllByTestId(/^segment-/).length,
    );
  });

  it('TranscriptPane: long press opens line actions', async () => {
    await setup();
    await fireEvent(screen.getByTestId('segment-1'), 'longPress');
    expect(await screen.findByTestId('line-actions')).toBeOnTheScreen();
  });
});

describe('recording with phone speakers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const withPhoneSpeakers = async (repo: RecordingsRepo) => {
    await repo.update('rec-1', {
      speakers: {
        state: 'done',
        tries: 1,
        engine: null,
        expected: null,
        count: 2,
        names: {},
        where: 'phone',
      },
    });
    await repo.saveTurns('rec-1', [
      { startMs: 0, endMs: 4000, speaker: 1 },
      { startMs: 4000, endMs: 9000, speaker: 2 },
    ]);
  };

  const withFallback = (state: 'skipped' | 'failed') => async (repo: RecordingsRepo) => {
    await repo.update('rec-1', {
      speakers: {
        state,
        tries: 2,
        engine: null,
        expected: null,
        count: 0,
        names: {},
        where: 'server',
        reason: state === 'skipped' ? 'too_slow' : undefined,
      },
    });
  };

  it('phone speakers: each line shows once and tapping one seeks', async () => {
    await setup({}, createFakeUploadSettings(), withPhoneSpeakers);
    await screen.findByTestId('phone-speakers-panel');
    expect(screen.getAllByText('Hello there')).toHaveLength(1);
    expect(screen.getAllByText('Second line')).toHaveLength(1);
    await fireEvent.press(screen.getByTestId('speaker-line-1'));
    expect(jest.mocked(useAudioPlayer).mock.results[0]?.value.seekTo).toHaveBeenCalledWith(4);
  });

  it('P5: a fallback with Upload audio on shows the notice without the button', async () => {
    await setup({}, createFakeUploadSettings(), withFallback('skipped'));
    // The notice is the banner now; the audio is on its way, so it has no button.
    expect(await screen.findByTestId('notice-banner')).toHaveTextContent(
      /Speakers.*this phone is too slow/,
    );
    expect(screen.queryByText('Upload audio')).toBeNull();
  });

  it('P5: a failed row with Upload audio on shows the notice without the button', async () => {
    await setup({}, createFakeUploadSettings(), withFallback('failed'));
    expect(await screen.findByTestId('notice-banner')).toHaveTextContent(
      /Speakers.*this phone couldn't finish/,
    );
    expect(screen.queryByText('Upload audio')).toBeNull();
  });

  it('P5: with Upload audio off the button shows', async () => {
    const off = createFakeUploadSettings();
    await off.set({ uploadAudio: false });
    await setup({}, off, withFallback('skipped'));
    expect(await screen.findByTestId('notice-banner')).toHaveTextContent(
      /Speakers.*this phone is too slow/,
    );
    expect(screen.getByText('Upload audio')).toBeOnTheScreen();
  });

  it('signed out: Play plays the local file without calling authHeaders', async () => {
    const session = createFakeSessionStore();
    const authHeaders = createFakeAuthHeaderSource(session);
    const headersSpy = jest.spyOn(authHeaders, 'headers');
    await setup({}, createFakeUploadSettings(), undefined, authHeaders);
    const player = jest.mocked(useAudioPlayer).mock.results.at(-1)?.value;
    await fireEvent.press(screen.getByLabelText('Play'));
    expect(player.play).toHaveBeenCalled();
    expect(headersSpy).not.toHaveBeenCalled();
  });
});

describe('recording screen with speakers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockProps)) delete mockProps[key as keyof typeof mockProps];
  });

  it('Screen_WhenNoServerId_ShouldShowTheV1Screen', async () => {
    await setupWithSpeakers({ serverId: null });

    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
    expect(mockProps.transcript).toBeUndefined();
    expect(mockProps.line).toBeUndefined();
  });

  it('Screen_WhenStateIsNone_ShouldShowTheV1Screen', async () => {
    await setupWithSpeakers({ state: 'none' });

    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
    expect(mockProps.transcript).toBeUndefined();
  });

  it('Screen_WhenOffline_ShouldShowTheV1ScreenWithNoError', async () => {
    await setupWithSpeakers({ failGet: true });

    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
    expect(mockProps.transcript).toBeUndefined();
  });

  it('Screen_WhenSpeakersDone_ShouldMountSpeakersTranscriptWithViewAndPlayhead', async () => {
    await setupWithSpeakers();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());

    expect(screen.queryByText('Hello there')).toBeNull();
    expect(mockProps.transcript?.view.speakers.rows).toHaveLength(4);
    expect(mockProps.transcript?.playheadMs).toBe(0);
    expect(mockProps.transcript?.playingIndex).toBe(0);
  });

  it('Screen_WhenSpeakerStateIsUnknown_ShouldShowTheSpeakersItHasAndNoFindingLine', async () => {
    await setupWithSpeakers({ state: 'unknown' });
    await waitFor(() => expect(mockProps.transcript).toBeDefined());

    expect(mockProps.transcript?.view.speakers.rows).toHaveLength(4);
    expect(screen.queryByText('Hello there')).toBeNull();
    expect(screen.queryByTestId('status-line')).toBeNull();
    expect(screen.queryByText(/Finding speakers/)).toBeNull();
  });

  it('Screen_OnSeek_ShouldMoveThePlayer', async () => {
    await setupWithSpeakers();
    await waitFor(() => expect(mockProps.transcript).toBeDefined());

    await act(async () => mockProps.transcript?.onSeek(42_000));

    expect(jest.mocked(useAudioPlayer).mock.results[0]?.value.seekTo).toHaveBeenCalledWith(42);
  });

  it.each(['queued', 'running', 'failed'] as const)(
    'Screen_WhenQueuedRunningOrFailed_ShouldMountIdentifyingLineAboveTheV1List (%s)',
    async (state) => {
      await setupWithSpeakers({ state });

      // The identifying line is the status line while the server works and the banner when it failed.
      if (state === 'failed') {
        expect(await screen.findByTestId('notice-banner')).toHaveTextContent(
          /couldn't be identified/,
        );
      } else {
        expect(await screen.findByTestId('status-line')).toHaveTextContent(
          /Finding speakers.*on your server/,
        );
      }
      expect(await screen.findByText('Hello there')).toBeOnTheScreen();
      expect(mockProps.transcript).toBeUndefined();
    },
  );

  it('Screen_WithSpeakersAndCleanText_ShouldSwitchTheLineTextBetweenCleanAndRaw', async () => {
    await setupWithSpeakers({ cleanup: cleanupGolden('cleanup-ready') });

    expect(await screen.findByText('We deploy it with', { exact: false })).toBeOnTheScreen();
    expect(screen.queryByText('Line 1.')).toBeNull();
    expect(screen.getAllByTestId('speaker-name-speaker-2').length).toBeGreaterThan(0);

    await fireEvent.press(screen.getByText('Raw'));
    expect(await screen.findByText('Line 1.')).toBeOnTheScreen();
    expect(screen.queryByText('We deploy it with', { exact: false })).toBeNull();
    expect(screen.getAllByTestId('speaker-name-speaker-2').length).toBeGreaterThan(0);

    await fireEvent.press(screen.getByText('Clean'));
    expect(await screen.findByText('We deploy it with', { exact: false })).toBeOnTheScreen();
    expect(screen.getByText('Line 4.')).toBeOnTheScreen();
  });
});
