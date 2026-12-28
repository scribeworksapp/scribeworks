import { createFakeHeadStarts } from '../core/headStart/fakeHeadStarts';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import { createFakeAudioDecoder } from '../core/audio/fakeAudioDecoder';
import { addLanguage, setLanguageOn } from '../core/languages/list';
import { createFakeLockCard } from '../core/recorder/fakeLockCard';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { Segment } from '../core/recordings/types';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createFakeDiarizer } from '../core/speakers/fakeDiarizer';
import { createFakeSpeakerSettings } from '../core/speakers/fakeSpeakerSettings';
import { createFakeSpeakersApi } from '../core/speakers/fakeSpeakersApi';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { windowsFourSpeakers } from '../core/speakers/windows.fixture';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import { createFakeModelStore, createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import type { Transcriber } from '../core/transcribe/Transcriber';
import { createFakeServerTranscriptionSettings } from '../core/transcription/fakeServerTranscriptionSettings';
import { createTranscriptionOptionsStore } from '../core/transcription/TranscriptionOptionsStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { createFakeUploadSettings } from '../core/upload/fakeUpload';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';
import { RecordingScreen } from '../screens/recording/RecordingScreen';
import { ServerTranscriptionSection } from '../screens/settings/sections/ServerTranscriptionSection';
import { createDiarizeStage } from '../speakers/diarizeStage';
import { defaultSpansOf } from '../sources/mic/defaultSpans';
import { createNativeMicSource } from '../sources/mic/nativeMicSource';
import { createServerStage, WORKING_RECHECK_MS } from '../serverTranscription/serverStage';
import { withTranscribeOnStamp } from '../serverTranscription/withTranscribeOnStamp';
import { signedInTestSession } from '../testing/signedInTestSession';
import { withSessionAuth } from '../testing/withSessionAuth';
import { ToastProvider } from '../theme/Toast';
import { createHttpTranscriptionApi } from '../transcription/httpTranscriptionApi';
import { createTranscribeStage } from '../transcribe/transcribeStage';
import { golden, shapeDiff } from '../upload/goldenShape';
import { createHttpRecordingsApi, type HttpPorts } from '../upload/httpRecordingsApi';
import { createUploadStage } from '../upload/uploadStage';
import { fakeTranscriptionServer, type ServerLine } from '../../journey/fakeServer';
import { makeWav } from '../../journey/data/wav';
import { PipelineHost } from './PipelineHost';
import { ServicesProvider } from './ServicesProvider';
import { createPipeline } from './pipeline';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: currentPage.id }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../test-support/expoRouterStack').Stack,
}));
// Read by the mock above, which jest hoists: the recording the page shows.
const currentPage = { id: 'rec-1' };

const T0 = Date.UTC(2026, 11, 5, 0, 15, 0);
const DURATION_MS = 61_000;
const NOW = '2026-12-05T01:00:00Z';
const wav = makeWav(600);

const localRef = 'local/whisper-large-v3-turbo-int8';
const localName = 'Whisper large-v3-turbo · int8';
const cloudModel = golden('transcription/options.json') as {
  models: { ref: string; name: string }[];
};
const cloudRef = cloudModel.models[1]!.ref;
const providerId = (golden('transcription/consent-request.json') as { providerId: string })
  .providerId;

const serverLines: ServerLine[] = [
  { startMs: 0, endMs: 4000, text: 'Okay, lets start with the roadmap.' },
  { startMs: 4000, endMs: 9000, text: 'First item is the mobile release.' },
];

// The phone's own engine, for a recording the phone transcribes: one scripted line.
const phoneLine = 'Heard on the phone, not on the server.';
function phoneTranscriber(): Transcriber & { runs: number } {
  const engine = {
    runs: 0,
    transcribe: async (
      rec: { durationMs: number },
      {
        onSegment,
        onProgress,
      }: { onSegment: (s: Segment) => void; onProgress: (f: number) => void },
    ) => {
      engine.runs += 1;
      onSegment({ startMs: 0, endMs: rec.durationMs, text: phoneLine });
      onProgress(1);
      return {
        language: 'en',
        engine: 'whisper-small',
        words: 7,
        decodeMs: 0,
        vocabularyHints: false,
      };
    },
  };
  return engine;
}

// The app's own stores, stages and pipeline over the fake server's HTTP, the way createServices wires them.
async function setup() {
  const server = fakeTranscriptionServer();
  const session = createFakeSessionStore(signedInTestSession);
  const authHeaders = createFakeAuthHeaderSource(session);
  const uploads: { url: string; uri: string }[] = [];
  const ports: HttpPorts = {
    fetch: server.fetch,
    // The file's bytes are the generated tone, whatever the row's file name.
    uploadFile: async (url, uri, options) => {
      uploads.push({ url, uri });
      const response = await server.fetch(url, { ...options, body: wav.buffer as ArrayBuffer });
      return { status: response.status, body: await response.text() };
    },
  };
  const api = createHttpRecordingsApi(session, ports, authHeaders);
  const transcriptionApi = createHttpTranscriptionApi(session, ports, authHeaders);
  const transcriptionOptions = createTranscriptionOptionsStore(transcriptionApi, session);
  const serverTranscriptionSettings = createFakeServerTranscriptionSettings();
  const models = createFakeModelStore();
  const repo = withTranscribeOnStamp(createMemoryRepo({ now: () => NOW }), {
    settings: serverTranscriptionSettings,
    options: transcriptionOptions,
  });
  const clock = { now: T0 };
  // The app's foreground beat reads Date.now(), so it follows the journey's clock and wakes nothing on a slow machine.
  jest.spyOn(Date, 'now').mockImplementation(() => clock.now);
  const transcriber = phoneTranscriber();
  const power = createFakePowerPolicy();
  const thermal = createFakeThermal();
  const windows = createMemoryWindowStore();
  const pipeline = createPipeline({
    repo,
    stages: [
      createDiarizeStage({
        headStarts: createFakeHeadStarts(),
        repo,
        decoder: createFakeAudioDecoder(),
        engine: {
          diarizer: createFakeDiarizer(windowsFourSpeakers),
          embedder: () => ({ available: async () => true, embed: async () => new Float32Array(4) }),
        },
        windows,
        speakerModels: createFakeModelStore(),
        speakerSettings: createFakeSpeakerSettings({ onPhone: false }),
        power,
        thermal,
        voicePrints: createFakeVoicePrintStore(null),
        deviceRamBytes: null,
      }),
      createTranscribeStage({
        windows: createMemoryWindowStore(),
        headStarts: createFakeHeadStarts(),
        transcriber,
        decoder: createFakeAudioDecoder(),
        models,
        power,
        thermal,
      }),
      createUploadStage({
        api,
        settings: createFakeUploadSettings(),
        phoneName: 'Pixel 9',
        networkAllowed: async () => true,
        sleep: async () => undefined,
        random: () => 1,
        removeFile: async () => undefined,
        windows,
        now: () => NOW,
      }),
      createServerStage({ repo, recordingsApi: api, now: () => clock.now }),
    ],
  });
  const lockCard = createFakeLockCard({ now: () => T0 });
  const mic = createNativeMicSource(lockCard, {
    headStarts: createFakeHeadStarts(),
    repo,
    pipeline,
    micPermission: {
      get: async () => ({ granted: true, canAskAgain: true }),
      request: async () => ({ granted: true, canAskAgain: true }),
    },
    defaultSpans: defaultSpansOf(models),
    fileExists: async () => true,
  });
  await models.setLanguages(setLanguageOn(addLanguage(models.languages(), 'en'), 'en', true));
  // The speakers of the server's page are not what this journey is about: they stay unread, so the plain lines show.
  const speakers = createFakeSpeakersApi();
  speakers.failWith('get', new ApiFailure('offline'));
  const services = withSessionAuth(session, {
    repo,
    pipeline,
    mic,
    power,
    thermal,
    models,
    api,
    transcriptionApi,
    transcriptionOptions,
    serverTranscriptionSettings,
    speakers,
    speakerWindows: windows,
    uploadSettings: createFakeUploadSettings(),
  });
  // The app's pipeline host stays mounted for the whole journey: it kicks the pipeline when a row changes stage, as the app does.
  await render(
    <ServicesProvider overrides={services}>
      <PipelineHost />
    </ServicesProvider>,
  );
  return {
    server,
    repo,
    pipeline,
    mic,
    lockCard,
    transcriber,
    uploads,
    clock,
    settings: serverTranscriptionSettings,
    options: transcriptionOptions,
    services,
  };
}
type Journey = Awaited<ReturnType<typeof setup>>;

const view = (j: Journey, node: React.ReactNode) =>
  render(
    <ToastProvider>
      <ServicesProvider overrides={j.services}>{node}</ServicesProvider>
    </ToastProvider>,
  );

// Settings: the switch, then the model the person picks on the server.
async function turnOnAndPick(j: Journey, pick: string | null) {
  const { unmount } = await view(j, <ServerTranscriptionSection />);
  await fireEvent.press(screen.getByRole('switch', { name: 'Transcribe on your server' }));
  await waitFor(() => expect(j.settings.get().on).toBe(true));
  if (pick) {
    await fireEvent.press(await screen.findByTestId('server-model-row'));
    await fireEvent.press(await screen.findByRole('radio', { name: pick }));
  }
  return unmount;
}

// Record 61 seconds with the lock-screen card's recorder, then stop. The pipeline starts by itself.
async function record(j: Journey) {
  await j.mic.start();
  j.lockCard.advance(DURATION_MS);
  let row!: Awaited<ReturnType<Journey['mic']['stop']>>;
  await act(async () => {
    row = await j.mic.stop();
  });
  return row;
}

// The server worked meanwhile; the phone asks again once the wait it was told has passed.
async function phoneChecks(j: Journey) {
  j.clock.now += WORKING_RECHECK_MS + 1;
  await act(async () => {
    j.pipeline.kick();
    await settle(j);
  });
}

// The status line starts with an icon glyph.
const text = (words: string) => new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

// Everything the pipeline has to do is done.
const settle = (j: Journey) => act(() => j.pipeline.idle());

const posts = (j: Journey, path: string) =>
  j.server.requests.filter((r) => r.method === 'POST' && r.path === path);

// What the phone sent to create, against the goldens: a recording the server transcribes has no lines, no speakers, no
// language and no engine, and every key it sends is one a golden has.
function expectServerCreate(body: unknown, model: string) {
  const sent = body as Record<string, unknown>;
  expect(sent.segments).toEqual([]);
  expect(sent).not.toHaveProperty('speakers');
  expect(sent).not.toHaveProperty('language');
  expect(sent).not.toHaveProperty('engine');
  expect(sent.transcribeOn).toEqual({ where: 'server', model });
  const optional = /^\$\.(language|languages|engine|startedFrom|bookmarksMs)\b/;
  const wrong = shapeDiff(sent, golden('recordings/create-request-server.json'));
  expect(wrong.filter((difference) => !optional.test(difference))).toEqual([]);
}

describe('server transcription journey', () => {
  afterEach(() => jest.restoreAllMocks());

  it('turned on, a model picked, recorded and uploaded with no lines: the server finishes and its lines show', async () => {
    const j = await setup();
    const unmount = await turnOnAndPick(j, localName);
    await waitFor(() => expect(j.settings.get().model).toBe(localRef));
    await unmount();

    const row = await record(j);
    expect(row.transcribeOn).toEqual({ where: 'server', model: localRef, modelLabel: localName });
    await settle(j);

    // One create with no lines, the audio sent, and the phone's own engine never ran.
    expect(posts(j, '/api/app/recordings')).toHaveLength(1);
    expectServerCreate(posts(j, '/api/app/recordings')[0]?.body, localRef);
    const done = await j.repo.get(row.id);
    expect(done).toMatchObject({
      stage: 'on_server',
      audioUploaded: true,
      server: { state: 'queued' },
    });
    const id = done!.serverId!;
    expect(j.uploads).toHaveLength(1);
    expect(j.server.audio.get(id)).toEqual(wav);
    expect(j.server.stored(id)).toMatchObject({ run: 'queued', model: localRef });
    expect(j.transcriber.runs).toBe(0);

    currentPage.id = row.id;
    await view(j, <RecordingScreen now={() => new Date(j.clock.now)} />);
    await waitFor(() =>
      expect(screen.getByTestId('status-line')).toHaveTextContent(
        text(`Queued · on your server · ${localName}`),
      ),
    );

    j.server.run(id, 40);
    await phoneChecks(j);
    await waitFor(() =>
      expect(screen.getByTestId('status-line')).toHaveTextContent(
        text(`Transcribing 40% · on your server · ${localName}`),
      ),
    );

    j.server.finish(id, serverLines);
    await phoneChecks(j);

    expect(await j.repo.get(row.id)).toMatchObject({
      stage: 'uploaded',
      language: 'en',
      transcribeOn: { where: 'server' },
      server: { state: 'done' },
    });
    expect(
      (await j.repo.segments(row.id)).map(({ startMs, endMs, text }) => ({ startMs, endMs, text })),
    ).toEqual(serverLines);
    await waitFor(() =>
      expect(screen.getByTestId('segment-0')).toHaveTextContent(text(serverLines[0]!.text)),
    );
    expect(screen.getByTestId('segment-1')).toHaveTextContent(text(serverLines[1]!.text));
    expect(screen.queryByTestId('status-line')).toBeNull();
    // The phone never sent a transcript of its own.
    expect(j.server.requests.filter((r) => r.path.endsWith('/transcript'))).toEqual([]);
    expect(j.transcriber.runs).toBe(0);
  });

  it('a failed run: Try again asks the server once more, and its lines arrive', async () => {
    const j = await setup();
    const closeSettings = await turnOnAndPick(j, null);
    await closeSettings();
    const row = await record(j);
    await settle(j);
    const id = (await j.repo.get(row.id))!.serverId!;

    j.server.fail(id, 'The server could not transcribe this recording. It tried twice.');
    await phoneChecks(j);
    expect(await j.repo.get(row.id)).toMatchObject({
      stage: 'failed',
      error: { stage: 'server' },
      server: { state: 'failed' },
    });

    currentPage.id = row.id;
    await view(j, <RecordingScreen now={() => new Date(j.clock.now)} />);
    const card = await screen.findByTestId('server-failed');
    expect(card).toHaveTextContent(text('It tried twice.'));
    expect(card).toHaveTextContent(text('The audio is still on this phone.'));

    await fireEvent.press(screen.getByTestId('server-failed-tryAgainOnServer'));
    await waitFor(() =>
      expect(posts(j, `/api/app/recordings/${id}/transcription`)).toHaveLength(1),
    );
    // The recording's own model goes: the phone names none and the server keeps what it had.
    expect(posts(j, `/api/app/recordings/${id}/transcription`)[0]?.body).toEqual({ model: null });
    expect(j.server.stored(id)).toMatchObject({ run: 'queued', model: localRef, error: null });
    await waitFor(() => expect(screen.queryByTestId('server-failed')).toBeNull());
    expect(await j.repo.get(row.id)).toMatchObject({
      stage: 'on_server',
      server: { state: 'queued' },
    });

    j.server.finish(id, serverLines);
    await phoneChecks(j);
    expect(await j.repo.get(row.id)).toMatchObject({
      stage: 'uploaded',
      server: { state: 'done' },
    });
    await waitFor(() =>
      expect(screen.getByTestId('segment-0')).toHaveTextContent(text(serverLines[0]!.text)),
    );
    expect(j.server.requests.filter((r) => r.path.endsWith('/transcript'))).toEqual([]);
  });

  it('a failed run: Transcribe on this phone replaces what the server has with the phone transcript', async () => {
    const j = await setup();
    const closeSettings = await turnOnAndPick(j, null);
    await closeSettings();
    const row = await record(j);
    await settle(j);
    const id = (await j.repo.get(row.id))!.serverId!;
    // An earlier run left lines on the server; the one after it failed.
    j.server.fail(id, 'The server could not transcribe this recording.', serverLines);
    await phoneChecks(j);

    currentPage.id = row.id;
    await view(j, <RecordingScreen now={() => new Date(j.clock.now)} />);
    await fireEvent.press(await screen.findByTestId('server-failed-transcribeOnPhone'));
    await waitFor(() => expect(j.transcriber.runs).toBe(1));
    await settle(j);

    // One PUT with the phone's line; the server's job is over and its page says the phone transcribed.
    const puts = j.server.requests.filter(
      (r) => r.method === 'PUT' && r.path === `/api/app/recordings/${id}/transcript`,
    );
    expect(puts).toHaveLength(1);
    expect(
      shapeDiff((puts[0]?.body as { segments: unknown[] }).segments[0], {
        startMs: 0,
        endMs: 0,
        text: '',
      }),
    ).toEqual([]);
    expect(j.server.stored(id)).toMatchObject({
      run: null,
      lines: [{ startMs: 0, endMs: DURATION_MS, text: phoneLine }],
      engine: 'whisper-small',
    });
    expect(posts(j, '/api/app/recordings')).toHaveLength(1);
    const handedBack = await j.repo.get(row.id);
    expect(handedBack).toMatchObject({ stage: 'uploaded', transcriptPending: false });
    expect(handedBack?.transcribeOn).toBeUndefined();
    expect(handedBack?.server).toBeUndefined();
    await waitFor(() => expect(screen.getByTestId('segment-0')).toHaveTextContent(text(phoneLine)));
    expect(screen.queryByTestId('server-failed')).toBeNull();

    // The phone is done with the server: later beats ask it nothing.
    const before = j.server.requests.length;
    await phoneChecks(j);
    await phoneChecks(j);
    expect(j.server.requests.slice(before)).toEqual([]);
    expect(posts(j, `/api/app/recordings/${id}/transcription`)).toEqual([]);
    await expect(j.services.api.getRecording(id)).resolves.toMatchObject({
      transcription: { state: 'none' },
      segments: [{ text: phoneLine }],
    });
  });

  it('a cloud model asks first: declining sends nothing to the provider, agreeing sends the recording with that model', async () => {
    const j = await setup();
    const unmount = await turnOnAndPick(j, 'Whisper');
    // The consent sheet stands between the pick and the setting.
    expect(await screen.findByTestId('cloud-consent-send')).toBeOnTheScreen();
    expect(j.settings.get().model).toBeNull();

    await fireEvent.press(screen.getByTestId('cloud-consent-decline'));
    expect(j.server.requests.filter((r) => r.path.endsWith('/consent'))).toEqual([]);
    expect(j.settings.get().model).toBeNull();
    const declined = await record(j);
    await settle(j);
    expectServerCreate(posts(j, '/api/app/recordings')[0]?.body, localRef);
    expect(j.server.stored((await j.repo.get(declined.id))!.serverId!).model).toBe(localRef);
    expect(j.server.consents.size).toBe(0);

    // Agree: the server saves it for that provider, and only then does the setting change.
    await fireEvent.press(await screen.findByTestId('server-model-row'));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Whisper' }));
    let answer = () => {};
    j.server.consentHeld = new Promise<void>((resolve) => (answer = resolve));
    await fireEvent.press(await screen.findByTestId('cloud-consent-send'));
    const agreements = () =>
      j.server.requests.filter((r) => r.method === 'PUT' && r.path.endsWith('/consent'));
    await waitFor(() => expect(agreements()).toHaveLength(1));
    expect(j.settings.get().model).toBeNull();
    await act(async () => answer());
    await waitFor(() => expect(j.settings.get().model).toBe(cloudRef));
    const agreeRequests = agreements();
    expect(agreeRequests).toHaveLength(1);
    expect(agreeRequests[0]?.body).toEqual({ providerId });
    expect([...j.server.consents]).toEqual([providerId]);
    await unmount();

    const agreed = await record(j);
    await settle(j);
    expectServerCreate(posts(j, '/api/app/recordings')[1]?.body, cloudRef);
    const stored = j.server.stored((await j.repo.get(agreed.id))!.serverId!);
    expect(stored).toMatchObject({ model: cloudRef, note: null });
    expect(await j.repo.get(agreed.id)).toMatchObject({ stage: 'on_server' });
  });

  it('the admin turned the switch off before the create: the server answers 409 and the phone transcribes', async () => {
    const j = await setup();
    const closeSettings = await turnOnAndPick(j, null);
    await closeSettings();
    // The phone still has the options it read while the switch was on.
    expect(j.options.get()?.shown).toBe(true);
    j.server.adminOn = false;

    const row = await record(j);
    expect(row.transcribeOn).toBeDefined();
    await settle(j);

    const creates = posts(j, '/api/app/recordings');
    expect(creates).toHaveLength(2);
    expectServerCreate(creates[0]?.body, localRef);
    const second = creates[1]?.body as Record<string, unknown>;
    expect(second).not.toHaveProperty('transcribeOn');
    expect(
      shapeDiff((second.segments as unknown[])[0], { startMs: 0, endMs: 0, text: '' }),
    ).toEqual([]);
    expect(j.transcriber.runs).toBe(1);

    const done = await j.repo.get(row.id);
    expect(done).toMatchObject({ stage: 'uploaded', language: 'en' });
    expect(done?.transcribeOn).toBeUndefined();
    expect(done?.server).toBeUndefined();
    expect(j.server.stored(done!.serverId!)).toMatchObject({
      run: null,
      lines: [{ text: phoneLine }],
    });
    expect(posts(j, `/api/app/recordings/${done!.serverId}/transcription`)).toEqual([]);
    await expect(j.services.api.getRecording(done!.serverId!)).resolves.toMatchObject({
      transcription: { state: 'none' },
    });
    // Asked again, the server says it is off, so the phone stops offering it.
    await j.options.refresh();
    expect(j.options.get()?.shown).toBe(false);
  });
});
