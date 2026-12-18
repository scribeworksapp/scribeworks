import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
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
import type { SpeakersTranscriptProps } from './speakers/SpeakersTranscript';

// The notices: clean-up, processing, the Already added note, the summary failure and the speakers notices.
let mockParams: { notice?: string } = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1', ...mockParams }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../test-support/expoRouterStack').Stack,
}));
// The page asks for a toast through useToast; the specs only need to see what it was asked to say.
const mockToast = jest.fn();
jest.mock('../../theme/Toast', () => ({
  ...jest.requireActual('../../theme/Toast'),
  useToast: () => ({ show: mockToast }),
}));
// What each placeholder was last given, so a spec can call its callbacks.
const mockProps: {
  transcript?: SpeakersTranscriptProps;
  line?: IdentifyingLineProps;
  sheet?: NameSpeakerSheetProps;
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

describe('recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = {};
  });

  it('recording: Already added is a toast when the file was added before', async () => {
    mockParams = { notice: 'already-added' };
    await setup();
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        'Already added. This is the recording you added before.',
      ),
    );
    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it('recording: says nothing on a normal open', async () => {
    await setup();
    await screen.findByText('Hello there');
    expect(mockToast).not.toHaveBeenCalled();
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
    expect(await screen.findByText(/can't reach your server/i)).toBeOnTheScreen();
    expect(screen.getByTestId('summary-retry')).toBeOnTheScreen();
    getSummary.mockResolvedValue(summaryGolden('summary-card-ready'));
    await fireEvent.press(screen.getByText('Try again'));
    await waitFor(() => expect(screen.queryByText(/can't reach your server/i)).toBeNull());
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

describe('RecordingNotices', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = {};
  });

  it('RecordingNotices: tapping the status line opens the steps', async () => {
    await setup({}, undefined, async (repo) => {
      await repo.update('rec-1', { stage: 'transcribing', progress: 0.4 });
    });
    const line = await screen.findByTestId('status-line');
    // The test models are not on the phone, so the line says it waits for the speech model.
    expect(line.props.accessibilityLabel).toBe('Waiting for the speech model · downloading');
    expect(screen.queryByTestId('processing-steps')).toBeNull();
    await fireEvent.press(line);
    expect(await screen.findByTestId('processing-steps')).toBeOnTheScreen();
  });

  it('RecordingNotices: +N opens the rest in the sheet', async () => {
    const { repo } = await setupWithSpeakers({ state: 'needs_audio' });
    await screen.findByTestId('summary-retry');
    await act(async () => {
      await repo.update('rec-1', {
        stage: 'failed',
        error: { stage: 'upload', message: 'HTTP 500' },
      });
    });
    // The failed upload is the banner (failed notices come first); the summary failure and the speakers notice wait
    // behind +N.
    const banner = await screen.findByTestId('notice-banner');
    expect(within(banner).getByText('Upload failed')).toBeOnTheScreen();
    expect(within(banner).getByText(/HTTP 500/)).toBeOnTheScreen();
    await fireEvent.press(await screen.findByLabelText(/\d more$/));
    expect(await screen.findByTestId('notice-summary-failure')).toBeOnTheScreen();
    expect(screen.getByTestId('notice-no-speakers')).toBeOnTheScreen();
    expect(screen.getByTestId('notice-failed')).toBeOnTheScreen();
  });

  it('RecordingNotices: a banner action is busy until it returns', async () => {
    const { api } = await setupCleanup(cleanupGolden('cleanup-failed'));
    let finish: () => void = () => undefined;
    const started = jest.spyOn(api, 'startCleanup').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(cleanupGolden('cleanup-running'));
        }),
    );
    const retry = await screen.findByText('Retry');
    await fireEvent.press(retry);
    await fireEvent.press(retry);
    expect(started).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });

  it('RecordingNotices: two presses in one tick start the action once', async () => {
    const { api } = await setupCleanup(cleanupGolden('cleanup-failed'));
    const started = jest
      .spyOn(api, 'startCleanup')
      .mockImplementation(() => new Promise(() => undefined));
    const retry = await screen.findByText('Retry');
    await act(async () => {
      void fireEvent.press(retry);
      void fireEvent.press(retry);
    });
    expect(started).toHaveBeenCalledTimes(1);
  });

  it('RecordingNotices: plays the success haptic when the upload finishes straight from transcribed', async () => {
    const { repo } = await setup({}, undefined, async (r) => {
      await r.update('rec-1', { stage: 'transcribed', progress: 1 });
    });
    await screen.findByTestId('status-line');
    jest.mocked(Haptics.notificationAsync).mockClear();
    await act(async () => {
      await repo.update('rec-1', { stage: 'uploaded', serverId: 'srv-1' });
    });
    await waitFor(() => expect(Haptics.notificationAsync).toHaveBeenCalledWith('success'));
  });

  it('RecordingNotices: plays the success haptic when the transcript is ready', async () => {
    const { repo } = await setup({}, undefined, async (r) => {
      await r.update('rec-1', { stage: 'transcribing', progress: 0.9 });
    });
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    await act(async () => {
      await repo.update('rec-1', { stage: 'transcribed', progress: 1 });
    });
    await waitFor(() => expect(Haptics.notificationAsync).toHaveBeenCalledWith('success'));
  });
});

describe('recording screen with speakers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockProps)) delete mockProps[key as keyof typeof mockProps];
  });

  // The harness recording has no summary on the server, so its summary failure is the banner and the speakers notice
  // waits behind +1.
  const openRest = async () => fireEvent.press(await screen.findByLabelText('1 more'));

  it('Screen_WhenNeedsAudio_ShouldListNoSpeakersWithUploadAudio', async () => {
    await setupWithSpeakers({ state: 'needs_audio' });
    await openRest();
    expect(await screen.findByTestId('notice-no-speakers')).toHaveTextContent(
      /No speakers.*audio stayed on phone/,
    );
    expect(screen.getByText('Upload audio')).toBeOnTheScreen();
  });

  it('Screen_WhenNeedsAudioAndNoLocalAudio_ShouldSayThereIsNoneAndOfferNothing', async () => {
    await setupWithSpeakers({ state: 'needs_audio', audioUri: null });
    await openRest();
    expect(await screen.findByTestId('notice-no-speakers')).toHaveTextContent(
      /audio is no longer on this phone/,
    );
    expect(screen.queryByText('Upload audio')).toBeNull();
  });

  it('Screen_OnUploadAudio_ShouldMarkTheRowAndKick', async () => {
    const { repo, pipeline } = await setupWithSpeakers({ state: 'needs_audio' });
    await openRest();
    await fireEvent.press(await screen.findByText('Upload audio'));

    await waitFor(() => expect(pipeline.kicks).toBe(1));
    expect((await repo.get('rec-1'))?.uploadAudioOnce).toBe(true);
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
      /Audio upload failed/,
    );
    expect(screen.getByText('Try again')).toBeOnTheScreen();
  });

  it('Screen_WhenTheServerRefusesTheRead_ShouldSaySoInWords', async () => {
    await setupWithSpeakers({ getFailure: new ApiFailure('server', 500) });

    expect(await screen.findByTestId('speakers-failure')).toBeOnTheScreen();
    expect(screen.getByText(/couldn't be loaded from your server/)).toBeOnTheScreen();
  });

  it('Screen_WhenThePhoneIsNotApprovedYet_ShouldSaySpeakersWaitForApproval', async () => {
    await setupWithSpeakers({ getFailure: new ApiFailure('pending') });

    await openRest();
    expect(await screen.findByTestId('notice-speakers-failure')).toHaveTextContent(
      /admin to approve/,
    );
  });
});

describe('recording clean-up with a value this build does not know', () => {
  beforeEach(() => jest.clearAllMocks());

  it('a clean-up state it does not know shows the raw text, the server label and no mode menu', async () => {
    const view = { ...cleanupGolden('cleanup-ready'), state: 'unknown' as const };
    const { api } = await setupCleanup(view);
    expect(await screen.findByText('Hello there')).toBeOnTheScreen();
    expect(screen.getByText(view.pillLabel)).toBeOnTheScreen();
    expect(screen.queryByTestId('cleanup-switch')).toBeNull();
    expect(screen.queryByLabelText(/Clean-up mode/)).toBeNull();
    expect(api.startedCleanups).toEqual([]);
  });

  it('an unknown clean-up action has no button', async () => {
    const failed = cleanupGolden('cleanup-failed');
    await setupCleanup({
      ...failed,
      banner: { ...failed.banner!, action: { ...failed.banner!.action!, kind: 'unknown' } },
    });
    expect(await screen.findByText(new RegExp(failed.banner!.title))).toBeOnTheScreen();
    expect(screen.queryByText(failed.banner!.action!.label)).toBeNull();
  });

  it('an unknown clean-up banner shows its title and text and no button', async () => {
    const failed = cleanupGolden('cleanup-failed');
    await setupCleanup({ ...failed, banner: { ...failed.banner!, kind: 'unknown' } });
    // The summary failure is the banner here; the clean-up notice waits behind +N.
    await fireEvent.press(await screen.findByLabelText(/\d more$/));
    const notice = await screen.findByTestId('notice-cleanup-unknown');
    expect(within(notice).getByText(new RegExp(failed.banner!.title))).toBeOnTheScreen();
    expect(screen.queryByText(failed.banner!.action!.label)).toBeNull();
  });

  it('an open-in it does not know opens on the raw text', async () => {
    await setupCleanup({ ...cleanupGolden('cleanup-ready'), openIn: 'unknown' });
    expect(await screen.findByTestId('cleanup-switch')).toBeOnTheScreen();
    expect(screen.getByText('Hello there')).toBeOnTheScreen();
  });
});
