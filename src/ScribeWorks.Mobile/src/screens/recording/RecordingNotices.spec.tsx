import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeLiveConnection } from '@scribeworks/core/testing';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import type { ModelStore } from '../../core/transcribe/ModelStore';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme/Toast';
import {
  cleanupGolden,
  recordingBase as base,
  setupCleanup,
  setupRecording as setup,
  setupSummary,
  setupWithSpeakers,
  summaryGolden,
} from '../../test-support/recordingPage';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { RecordingScreen } from './RecordingScreen';
import type { IdentifyingLineProps } from './speakers/IdentifyingLine';
import type { NameSpeakerSheetProps } from './speakers/NameSpeakerSheet';
import type { NoSpeakersNoticeProps } from './speakers/NoSpeakersNotice';
import type { SpeakersTranscriptProps } from './speakers/SpeakersTranscript';

// The notices: clean-up, processing, the Already added note, the summary failure and the speakers notices.
let mockParams: { notice?: string } = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1', ...mockParams }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../test-support/expoRouterStack').Stack,
}));
// What each placeholder was last given, so a spec can call its callbacks.
const mockProps: {
  transcript?: SpeakersTranscriptProps;
  line?: IdentifyingLineProps;
  sheet?: NameSpeakerSheetProps;
  notice?: NoSpeakersNoticeProps;
} = {};

jest.mock('./speakers/SpeakersTranscript', () => ({
  SpeakersTranscript: (props: SpeakersTranscriptProps) => {
    mockProps.transcript = props;
    return null;
  },
}));
jest.mock('./speakers/IdentifyingLine', () => ({
  IdentifyingLine: (props: IdentifyingLineProps) => {
    mockProps.line = props;
    return null;
  },
}));
jest.mock('./speakers/NameSpeakerSheet', () => ({
  NameSpeakerSheet: (props: NameSpeakerSheetProps) => {
    mockProps.sheet = props;
    return null;
  },
}));
jest.mock('./speakers/NoSpeakersNotice', () => ({
  NoSpeakersNotice: (props: NoSpeakersNoticeProps) => {
    mockProps.notice = props;
    return null;
  },
}));

describe('recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = {};
  });

  it('recording: shows the Already added note when the file was added before', async () => {
    mockParams = { notice: 'already-added' };
    await setup();
    expect(
      await screen.findByText('Already added. This is the recording you added before.'),
    ).toBeOnTheScreen();
  });

  it('recording: shows no note on a normal open', async () => {
    await setup();
    await screen.findByText('Hello there');
    expect(screen.queryByTestId('already-added-note')).not.toBeOnTheScreen();
  });

  it('recording: retry failed upload requeues', async () => {
    const { repo, pipeline } = await setup();
    await repo.update('rec-1', {
      stage: 'failed',
      error: { stage: 'upload', message: 'HTTP 500' },
    });
    await fireEvent.press(await screen.findByText('Retry'));
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    const row = await repo.get('rec-1');
    expect(row?.stage).toBe('transcribed');
    expect(row?.error).toBeUndefined();
  });

  it('recording: a recording waiting for the model says so', async () => {
    const repo: RecordingsRepo = createFakeRecordingsRepo();
    await repo.add({ ...base });
    await repo.update('rec-1', { stage: 'transcribing', progress: 0 });
    const models: ModelStore = {
      ...createFakeModelStore(),
      state: () => ({ status: 'missing', progress: 0 }),
    };
    await render(
      <ToastProvider>
        <ServicesProvider
          overrides={withSessionAuth(createFakeSessionStore(), {
            repo,
            pipeline: createFakePipeline(),
            models,
          })}
        >
          <RecordingScreen />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(await screen.findByText('Waiting for model')).toBeOnTheScreen();
    expect(screen.queryByText(/Transcribing/)).toBeNull();
  });

  it('recording: failed summary keeps the failed state', async () => {
    const card = summaryGolden('summary-card-failed');
    await setupSummary(card);
    await fireEvent.press(await screen.findByText('Summary'));
    expect(await screen.findByText(card.stateLabel)).toBeOnTheScreen();
    expect(screen.queryByTestId('summary-progress')).toBeNull();
  });

  it('recording: offline shows the transcript and a retry line', async () => {
    const { getSummary } = await setupSummary(new ApiFailure('offline'));
    expect(await screen.findByText('Opening line')).toBeOnTheScreen();
    expect(await screen.findByText(/Can't reach your server/)).toBeOnTheScreen();
    getSummary.mockResolvedValue(summaryGolden('summary-card-ready'));
    await fireEvent.press(screen.getByText('Try again'));
    await waitFor(() => expect(screen.queryByText(/Can't reach your server/)).toBeNull());
    expect(await screen.findByText('Meeting · detected')).toBeOnTheScreen();
  });
});

describe('recording clean-up', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the switch once the server has clean text', async () => {
    await setupCleanup(cleanupGolden('cleanup-ready'));
    expect(
      await screen.findByText('We deploy it with kubectl on the Halyard cluster.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('cleanup-switch')).toBeOnTheScreen();
    expect(screen.getByText('Cleaned · Light')).toBeOnTheScreen();
    expect(screen.queryByText('Hello there')).toBeNull();

    await fireEvent.press(screen.getByText('Raw'));
    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Clean'));
    expect(await screen.findByText(/We deploy it with/)).toBeOnTheScreen();
  });

  it('opens in raw when openIn is raw', async () => {
    await setupCleanup({ ...cleanupGolden('cleanup-ready'), openIn: 'raw' });
    expect(await screen.findByTestId('cleanup-switch')).toBeOnTheScreen();
    expect(screen.getByText('Hello there')).toBeOnTheScreen();
    expect(screen.queryByText(/We deploy it with/)).toBeNull();
  });

  it('shows raw with no switch before upload', async () => {
    const { api } = await setupCleanup(cleanupGolden('cleanup-ready'), { uploaded: false });
    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
    expect(screen.queryByTestId('cleanup-switch')).toBeNull();
    expect(screen.queryByTestId('cleanup-status')).toBeNull();
    expect(api.startedCleanups).toEqual([]);
  });

  it('a failed clean-up fetch keeps the raw text', async () => {
    await setupCleanup(new ApiFailure('server', 500));
    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
    expect(screen.queryByTestId('cleanup-switch')).toBeNull();
    expect(screen.queryByTestId('cleanup-error')).toBeNull();
  });

  it('while cleaning shows raw with the progress', async () => {
    await setupCleanup(cleanupGolden('cleanup-running'));
    expect(await screen.findByText('Cleaning up 40%')).toBeOnTheScreen();
    expect(screen.getByText('Hello there')).toBeOnTheScreen();
    expect(screen.queryByTestId('cleanup-switch')).toBeNull();
  });

  it('Retry on a failed clean-up posts with no body', async () => {
    const { api } = await setupCleanup(cleanupGolden('cleanup-failed'));
    await fireEvent.press(await screen.findByText('Retry'));
    await waitFor(() => expect(api.startedCleanups).toEqual([{ serverId: 'srv-1', request: {} }]));
  });

  it('reads again when the server says the recording changed', async () => {
    const live = createFakeLiveConnection();
    const { api } = await setupCleanup(cleanupGolden('cleanup-running'), { live });
    await screen.findByText('Cleaning up 40%');
    api.cleanups.set('srv-1', cleanupGolden('cleanup-ready'));
    await act(async () => live.deliver({ type: 'recordingChanged', recordingId: 'srv-1' }));
    expect(await screen.findByText('Cleaned · Light')).toBeOnTheScreen();
  });
});

describe('recording screen with speakers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockProps)) delete mockProps[key as keyof typeof mockProps];
  });

  it('Screen_WhenNeedsAudio_ShouldMountTheNoticeWithHasLocalAudio', async () => {
    await setupWithSpeakers({ state: 'needs_audio' });
    await waitFor(() => expect(mockProps.notice).toBeDefined());

    expect(mockProps.notice).toMatchObject({ hasLocalAudio: true, uploading: false });
    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
  });

  it('Screen_WhenNeedsAudioAndNoLocalAudio_ShouldSayThereIsNone', async () => {
    await setupWithSpeakers({ state: 'needs_audio', audioUri: null });
    await waitFor(() => expect(mockProps.notice).toBeDefined());

    expect(mockProps.notice?.hasLocalAudio).toBe(false);
  });

  it('Screen_OnUploadOnce_ShouldMarkTheRowKickAndShowUploadingUntilSent', async () => {
    const { repo, pipeline } = await setupWithSpeakers({ state: 'needs_audio' });
    await waitFor(() => expect(mockProps.notice).toBeDefined());

    await act(async () => mockProps.notice?.onUploadOnce());

    await waitFor(() => expect(mockProps.notice?.uploading).toBe(true));
    expect((await repo.get('rec-1'))?.uploadAudioOnce).toBe(true);
    expect(pipeline.kicks).toBe(1);

    await act(async () => {
      await repo.update('rec-1', { audioUploaded: true, uploadAudioOnce: false });
    });
    await waitFor(() => expect(mockProps.notice?.uploading).toBe(false));
  });

  it('Screen_WhenTheUploadFailed_ShouldSayThatInWordsAndOfferTheUploadAgain', async () => {
    const { repo } = await setupWithSpeakers({ state: 'needs_audio' });
    await act(async () => {
      await repo.update('rec-1', {
        uploadAudioOnce: true,
        error: { stage: 'upload', message: 'Request failed: client' },
      });
    });

    expect(await screen.findByTestId('audio-upload-failed')).toHaveTextContent(
      /The audio didn't upload\./,
    );
    await waitFor(() => expect(mockProps.notice?.uploading).toBe(false));
  });

  it('Screen_WhenTheServerRefusesTheRead_ShouldSaySoInWords', async () => {
    await setupWithSpeakers({ getFailure: new ApiFailure('server', 500) });

    expect(await screen.findByTestId('speakers-failure')).toHaveTextContent(
      "Speakers couldn't be loaded from your server.",
    );
  });

  it('Screen_WhenThePhoneIsNotApprovedYet_ShouldSaySpeakersWaitForApproval', async () => {
    await setupWithSpeakers({ getFailure: new ApiFailure('pending') });

    expect(await screen.findByTestId('speakers-failure')).toHaveTextContent(/admin approves/);
  });
});
