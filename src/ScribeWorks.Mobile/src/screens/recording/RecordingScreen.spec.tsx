import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Share } from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { NewRecording, RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { ModelStore } from '../../core/transcribe/ModelStore';
import { createMemoryWindowStore } from '../../core/speakers/memoryWindowStore';
import { createFakeSpeakersApi } from '../../core/speakers/fakeSpeakersApi';
import { createFakeWebhooksApi } from '../../core/webhooks/fakeWebhooksApi';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { RecordingScreen } from './RecordingScreen';
import type { RecordingDetailsSheetProps } from './RecordingDetailsSheet';
import { remainingLabel, seekFraction, whenLabel } from './segmentLogic';
import { createFakeLiveConnection } from '@scribeworks/core/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CleanupView } from '../../core/cleanup/types';
import { ApiFailure } from '../../core/upload/RecordingsApi';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../../core/upload/fakeUpload';
import type { AuthHeaderSource } from '../../auth/AuthHeaderSource';
import { createFakeAuthHeaderSource } from '../../auth/fakeAuthHeaderSource';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { signedInTestStore } from '../../testing/signedInTestSession';
import { withSessionAuth } from '../../testing/withSessionAuth';

const mockBack = jest.fn();
let mockParams: { notice?: string } = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ id: 'rec-1', ...mockParams }),
  useIsFocused: () => true,
}));

let mockDetailsProps: RecordingDetailsSheetProps | null = null;
jest.mock('./RecordingDetailsSheet', () => ({
  RecordingDetailsSheet: (props: RecordingDetailsSheetProps) => {
    mockDetailsProps = props;
    const { Pressable: Press, View: Box } = jest.requireActual('react-native');
    return (
      <Box testID="recording-details">
        <Press accessibilityLabel="Close details" onPress={props.onClose} />
      </Box>
    );
  },
}));

// A fixed clock, so the labels can't race midnight.
const fixedNow = new Date(2026, 11, 5, 12, 0);

const base: NewRecording = {
  sourceKind: 'plaud',
  sourceName: 'Recorder',
  externalId: 'x',
  title: 'Recorder · 5 Dec 07:15',
  recordedAt: '2026-12-05T07:15:00+07:00',
  durationMs: 60_000,
  audioUri: 'file:///a.m4a',
  mimeType: 'audio/mp4',
};

async function setup(
  over: Partial<NewRecording> = {},
  uploadSettings = createFakeUploadSettings(),
  prepare?: (repo: RecordingsRepo) => Promise<void>,
  authHeaders?: AuthHeaderSource,
) {
  const repo: RecordingsRepo = createFakeRecordingsRepo();
  const webhooks = createFakeWebhooksApi();
  const pipeline = createFakePipeline();
  const speakerWindows = createMemoryWindowStore();
  await speakerWindows.append('rec-1', {
    index: 0,
    startMs: 0,
    endMs: 1000,
    turns: [],
    speakers: [],
  });
  await repo.add({ ...base, ...over });
  await repo.appendSegments('rec-1', [
    { startMs: 0, endMs: 4000, text: 'Hello there' },
    { startMs: 4000, endMs: 9000, text: 'Second line' },
  ]);
  await prepare?.(repo);
  const session = createFakeSessionStore();
  const services = {
    ...withSessionAuth(session, {
      repo,
      pipeline,
      webhooks,
      uploadSettings,
      speakers: createFakeSpeakersApi(),
      speakerWindows,
    }),
    ...(authHeaders ? { authHeaders } : {}),
  };
  await render(
    <ServicesProvider overrides={services}>
      <RecordingScreen now={() => fixedNow} />
    </ServicesProvider>,
  );
  await screen.findByText('Hello there');
  return { repo, pipeline, webhooks, speakerWindows };
}

// iOS runs a row's action once the sheet's Modal has finished closing (its onDismiss, which Jest's Modal never calls).
// Jest draws no Modal once it is closed, so take onDismiss while the sheet is open.
async function openMenu(item: string) {
  await fireEvent.press(screen.getByLabelText('More'));
  const row = await screen.findByText(item);
  const onDismiss = screen.container.queryAll((i) => i.type === 'Modal')[0]?.props.onDismiss;
  await fireEvent.press(row);
  await act(async () => onDismiss?.());
}

describe('recording', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDetailsProps = null;
    mockParams = {};
  });

  it('recording: shows the Already added note when the file was added before', async () => {
    mockParams = { notice: 'already-added' };
    await setup();
    expect(
      await screen.findByText('Already added. This is the recording you added before.'),
    ).toBeOnTheScreen();
  });

  it('RecordingScreen_LockScreenRecording_ShowsTagInDetails', async () => {
    await setup({ startedFrom: 'lockScreen' });
    expect(screen.getByText('Lock screen')).toBeOnTheScreen();
  });

  it('RecordingScreen_AppRecording_ShowsNoTag', async () => {
    await setup();
    expect(screen.queryByText('Lock screen')).toBeNull();
  });

  it('recording: shows no note on a normal open', async () => {
    await setup();
    await screen.findByText('Hello there');
    expect(screen.queryByTestId('already-added-note')).not.toBeOnTheScreen();
  });

  it('recording: tap segment seeks', async () => {
    await setup();
    await fireEvent.press(screen.getByTestId('segment-1'));
    expect(jest.mocked(useAudioPlayer).mock.results[0]?.value.seekTo).toHaveBeenCalledWith(4);
  });

  it('recording: rename updates title', async () => {
    const { repo } = await setup();
    await openMenu('Rename');
    await fireEvent.changeText(await screen.findByTestId('rename-input'), '  Standup  ');
    await screen.findByDisplayValue('  Standup  ');
    await fireEvent.press(screen.getByText('Save'));
    expect(await screen.findByText('Standup')).toBeOnTheScreen();
    expect((await repo.get('rec-1'))?.title).toBe('Standup');
  });

  it('recording: share sends transcript text', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await setup();
    await openMenu('Share transcript');
    expect(share).toHaveBeenCalledWith({
      message: 'Recorder · 5 Dec 07:15\n\nHello there\nSecond line',
    });
  });

  it('recording: the menu shows Send to webhooks, on by default', async () => {
    await setup();
    await fireEvent.press(screen.getByLabelText('More'));
    const row = await screen.findByLabelText('Send to webhooks');
    expect(row.props.value).toBe(true);
    expect(screen.getByText("Your webhooks and the server's get this recording")).toBeOnTheScreen();
  });

  it('recording: turning it off before upload stores it and calls no API', async () => {
    const { repo, webhooks } = await setup();
    await fireEvent.press(screen.getByLabelText('More'));
    await fireEvent(await screen.findByLabelText('Send to webhooks'), 'valueChange', false);
    await waitFor(async () => expect((await repo.get('rec-1'))?.sendToWebhooks).toBe(false));
    expect(webhooks.sent).toEqual([]);
    expect(
      await screen.findByText(/Off: nothing about this recording goes to your 0 webhooks/),
    ).toBeOnTheScreen();
  });

  it('recording: turning it off after upload tells the server, then stores it', async () => {
    const { repo, webhooks } = await setup();
    await repo.update('rec-1', { serverId: 'srv-1' });
    webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 2, serverCount: 1 };
    await fireEvent.press(screen.getByLabelText('More'));
    await fireEvent(await screen.findByLabelText('Send to webhooks'), 'valueChange', false);
    await waitFor(async () => expect((await repo.get('rec-1'))?.sendToWebhooks).toBe(false));
    expect(webhooks.sent).toEqual([{ serverId: 'srv-1', send: false }]);
    expect(
      await screen.findByText(
        'Off: nothing about this recording goes to your 2 webhooks or the 1 server webhook',
      ),
    ).toBeOnTheScreen();
  });

  it('recording: a failed change puts the switch back and says why', async () => {
    const { repo, webhooks } = await setup();
    await repo.update('rec-1', { serverId: 'srv-1' });
    await fireEvent.press(screen.getByLabelText('More'));
    const row = await screen.findByLabelText('Send to webhooks');
    webhooks.failWith = new Error('offline');
    await fireEvent(row, 'valueChange', false);
    expect(
      await screen.findByText("Couldn't reach the server. Try again when you're online."),
    ).toBeOnTheScreen();
    expect((await repo.get('rec-1'))?.sendToWebhooks).toBe(true);
    expect(screen.getByLabelText('Send to webhooks').props.value).toBe(true);
  });

  it('recording: a failed local save says so, not that the server is unreachable', async () => {
    const { repo } = await setup();
    await fireEvent.press(screen.getByLabelText('More'));
    const row = await screen.findByLabelText('Send to webhooks');
    jest.spyOn(repo, 'update').mockRejectedValue(new Error('disk full'));
    await fireEvent(row, 'valueChange', false);
    expect(
      await screen.findByText("Couldn't save the change on this phone. Try again."),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/Couldn't reach the server/)).toBeNull();
  });

  it('recording: a second change while one is in flight is ignored', async () => {
    const { repo, webhooks } = await setup();
    await repo.update('rec-1', { serverId: 'srv-1' });
    await fireEvent.press(screen.getByLabelText('More'));
    const row = await screen.findByLabelText('Send to webhooks');
    let release: () => void = () => undefined;
    const calls: boolean[] = [];
    webhooks.setSendToWebhooks = (_id, send) => {
      calls.push(send);
      return new Promise<void>((resolve) => (release = resolve));
    };
    await fireEvent(row, 'valueChange', false);
    await fireEvent(row, 'valueChange', true);
    expect(calls).toEqual([false]);
    release();
    await waitFor(async () => expect((await repo.get('rec-1'))?.sendToWebhooks).toBe(false));
  });

  it('recording: the webhooks error goes when the menu closes', async () => {
    const { repo, webhooks } = await setup();
    await repo.update('rec-1', { serverId: 'srv-1' });
    await fireEvent.press(screen.getByLabelText('More'));
    webhooks.failWith = new Error('offline');
    await fireEvent(await screen.findByLabelText('Send to webhooks'), 'valueChange', false);
    await screen.findByText("Couldn't reach the server. Try again when you're online.");
    await fireEvent.press(screen.getByLabelText('More'));
    await fireEvent.press(screen.getByLabelText('More'));
    await screen.findByLabelText('Send to webhooks');
    expect(screen.queryByText(/Couldn't reach the server/)).toBeNull();
  });

  it('recording: transcribe again requeues', async () => {
    const { repo, pipeline } = await setup();
    await repo.update('rec-1', { stage: 'uploaded' });
    await openMenu('Transcribe again');
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    expect((await repo.get('rec-1'))?.stage).toBe('queued');
    expect(await repo.segments('rec-1')).toEqual([]);
  });

  it('Details_ShouldOpenTheSheetWithTranscribedLabels', async () => {
    const { repo } = await setup();
    const uploadedAt = '2026-12-05T10:02:00+07:00';
    await repo.update('rec-1', { engine: 'whisper-small', serverId: 'srv-1', uploadedAt });
    await openMenu('Details');

    await waitFor(() => expect(mockDetailsProps).not.toBeNull());
    expect(mockDetailsProps?.serverId).toBe('srv-1');
    expect(mockDetailsProps?.transcribed).toEqual({
      deviceLabel: 'This phone',
      modelLabel: 'whisper-small',
      whenLabel: whenLabel(uploadedAt, fixedNow),
    });
    expect(screen.getByTestId('recording-details')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Close details'));
    expect(screen.queryByTestId('recording-details')).not.toBeOnTheScreen();
  });

  it('Details_WhenNotUploaded_ShouldPassNoServerId', async () => {
    await setup();
    await openMenu('Details');

    await waitFor(() => expect(mockDetailsProps).not.toBeNull());
    expect(mockDetailsProps?.serverId).toBeUndefined();
  });

  it('recording: delete asks then hides', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { repo } = await setup();
    await openMenu('Delete recording');
    expect(alert).toHaveBeenCalledTimes(1);
    expect((await repo.get('rec-1'))?.deletedAt).toBeUndefined();

    const buttons = alert.mock.calls[0]?.[2];
    buttons?.find((b) => b.text === 'Delete')?.onPress?.();

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect((await repo.get('rec-1'))?.deletedAt).toBeDefined();
    expect(await repo.list()).toEqual([]);
  });

  it('recording: delete clears the saved speaker windows', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { speakerWindows } = await setup();
    expect(await speakerWindows.load('rec-1')).toHaveLength(1);
    await openMenu('Delete recording');

    alert.mock.calls[0]?.[2]?.find((b) => b.text === 'Delete')?.onPress?.();

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(await speakerWindows.load('rec-1')).toEqual([]);
  });

  it('recording: a failed delete shows the error and keeps the recording', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { repo } = await setup();
    jest.spyOn(repo, 'softDelete').mockRejectedValue(new Error('disk full'));
    mockBack.mockClear();
    await openMenu('Delete recording');
    const buttons = alert.mock.calls[0]?.[2];
    buttons?.find((b) => b.text === 'Delete')?.onPress?.();
    expect(await screen.findByTestId('delete-error')).toHaveTextContent(/disk full/);
    expect(mockBack).not.toHaveBeenCalled();
    expect((await repo.get('rec-1'))?.deletedAt).toBeUndefined();
  });

  it('recording: the tabs are a segmented control with the chosen one selected', async () => {
    await setup();
    const tabs = screen.getByTestId('recording-tabs');
    expect(tabs).toBeOnTheScreen();
    const summaryTab = screen.getByRole('tab', { name: 'Summary' });
    const transcriptTab = screen.getByRole('tab', { name: 'Transcript' });
    expect(transcriptTab.props.accessibilityState.selected).toBe(true);
    expect(summaryTab.props.accessibilityState.selected).toBe(false);
    await fireEvent.press(summaryTab);
    expect(screen.getByRole('tab', { name: 'Summary' }).props.accessibilityState.selected).toBe(
      true,
    );
    expect(screen.getByRole('tab', { name: 'Transcript' }).props.accessibilityState.selected).toBe(
      false,
    );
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

  it("recording: audio gone says it's on the server", async () => {
    await setup({ audioUri: null });
    expect(screen.getByText('Audio is on your server')).toBeOnTheScreen();
    expect(screen.queryByTestId('recording-player')).toBeNull();
  });

  it('recording: an existing row never shows the not-found text while it loads', async () => {
    const repo: RecordingsRepo = createFakeRecordingsRepo();
    await repo.add({ ...base });
    await render(
      <ServicesProvider
        overrides={withSessionAuth(createFakeSessionStore(), {
          repo,
          pipeline: createFakePipeline(),
        })}
      >
        <RecordingScreen />
      </ServicesProvider>,
    );
    expect(screen.queryByText('This recording is not on the phone.')).toBeNull();
    await screen.findByText(base.title);
    expect(screen.queryByText('This recording is not on the phone.')).toBeNull();
  });

  it('recording: a row that is not there says so once the lookup returns', async () => {
    const repo: RecordingsRepo = createFakeRecordingsRepo();
    await render(
      <ServicesProvider
        overrides={withSessionAuth(createFakeSessionStore(), {
          repo,
          pipeline: createFakePipeline(),
        })}
      >
        <RecordingScreen />
      </ServicesProvider>,
    );
    expect(await screen.findByText('This recording is not on the phone.')).toBeOnTheScreen();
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
      <ServicesProvider
        overrides={withSessionAuth(createFakeSessionStore(), {
          repo,
          pipeline: createFakePipeline(),
          models,
        })}
      >
        <RecordingScreen />
      </ServicesProvider>,
    );
    expect(await screen.findByText('Waiting for model')).toBeOnTheScreen();
    expect(screen.queryByText(/Transcribing/)).toBeNull();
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

const cleanupGolden = (name: string): CleanupView =>
  JSON.parse(
    readFileSync(join(__dirname, '../../../../contracts/cleanup', `${name}.json`), 'utf8'),
  ) as CleanupView;

// A recording that is on the server (serverId srv-1) when `cleaned` is not undefined; the fake server knows `view`.
async function setupCleanup(
  view: CleanupView | Error | null,
  opts: { uploaded?: boolean; live?: ReturnType<typeof createFakeLiveConnection> } = {},
) {
  const { uploaded = true, live } = opts;
  const repo: RecordingsRepo = createFakeRecordingsRepo();
  const api = createFakeRecordingsApi();
  await repo.add(base);
  if (uploaded) await repo.update('rec-1', { serverId: 'srv-1' });
  await repo.appendSegments('rec-1', [
    { startMs: 0, endMs: 4000, text: 'Hello there' },
    { startMs: 4000, endMs: 9000, text: 'Second line' },
  ]);
  if (view instanceof Error) jest.spyOn(api, 'getCleanup').mockRejectedValue(view);
  else if (view) api.cleanups.set('srv-1', view);
  const speakers = createFakeSpeakersApi();
  speakers.failWith('get', new ApiFailure('offline'));
  const session = live ? signedInTestStore() : createFakeSessionStore();
  await render(
    <ServicesProvider
      overrides={withSessionAuth(session, {
        repo,
        api,
        pipeline: createFakePipeline(),
        speakers,
        ...(live ? { live: () => live } : {}),
      })}
    >
      <RecordingScreen />
    </ServicesProvider>,
  );
  return { api };
}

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

describe('recording with phone speakers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams = {};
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
    expect(await screen.findByTestId('phone-speakers-notice')).toBeOnTheScreen();
    expect(screen.getByText(/the speakers arrive after the audio uploads/)).toBeOnTheScreen();
    expect(screen.queryByText('Upload audio for this one')).toBeNull();
  });

  it('P5: a failed row with Upload audio on shows the notice without the button', async () => {
    await setup({}, createFakeUploadSettings(), withFallback('failed'));
    expect(await screen.findByTestId('phone-speakers-notice')).toBeOnTheScreen();
    expect(screen.queryByText('Upload audio for this one')).toBeNull();
  });

  it('P5: with Upload audio off the button shows', async () => {
    const off = createFakeUploadSettings();
    await off.set({ uploadAudio: false });
    await setup({}, off, withFallback('skipped'));
    expect(await screen.findByTestId('phone-speakers-notice')).toBeOnTheScreen();
    expect(screen.getByText('Upload audio for this one')).toBeOnTheScreen();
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
