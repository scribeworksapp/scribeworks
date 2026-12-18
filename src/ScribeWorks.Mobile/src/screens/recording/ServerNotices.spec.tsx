import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import type { LocalRecording } from '../../core/recordings/types';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme/Toast';
import { recordingBase } from '../../test-support/recordingPage';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { RecordingScreen } from './RecordingScreen';
import { TabNotices, TranscriptNotices } from './RecordingNotices';
import type { RecordingPage } from './recordingPage';

// The recording page for a row the server transcribes: while it works, and when it failed.
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../test-support/expoRouterStack').Stack,
}));

const transcribeOn = {
  where: 'server' as const,
  model: 'ref',
  modelLabel: 'Whisper large-v3-turbo',
};

function row(over: Partial<LocalRecording>): LocalRecording {
  return {
    ...recordingBase,
    id: 'rec-1',
    serverId: 'srv-1',
    stage: 'on_server',
    progress: 1,
    audioUploaded: true,
    createdAt: '2026-12-05T07:15:00+07:00',
    sendToWebhooks: false,
    transcribeOn,
    ...over,
  } as LocalRecording;
}

// Only what the notices read; the page's other parts are not drawn here.
function fakePage(rec: LocalRecording, actions: Partial<RecordingPage> = {}): RecordingPage {
  return {
    rec,
    tab: 'transcript',
    rows: [],
    hasAudio: rec.audioUri !== null,
    waitingForModel: false,
    speakersState: 'none',
    speakerView: { failure: null },
    speakersRecording: null,
    phoneFallback: false,
    noticeUploading: false,
    retryProgress: null,
    retryError: null,
    canTryAgain: false,
    summary: { failure: null },
    cleanup: { view: null },
    copied: false,
    tryAgainOnServer: jest.fn(async () => undefined),
    transcribeOnPhone: jest.fn(async () => undefined),
    ...actions,
  } as unknown as RecordingPage;
}

const failedRow = row({
  stage: 'failed',
  error: { stage: 'server', message: 'The model ran out of memory.' },
  server: { state: 'failed', progressPct: null, errorLabel: 'The model ran out of memory.' },
});

describe('the failed server card', () => {
  it('shows the row’s own error and both actions', async () => {
    await render(
      <ServicesProvider>
        <TabNotices page={fakePage(failedRow)} />
      </ServicesProvider>,
    );
    expect(screen.getByText("Your server couldn't transcribe this")).toBeOnTheScreen();
    expect(
      screen.getByText('The model ran out of memory. The audio is still on this phone.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Try again')).toBeOnTheScreen();
    expect(screen.getByText('Transcribe on this phone')).toBeOnTheScreen();
    expect(screen.queryByTestId('notice-banner')).not.toBeOnTheScreen();
  });

  it('Try again calls tryAgainOnServer once, and not the phone action', async () => {
    const page = fakePage(failedRow);
    await render(
      <ServicesProvider>
        <TabNotices page={page} />
      </ServicesProvider>,
    );
    await fireEvent.press(screen.getByText('Try again'));
    expect(page.tryAgainOnServer).toHaveBeenCalledTimes(1);
    expect(page.transcribeOnPhone).not.toHaveBeenCalled();
  });

  it('Transcribe on this phone calls transcribeOnPhone', async () => {
    const page = fakePage(failedRow);
    await render(
      <ServicesProvider>
        <TabNotices page={page} />
      </ServicesProvider>,
    );
    await fireEvent.press(screen.getByText('Transcribe on this phone'));
    expect(page.transcribeOnPhone).toHaveBeenCalledTimes(1);
    expect(page.tryAgainOnServer).not.toHaveBeenCalled();
  });

  it('two quick taps send one request while the first runs', async () => {
    let finish: () => void = () => undefined;
    const tryAgainOnServer = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const page = fakePage(failedRow, { tryAgainOnServer });
    await render(
      <ServicesProvider>
        <TabNotices page={page} />
      </ServicesProvider>,
    );
    await fireEvent.press(screen.getByText('Try again'));
    await fireEvent.press(screen.getByText('Try again'));
    await fireEvent.press(screen.getByText('Transcribe on this phone'));
    expect(tryAgainOnServer).toHaveBeenCalledTimes(1);
    expect(page.transcribeOnPhone).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(screen.getByText('Try again')).toBeOnTheScreen());
  });

  it('a call that fails says so, and the next tap clears it', async () => {
    const tryAgainOnServer = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(new Error('Your server is busy.'))
      .mockResolvedValue(undefined);
    await render(
      <ServicesProvider>
        <TabNotices page={fakePage(failedRow, { tryAgainOnServer })} />
      </ServicesProvider>,
    );
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your server is busy.');
    await fireEvent.press(screen.getByText('Try again'));
    await waitFor(() => expect(screen.queryByTestId('server-failed-call')).not.toBeOnTheScreen());
    expect(tryAgainOnServer).toHaveBeenCalledTimes(2);
  });

  it('with no audio on the phone only Try again shows, and the card says why', async () => {
    await render(
      <ServicesProvider>
        <TabNotices page={fakePage({ ...failedRow, audioUri: null })} />
      </ServicesProvider>,
    );
    expect(screen.getByText('Try again')).toBeOnTheScreen();
    expect(screen.queryByText('Transcribe on this phone')).not.toBeOnTheScreen();
    expect(screen.getByText(/no longer on this phone/)).toBeOnTheScreen();
  });

  it('a failed phone row keeps its Retry banner and has no card', async () => {
    await render(
      <ServicesProvider>
        <TabNotices
          page={fakePage({
            ...failedRow,
            transcribeOn: undefined,
            serverId: undefined,
            error: { stage: 'transcribe', message: 'No space left' },
          })}
        />
      </ServicesProvider>,
    );
    expect(screen.getByTestId('notice-banner')).toBeOnTheScreen();
    expect(screen.getByText('Retry')).toBeOnTheScreen();
    expect(screen.queryByTestId('server-failed')).not.toBeOnTheScreen();
  });
});

describe('while the server works', () => {
  it('shows the status line and the placeholders with the note', async () => {
    const rec = row({ server: { state: 'running', progressPct: 62 } });
    const page = fakePage(rec);
    await render(
      <ServicesProvider>
        <TabNotices page={page} />
        <TranscriptNotices page={page} />
      </ServicesProvider>,
    );
    expect(screen.getByLabelText(/^Transcribing 62%/)).toBeOnTheScreen();
    expect(screen.getByTestId('transcript-placeholders')).toBeOnTheScreen();
    expect(screen.getByTestId('transcript-placeholders-note')).toBeOnTheScreen();
  });

  it('a recording transcribed again keeps its lines, with no placeholders over them', async () => {
    const rec = row({ server: { state: 'running', progressPct: 62 } });
    const page = fakePage(rec, { rows: [{}] as unknown as RecordingPage['rows'] });
    await render(
      <ServicesProvider>
        <TabNotices page={page} />
        <TranscriptNotices page={page} />
      </ServicesProvider>,
    );
    expect(screen.getByLabelText(/^Transcribing 62%/)).toBeOnTheScreen();
    expect(screen.queryByTestId('transcript-placeholders')).not.toBeOnTheScreen();
  });

  it('an unknown state shows the waiting text', async () => {
    const page = fakePage(row({ server: { state: 'later' as never, progressPct: null } }));
    await render(
      <ServicesProvider>
        <TabNotices page={page} />
      </ServicesProvider>,
    );
    expect(screen.getByLabelText(/^Waiting for your server/)).toBeOnTheScreen();
  });

  it('shows the placeholders while the audio is on its way, and does not say the app can close', async () => {
    const page = fakePage(row({ stage: 'uploading', audioUploaded: false }));
    await render(
      <ServicesProvider>
        <TabNotices page={page} />
        <TranscriptNotices page={page} />
      </ServicesProvider>,
    );
    expect(screen.getByLabelText(/^Uploading the audio/)).toBeOnTheScreen();
    expect(
      screen.getByText('The transcript shows here when your server is done.'),
    ).toBeOnTheScreen();
  });

  it('a row handed back to the phone has the phone’s line and no server parts', async () => {
    const page = fakePage(
      row({
        transcribeOn: undefined,
        transcriptPending: true,
        stage: 'transcribing',
        progress: 0.4,
      }),
    );
    await render(
      <ServicesProvider>
        <TabNotices page={page} />
        <TranscriptNotices page={page} />
      </ServicesProvider>,
    );
    expect(screen.getByLabelText(/^Transcribing 40%/)).toBeOnTheScreen();
    expect(screen.queryByTestId('transcript-placeholders')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('server-failed')).not.toBeOnTheScreen();
  });
});

describe('the whole page', () => {
  async function open(rec: LocalRecording) {
    const repo = createFakeRecordingsRepo();
    const { recording } = await repo.add({ ...recordingBase });
    await repo.update(
      recording.id,
      Object.fromEntries(Object.entries(rec).filter(([key]) => key !== 'id')),
    );
    await render(
      <ToastProvider>
        <ServicesProvider overrides={withSessionAuth(createFakeSessionStore(), { repo })}>
          <RecordingScreen now={() => new Date(2026, 11, 5, 12, 0)} />
        </ServicesProvider>
      </ToastProvider>,
    );
  }

  it('drops "No transcript on the phone yet" while the server works', async () => {
    await open(row({ server: { state: 'running', progressPct: 10 } }));
    expect(await screen.findByTestId('transcript-placeholders-note')).toBeOnTheScreen();
    // The fake server has lines by speaker for it: they don't show next to the placeholders.
    expect(screen.queryByText('Mara Okafor')).not.toBeOnTheScreen();
    expect(screen.queryByText('No transcript on the phone yet.')).not.toBeOnTheScreen();
  });

  it('shows the card in place of the list when it failed', async () => {
    await open(failedRow);
    expect(await screen.findByTestId('server-failed')).toBeOnTheScreen();
    expect(screen.queryByText('Mara Okafor')).not.toBeOnTheScreen();
    expect(screen.queryByText('No transcript on the phone yet.')).not.toBeOnTheScreen();
  });
});
