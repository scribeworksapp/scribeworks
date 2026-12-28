import { createFakeHeadStarts } from '../core/headStart/fakeHeadStarts';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AudioDecoder, PcmChunk } from '../core/audio/AudioDecoder';
import { createFakeLockCard } from '../core/recorder/fakeLockCard';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { createFakeSpeakersApi } from '../core/speakers/fakeSpeakersApi';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import { createFakeModelStore, createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import type { ModelStore } from '../core/transcribe/ModelStore';
import { ApiFailure, type CreateRecordingRequest } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../core/upload/fakeUpload';
import { addLanguage, setLanguageOn } from '../core/languages/list';
import { RecordingScreen } from '../screens/recording/RecordingScreen';
import { createFakeDiarizer } from '../core/speakers/fakeDiarizer';
import { createFakeSpeakerSettings } from '../core/speakers/fakeSpeakerSettings';
import { windowsFourSpeakers } from '../core/speakers/windows.fixture';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';
import { createFakeAudioDecoder } from '../core/audio/fakeAudioDecoder';
import { createDiarizeStage } from '../speakers/diarizeStage';
import { createSherpaDecoder } from '../speech/createSherpaDecoder';
import { speech } from '../speech/test-support/synthetic';
import { createNativeMicSource } from '../sources/mic/nativeMicSource';
import { defaultSpansOf } from '../sources/mic/defaultSpans';
import { createSherpaTranscriber } from '../transcribe/sherpaTranscriber';
import { createTranscribeStage } from '../transcribe/transcribeStage';
import { createUploadStage } from '../upload/uploadStage';
import { ServicesProvider } from './ServicesProvider';
import { createPipeline } from './pipeline';
import { ToastProvider } from '../theme/Toast';
import { withSessionAuth } from '../testing/withSessionAuth';
import { openMenu } from '../test-support/recordingPage';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../test-support/expoRouterStack').Stack,
}));

type Stt = { createSTT: jest.Mock };
const stt = jest.requireMock('react-native-sherpa-onnx/stt') as Stt;

const T0 = Date.UTC(2026, 11, 5, 0, 15, 0);
const CHANGE_MS = (12 * 60 + 47) * 1000; // Thai goes off at 12:47
const DURATION_MS = 13 * 60 * 1000 + 40_000;

// Three spoken phrases in 13 minutes 40 seconds of silence. Each has its own loudness, which is how the fake engine
// knows which phrase it was handed. Phrase 3 comes after the change and is Thai when nobody says what to listen for.
const phrases = [
  { atMs: 1000, amplitude: 0.2, heard: 'th', th: 'สวัสดีทุกคน.', en: 'Hello everyone.' },
  { atMs: 6000, amplitude: 0.3, heard: 'en', th: 'เริ่มกันเลย.', en: 'Let us start.' },
  { atMs: 770_000, amplitude: 0.4, heard: 'th', th: 'กลับมาที่แผน.', en: 'Back to the plan.' },
];

// The audio edge: 16 kHz PCM, one second at a time, from the script above.
const scriptedAudio: AudioDecoder = {
  decode: async function* (_uri, { fromMs }): AsyncGenerator<PcmChunk> {
    const silence = new Float32Array(16_000);
    for (let ms = Math.floor(fromMs / 1000) * 1000; ms < DURATION_MS; ms += 1000) {
      const phrase = phrases.find((p) => ms >= p.atMs && ms < p.atMs + 2000);
      yield { startMs: ms, samples: phrase ? speech(1000, phrase.amplitude) : silence };
    }
  },
};

// The native engine: Whisper that hears the language it is told, else the one in the script. It answers with three
// tokens, far under the engine's cap for a two second phrase, so no phrase is ever decoded a third time.
function installEngine() {
  const decodes: { phrase: number; hint: string }[] = [];
  const hints: string[] = [];
  stt.createSTT.mockImplementation(async () => {
    let hint = '';
    return {
      setConfig: async ({ whisperLanguage }: { whisperLanguage: string }) => {
        hint = whisperLanguage;
        hints.push(hint);
      },
      transcribeSamples: async (samples: number[]) => {
        const peak = samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
        const phrase = phrases.findIndex(
          (p) => Math.round(p.amplitude * 10) === Math.round(peak * 10),
        );
        const lang = hint || phrases[phrase]!.heard;
        decodes.push({ phrase, hint });
        const text = lang === 'th' ? phrases[phrase]!.th : phrases[phrase]!.en;
        return { text, lang, tokens: ['a', 'b', 'c'], timestamps: [] };
      },
      destroy: async () => undefined,
    };
  });
  return { decodes, hints };
}

const files = {
  encoder: '/m/w/encoder.onnx',
  decoder: '/m/w/decoder.onnx',
  tokens: '/m/w/tokens.txt',
};

async function setup() {
  const engine = installEngine();
  const repo = createMemoryRepo({ now: () => '2026-12-05T00:00:00Z' });
  const fakeModels = createFakeModelStore();
  const models: ModelStore = {
    ...fakeModels,
    ensure: async (id) => ({ id, engine: 'whisper', files }),
  };
  const api = createFakeRecordingsApi();
  const gate = { hold: null as Promise<void> | null };
  const sent: string[] = [];
  const gatedApi = {
    ...api,
    createRecording: async (request: CreateRecordingRequest) => {
      sent.push('POST');
      await gate.hold;
      return api.createRecording(request);
    },
    replaceTranscript: async (...args: Parameters<typeof api.replaceTranscript>) => {
      sent.push('PUT');
      return api.replaceTranscript(...args);
    },
  };
  const windows = createMemoryWindowStore();
  const power = createFakePowerPolicy();
  const thermal = createFakeThermal();
  const stages = [
    // Speakers are not found on this phone, so the row goes straight on to transcription.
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
      windows,
      headStarts: createFakeHeadStarts(),
      transcriber: createSherpaTranscriber({
        createDecoder: (model) => createSherpaDecoder(model),
      }),
      decoder: scriptedAudio,
      models,
      power,
      thermal,
    }),
    createUploadStage({
      api: gatedApi,
      settings: createFakeUploadSettings(),
      phoneName: 'Pixel 9',
      networkAllowed: async () => true,
      sleep: async () => undefined,
      random: () => 1,
      removeFile: async () => undefined,
      windows,
      now: () => '2026-12-05T01:00:00Z',
    }),
  ];
  const pipeline = createPipeline({ repo, stages });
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
  return { engine, repo, models, api, gatedApi, gate, sent, pipeline, lockCard, mic, windows };
}

// Add Thai, English and German in the list, record, turn Thai off at 12:47 and stop.
async function recordIt(s: Awaited<ReturnType<typeof setup>>) {
  let list = s.models.languages();
  for (const code of ['en', 'th', 'de']) list = setLanguageOn(addLanguage(list, code), code, true);
  await s.models.setLanguages(list);
  await s.mic.start();
  s.lockCard.advance(CHANGE_MS);
  s.mic.setLanguages(['en', 'de']);
  s.lockCard.advance(DURATION_MS - CHANGE_MS);
  return s.mic.stop();
}

async function showPage(s: Awaited<ReturnType<typeof setup>>) {
  const speakers = createFakeSpeakersApi();
  speakers.failWith('get', new ApiFailure('offline'));
  await render(
    <ToastProvider>
      <ServicesProvider
        overrides={withSessionAuth(createFakeSessionStore(), {
          repo: s.repo,
          pipeline: s.pipeline,
          models: s.models,
          api: s.gatedApi,
          speakers,
          speakerWindows: s.windows,
          uploadSettings: createFakeUploadSettings(),
        })}
      >
        <RecordingScreen now={() => new Date(2026, 11, 5, 12, 0)} />
      </ServicesProvider>
    </ToastProvider>,
  );
}

// The sheet's chips are the labels with a checked state; the line tag of a Thai line has the same label.
const chip = (name: string) =>
  screen
    .getAllByLabelText(name)
    .find((node) => node.props.accessibilityState?.checked !== undefined)!;

async function transcribeAgainAsThaiOnly() {
  await openMenu('Transcribe again');
  await fireEvent.press(await screen.findByLabelText('The same for the whole recording'));
  await screen.findByTestId('transcribe-again-go');
  for (const name of ['English', 'German']) {
    if (chip(name).props.accessibilityState.checked) await fireEvent.press(chip(name));
  }
  expect(chip('Thai').props.accessibilityState.checked).toBe(true);
  await fireEvent.press(screen.getByTestId('transcribe-again-go'));
}

// Each test decodes 13 minutes 40 seconds of audio, twice: 7 s on a 16-core laptop, over the 15 s default on a busy
// 4-vCPU runner.
jest.setTimeout(60_000);

describe('languages journey', () => {
  it('records in three languages, drops Thai at 12:47, uploads, then transcribes again as Thai only', async () => {
    const s = await setup();
    const row = await recordIt(s);
    expect(row.languages).toEqual([
      { fromMs: 0, codes: ['en', 'th', 'de'] },
      { fromMs: CHANGE_MS, codes: ['en', 'de'] },
    ]);

    await s.pipeline.idle();

    // The engine: phrase 3 was heard as Thai, which is off by then, so it was decoded again as English; nothing else
    // was decoded twice and no phrase came near the token cap.
    expect(s.engine.decodes).toEqual([
      { phrase: 0, hint: '' },
      { phrase: 1, hint: '' },
      { phrase: 2, hint: '' },
      { phrase: 2, hint: 'en' },
    ]);
    expect(s.engine.hints).toEqual(['en']);

    const done = await s.repo.get('rec-1');
    expect(done).toMatchObject({
      stage: 'uploaded',
      serverId: 'server-1',
      engine: expect.any(String),
    });
    const lines = await s.repo.segments('rec-1');
    expect(lines.map((l) => [l.text, l.language])).toEqual([
      ['สวัสดีทุกคน.', 'th'],
      ['Let us start.', 'en'],
      ['Back to the plan.', 'en'],
    ]);

    // The upload body carries both spans and every line's language.
    expect(s.api.created).toHaveLength(1);
    const body = s.api.created[0]!;
    expect(body.languages).toEqual(row.languages);
    expect(body.segments.map((l) => l.language)).toEqual(['th', 'en', 'en']);
    expect(body.language).toBe(done!.language);
    expect(s.api.replacedTranscripts).toHaveLength(0);

    // The page shows the tag of the Thai line and names both languages.
    await showPage(s);
    expect(await screen.findByTestId('segment-0')).toHaveTextContent(/สวัสดีทุกคน/);
    expect(await screen.findAllByText('TH')).toHaveLength(1);
    expect(screen.getByTestId('recording-meta-languages')).toHaveTextContent('· English, Thai');

    // Transcribe again as Thai only, through the real sheet: one PUT with the new lines.
    await transcribeAgainAsThaiOnly();
    await waitFor(() => expect(s.api.replacedTranscripts).toHaveLength(1));
    await s.pipeline.idle();
    expect(s.api.created).toHaveLength(1);
    const put = s.api.replacedTranscripts[0]!;
    expect(put.serverId).toBe('server-1');
    expect(put.body.languages).toEqual([{ fromMs: 0, codes: ['th'] }]);
    expect(put.body.segments.map((l) => [l.text, l.language])).toEqual([
      ['สวัสดีทุกคน.', 'th'],
      ['เริ่มกันเลย.', 'th'],
      ['กลับมาที่แผน.', 'th'],
    ]);
    expect(put.body.language).toBe('th');
    expect(await s.repo.get('rec-1')).toMatchObject({
      stage: 'uploaded',
      transcriptPending: false,
      languages: [{ fromMs: 0, codes: ['th'] }],
    });
    await waitFor(() => expect(screen.getByTestId('segment-1')).toHaveTextContent(/เริ่มกันเลย/));
    expect(screen.getByTestId('segment-2')).toHaveTextContent(/กลับมาที่แผน/);
    expect(screen.queryByText('TH')).toBeNull();
  });

  it('Transcribe again pressed while the first upload is still going out ends with one POST and then one PUT', async () => {
    const s = await setup();
    let release!: () => void;
    s.gate.hold = new Promise<void>((resolve) => (release = resolve));
    await recordIt(s);
    await waitFor(() => expect(s.sent).toEqual(['POST']));
    expect((await s.repo.get('rec-1'))?.stage).toBe('uploading');

    await showPage(s);
    await screen.findByTestId('segment-2');
    await openMenu('Transcribe again');
    await fireEvent.press(await screen.findByTestId('transcribe-again-go'));
    await waitFor(async () => expect((await s.repo.get('rec-1'))?.stage).toBe('queued'));

    await act(async () => release());
    await s.pipeline.idle();
    await waitFor(() => expect(s.sent).toEqual(['POST', 'PUT']));
    expect(s.api.created).toHaveLength(1);
    expect(s.api.replacedTranscripts).toHaveLength(1);
    expect(await s.repo.get('rec-1')).toMatchObject({
      stage: 'uploaded',
      transcriptPending: false,
    });
  });
});
