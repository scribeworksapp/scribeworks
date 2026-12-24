import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { createFakePipeline } from '../../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../../core/recordings/fakeRecordingsRepo';
import type { RecordingsRepo } from '../../../core/recordings/RecordingsRepo';
import { createFakeSessionStore } from '../../../core/session/fakeSessionStore';
import { createMemoryWindowStore } from '../../../core/speakers/memoryWindowStore';
import { createFakeSpeakersApi } from '../../../core/speakers/fakeSpeakersApi';
import { createFakeModelStore } from '../../../core/transcribe/fakeTranscribe';
import type { ModelState, ModelStore } from '../../../core/transcribe/ModelStore';
import { createFakeServerTranscriptionSettings } from '../../../core/transcription/fakeServerTranscriptionSettings';
import {
  createFakeTranscriptionApi,
  fakeOptions,
  fakeOptionsOff,
} from '../../../core/transcription/fakeTranscriptionApi';
import { createTranscriptionOptionsStore } from '../../../core/transcription/TranscriptionOptionsStore';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { createFakeUploadSettings } from '../../../core/upload/fakeUpload';
import { createFakeWebhooksApi } from '../../../core/webhooks/fakeWebhooksApi';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { openMenu, recordingBase, fixedNow } from '../../../test-support/recordingPage';
import { signedInTestStore } from '../../../testing/signedInTestSession';
import { withSessionAuth } from '../../../testing/withSessionAuth';
import { ToastProvider } from '../../../theme/Toast';
import { DownloadFirstDialog } from './DownloadFirstDialog';
import { RecordingScreen } from '../RecordingScreen';
import { useRecordingPage, type RecordingPage } from '../recordingPage';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../../test-support/expoRouterStack').Stack,
}));

const serverRun = {
  where: 'server' as const,
  model: fakeOptions.models[0].ref,
  modelLabel: fakeOptions.models[0].name,
};

// A model store whose phone model is missing until ensure() finishes.
// `hold` keeps it running, as a download started in Settings would, whatever the dialog's own signal says.
function missingModels(downloaded: { ensured: string[]; hold?: Promise<void> }): ModelStore {
  const base = createFakeModelStore();
  let ready = false;
  const state = (): ModelState =>
    ready ? { status: 'ready', progress: 1 } : { status: 'missing', progress: 0 };
  return {
    ...base,
    state,
    ensure: async (id, onProgress, signal) => {
      downloaded.ensured.push(id);
      await downloaded.hold;
      const files = await base.ensure(
        id,
        onProgress,
        downloaded.hold ? new AbortController().signal : signal,
      );
      ready = true;
      return files;
    },
  };
}

async function setup(
  opts: {
    options?: typeof fakeOptions;
    on?: boolean;
    modelMissing?: boolean;
    patch?: Parameters<RecordingsRepo['update']>[1];
    render?: 'screen' | 'probe';
  } = {},
) {
  const repo: RecordingsRepo = createFakeRecordingsRepo();
  await repo.add(recordingBase);
  await repo.appendSegments('rec-1', [{ startMs: 0, endMs: 4000, text: 'Hello there' }]);
  await repo.update('rec-1', {
    stage: 'uploaded',
    serverId: 'srv-1',
    audioUploaded: true,
    language: 'en',
    ...opts.patch,
  });
  const pipeline = createFakePipeline();
  const session = signedInTestStore();
  const api = createFakeTranscriptionApi();
  api.options = opts.options ?? fakeOptions;
  const options = createTranscriptionOptionsStore(api, session);
  await options.refresh();
  const downloaded: { ensured: string[]; hold?: Promise<void> } = { ensured: [] };
  const models = opts.modelMissing ? missingModels(downloaded) : createFakeModelStore();
  const services = {
    ...withSessionAuth(createFakeSessionStore(), {
      repo,
      pipeline,
      webhooks: createFakeWebhooksApi(),
      uploadSettings: createFakeUploadSettings(),
      speakers: createFakeSpeakersApi(),
      speakerWindows: createMemoryWindowStore(),
    }),
    models,
    transcriptionApi: api,
    transcriptionOptions: options,
    serverTranscriptionSettings: createFakeServerTranscriptionSettings({ on: opts.on ?? true }),
  };
  let page: RecordingPage | null = null;
  function Probe() {
    const state = useRecordingPage(() => fixedNow);
    useEffect(() => {
      page = state.kind === 'ready' ? state.page : null;
    });
    return state.kind === 'ready' ? <DownloadFirstDialog page={state.page} /> : null;
  }
  await render(
    <ToastProvider>
      <ServicesProvider overrides={services}>
        {opts.render === 'probe' ? <Probe /> : <RecordingScreen now={() => fixedNow} />}
      </ServicesProvider>
    </ToastProvider>,
  );
  if (opts.render === 'probe') await waitFor(() => expect(page).not.toBeNull());
  else await screen.findByLabelText('More');
  return {
    repo,
    pipeline,
    api,
    downloaded,
    page: () => page as unknown as RecordingPage,
  };
}

describe('Transcribe again, Where', () => {
  it('offers On your server and On this phone when the audio is on the server', async () => {
    await setup();
    await openMenu('Transcribe again');
    expect(await screen.findByLabelText('On your server')).toBeOnTheScreen();
    expect(screen.getByLabelText('On this phone')).toBeOnTheScreen();
    expect(
      screen.getByText('Whisper large-v3-turbo · int8 · the audio is already there'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('On your server').props.accessibilityState.selected).toBe(true);
  });

  it.each([
    ['the server does not offer it', { options: fakeOptionsOff }],
    ['the person has it off', { on: false }],
    ['the audio is not on the server', { patch: { audioUploaded: false } }],
  ])('hides Where when %s, and the sheet reads as today', async (_name, opts) => {
    await setup(opts);
    await openMenu('Transcribe again');
    await screen.findByText('The summary is made again afterwards. Which languages?');
    expect(screen.queryByLabelText('On your server')).toBeNull();
    expect(screen.queryByText('WHERE')).toBeNull();
  });

  it('Where = server asks for the chosen model once, moves the row, and keeps the lines', async () => {
    const { repo, api, pipeline } = await setup();
    await openMenu('Transcribe again');
    await fireEvent.press(await screen.findByTestId('transcribe-again-go'));
    await waitFor(() => expect(api.transcribed).toHaveLength(1));
    expect(api.transcribed[0]).toEqual({ serverId: 'srv-1', model: fakeOptions.models[0].ref });
    await waitFor(async () => expect((await repo.get('rec-1'))?.stage).toBe('on_server'));
    expect((await repo.get('rec-1'))?.transcribeOn).toEqual(serverRun);
    expect((await repo.segments('rec-1')).map((s) => s.text)).toEqual(['Hello there']);
    expect(pipeline.kicks).toBe(1);
  });

  it('a refusal shows its reason in the sheet and leaves the row as it was', async () => {
    const { repo, api } = await setup();
    api.failWith = new ApiFailure('client', 409, 'transcript_busy (409)');
    const before = await repo.get('rec-1');
    await openMenu('Transcribe again');
    await fireEvent.press(await screen.findByTestId('transcribe-again-go'));
    expect(
      await screen.findByText(
        'Your server is still working on this recording. Try again when it has finished.',
      ),
    ).toBeOnTheScreen();
    expect(await repo.get('rec-1')).toEqual(before);
    expect(screen.getByTestId('transcribe-again-sheet')).toBeOnTheScreen();
  });

  it('Where = phone queues on the phone as today, and clears transcribeOn in the same update', async () => {
    const { repo, api, pipeline } = await setup({ patch: { transcribeOn: serverRun } });
    await openMenu('Transcribe again');
    await fireEvent.press(await screen.findByLabelText('On this phone'));
    await fireEvent.press(screen.getByTestId('transcribe-again-go'));
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    const row = await repo.get('rec-1');
    expect(row?.stage).toBe('queued');
    expect(row?.transcribeOn).toBeUndefined();
    expect(row?.transcriptPending).toBe(true);
    expect(api.transcribed).toEqual([]);
  });
});

describe('Transcribe again without the phone’s part', () => {
  it('Where = phone with no model asks first, keeps the transcript, and then uses the languages picked', async () => {
    const { repo, pipeline, downloaded } = await setup({ modelMissing: true });
    const before = await repo.get('rec-1');
    await openMenu('Transcribe again');
    await fireEvent.press(await screen.findByLabelText('On this phone'));
    await fireEvent.press(screen.getByLabelText('The same for the whole recording'));
    await fireEvent.press(screen.getByTestId('transcribe-again-go'));
    await screen.findByText('Download Whisper small first?');
    expect(await repo.get('rec-1')).toEqual(before);
    expect((await repo.segments('rec-1')).map((s) => s.text)).toEqual(['Hello there']);
    expect(pipeline.kicks).toBe(0);

    await fireEvent.press(screen.getByTestId('download-first-go'));
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    expect(downloaded.ensured).toHaveLength(1);
    expect(await repo.get('rec-1')).toMatchObject({
      stage: 'queued',
      transcriptPending: true,
      // None picked, which means any language: the row's own would be English.
      languages: [{ fromMs: 0, codes: [] }],
    });
  });

  it('asks for the missing model first also when server transcription was turned off since', async () => {
    const { repo } = await setup({
      on: false,
      modelMissing: true,
      patch: { transcribeOn: serverRun },
    });
    const before = await repo.get('rec-1');
    await openMenu('Transcribe again');
    await fireEvent.press(await screen.findByTestId('transcribe-again-go'));
    await screen.findByText('Download Whisper small first?');
    expect(await repo.get('rec-1')).toEqual(before);
    expect((await repo.segments('rec-1')).map((s) => s.text)).toEqual(['Hello there']);
  });

  it('with the audio only on the server, offers the server and not the phone', async () => {
    const { api } = await setup({ patch: { audioUri: null } });
    await openMenu('Transcribe again');
    expect(await screen.findByLabelText('On this phone')).toBeDisabled();
    expect(screen.getByText('This phone no longer has the audio')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('transcribe-again-go'));
    await waitFor(() => expect(api.transcribed).toHaveLength(1));
  });

  it('with the audio nowhere the menu has no Transcribe again', async () => {
    await setup({ patch: { audioUri: null, audioUploaded: false } });
    await fireEvent.press(screen.getByLabelText('More'));
    await screen.findByText('Rename');
    expect(screen.queryByText('Transcribe again')).toBeNull();
  });
});

describe('the page actions', () => {
  const failedOnServer = {
    stage: 'failed' as const,
    transcribeOn: serverRun,
    error: { stage: 'server', message: 'The model ran out of memory.' },
    server: { state: 'failed' as const, progressPct: null },
  };

  it('Try again calls the server once and moves the row', async () => {
    const { repo, api, page } = await setup({ render: 'probe', patch: failedOnServer });
    await act(async () => {
      await Promise.all([page().tryAgainOnServer(), page().tryAgainOnServer()]);
    });
    expect(api.transcribed).toEqual([{ serverId: 'srv-1' }]);
    const row = await repo.get('rec-1');
    expect(row?.stage).toBe('on_server');
    expect(row?.error).toBeUndefined();
    expect(row?.server?.state).toBe('queued');
  });

  it('a 409 on Try again says why and leaves the row failed', async () => {
    const { repo, api } = await setup({ patch: failedOnServer });
    api.failWith = new ApiFailure('client', 409, 'no_audio_on_server (409)');
    const before = await repo.get('rec-1');
    await fireEvent.press(await screen.findByTestId('server-failed-tryAgainOnServer'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Your server doesn't have this recording's audio, so it can't transcribe it.",
    );
    expect(await repo.get('rec-1')).toEqual(before);
  });

  it('Transcribe on this phone on the failed card asks for the missing model first', async () => {
    const { repo, downloaded } = await setup({ patch: failedOnServer, modelMissing: true });
    const before = await repo.get('rec-1');
    await fireEvent.press(await screen.findByText('Transcribe on this phone'));
    await screen.findByText('Download Whisper small first?');
    expect(downloaded.ensured).toEqual([]);
    expect(await repo.get('rec-1')).toEqual(before);
  });

  it('Transcribe on this phone with a ready model requeues on the phone with transcriptPending', async () => {
    const { repo, pipeline, page } = await setup({ render: 'probe', patch: failedOnServer });
    await act(async () => page().transcribeOnPhone());
    const row = await repo.get('rec-1');
    expect(row).toMatchObject({ stage: 'queued', transcriptPending: true, error: undefined });
    expect(row?.transcribeOn).toBeUndefined();
    expect(row?.languages?.length).toBeGreaterThan(0);
    expect(pipeline.kicks).toBe(1);
    expect(page().downloadFirst).toBe(false);
  });

  it('with no model it asks first and changes nothing yet', async () => {
    const { repo, page, downloaded, pipeline } = await setup({
      render: 'probe',
      patch: failedOnServer,
      modelMissing: true,
    });
    const before = await repo.get('rec-1');
    await act(async () => page().transcribeOnPhone());
    await screen.findByText('Download Whisper small first?');
    expect(page().downloadFirst).toBe(true);
    expect(await repo.get('rec-1')).toEqual(before);
    expect(downloaded.ensured).toEqual([]);
    expect(pipeline.kicks).toBe(0);
  });

  it('Cancel closes the dialog and changes nothing', async () => {
    const { repo, page, downloaded } = await setup({
      render: 'probe',
      patch: failedOnServer,
      modelMissing: true,
    });
    const before = await repo.get('rec-1');
    await act(async () => page().transcribeOnPhone());
    await fireEvent.press(await screen.findByTestId('download-first-cancel'));
    await waitFor(() => expect(page().downloadFirst).toBe(false));
    expect(await repo.get('rec-1')).toEqual(before);
    expect(downloaded.ensured).toEqual([]);
  });

  // A download that the dialog does not own, held open until finish().
  async function whileDownloading() {
    const t = await setup({ render: 'probe', patch: failedOnServer, modelMissing: true });
    let finish = () => {};
    t.downloaded.hold = new Promise<void>((resolve) => (finish = resolve));
    await act(async () => t.page().transcribeOnPhone());
    await fireEvent.press(await screen.findByTestId('download-first-go'));
    expect(await screen.findByText(/^Downloading \d+%$/)).toBeOnTheScreen();
    return { ...t, finish: () => act(async () => finish()) };
  }

  it('Cancel while a download from elsewhere runs closes the dialog, and its end starts nothing', async () => {
    const { repo, page, pipeline, finish } = await whileDownloading();
    const before = await repo.get('rec-1');
    await fireEvent.press(screen.getByTestId('download-first-cancel'));
    await waitFor(() => expect(page().downloadFirst).toBe(false));
    await finish();
    expect(await repo.get('rec-1')).toEqual(before);
    expect(pipeline.kicks).toBe(0);
  });

  it.each([
    ['lost its audio', { audioUri: null }],
    ['was deleted', { deletedAt: '2026-12-05T08:00:00Z' }],
  ])('a recording that %s during the download keeps its lines', async (_name, patch) => {
    const { repo, pipeline, finish } = await whileDownloading();
    await act(async () => {
      await repo.update('rec-1', patch);
    });
    await finish();
    expect((await repo.segments('rec-1')).map((s) => s.text)).toEqual(['Hello there']);
    expect((await repo.get('rec-1'))?.stage).toBe('failed');
    expect(pipeline.kicks).toBe(0);
  });

  it('leaving the page during the download still transcribes when it is done', async () => {
    const { repo, pipeline, finish } = await whileDownloading();
    await screen.unmount();
    await finish();
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    expect(await repo.get('rec-1')).toMatchObject({ stage: 'queued', transcriptPending: true });
  });

  it('a recording sent to the server during the download stays there', async () => {
    const { repo, pipeline, finish } = await whileDownloading();
    await act(async () => {
      await repo.update('rec-1', { stage: 'on_server', error: undefined });
    });
    await finish();
    expect((await repo.get('rec-1'))?.stage).toBe('on_server');
    expect((await repo.segments('rec-1')).map((s) => s.text)).toEqual(['Hello there']);
    expect(pipeline.kicks).toBe(0);
  });

  it('Download and transcribe ensures the model once, then requeues on the phone', async () => {
    const { repo, page, downloaded, pipeline } = await setup({
      render: 'probe',
      patch: failedOnServer,
      modelMissing: true,
    });
    await act(async () => page().transcribeOnPhone());
    await fireEvent.press(await screen.findByTestId('download-first-go'));
    await waitFor(() => expect(pipeline.kicks).toBe(1));
    expect(downloaded.ensured).toHaveLength(1);
    const row = await repo.get('rec-1');
    expect(row).toMatchObject({ stage: 'queued', transcriptPending: true });
    expect(row?.transcribeOn).toBeUndefined();
    expect(page().downloadFirst).toBe(false);
  });
});
