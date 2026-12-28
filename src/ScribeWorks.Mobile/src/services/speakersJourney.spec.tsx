import { createFakeHeadStarts } from '../core/headStart/fakeHeadStarts';
import { createFakeAudioDecoder } from '../core/audio/fakeAudioDecoder';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { Segment } from '../core/recordings/types';
import { createFakeDiarizer, type FakeDiarizer } from '../core/speakers/fakeDiarizer';
import { createFakeSpeakerSettings } from '../core/speakers/fakeSpeakerSettings';
import { createFakeSpeakersApi } from '../core/speakers/fakeSpeakersApi';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import type { SpeakerEngine } from '../core/speakers/SpeakerEngine';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import { cutAtTurns, speakerOf } from '../core/speakers/turnCut';
import { windowsFourSpeakers } from '../core/speakers/windows.fixture';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import { createFakeModelStore, createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import type { Transcriber } from '../core/transcribe/Transcriber';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../core/upload/fakeUpload';
import { createDiarizeStage } from '../speakers/diarizeStage';
import { createSpeakerRerun } from '../speakers/speakerRerun';
import { createTranscribeStage } from '../transcribe/transcribeStage';
import { golden, shapeDiff } from '../upload/goldenShape';
import { createUploadStage } from '../upload/uploadStage';
import { createPipeline } from './pipeline';
import { EMBEDDING_MODEL_SHA } from '../core/voice/embeddingModel';
import { ownerPrint } from '../speakers/ownerPrint.fixture';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';

const MIN = 60_000;
const NOW = '2026-12-06T00:00:00Z';

// The native edge of transcription: one scripted phrase per minute. Like the sherpa transcriber, it cuts each phrase at
// the row's speaker turns and gives every piece the speaker of the turns it overlaps, so the real core does the work.
function minuteTranscriber(): Transcriber {
  return {
    transcribe: async (rec, { turns, fromMs, onSegment, onProgress }) => {
      const minutes = Math.ceil(rec.durationMs / MIN);
      for (let i = Math.floor(fromMs / MIN); i < minutes; i++) {
        const phrase = { startMs: i * MIN, endMs: (i + 1) * MIN };
        const pieces = turns ? cutAtTurns(phrase, turns) : [phrase];
        for (const [k, piece] of pieces.entries()) {
          const segment: Segment = { ...piece, text: `line ${i}.${k}` };
          if (turns) segment.speaker = speakerOf(piece.startMs, piece.endMs, turns);
          onSegment(segment);
        }
        onProgress((i + 1) / minutes);
      }
      return {
        language: 'en',
        engine: 'whisper-small',
        words: minutes * 2,
        decodeMs: 0,
        vocabularyHints: false,
      };
    },
  };
}

function setup(
  options: {
    diarizer?: FakeDiarizer;
    onPhone?: boolean;
    windows?: SpeakerWindowStore;
    wrapRepo?: (repo: RecordingsRepo) => RecordingsRepo;
    withOwner?: boolean;
  } = {},
) {
  const repo = createMemoryRepo({ now: () => NOW });
  const diarizer = options.diarizer ?? createFakeDiarizer(windowsFourSpeakers);
  const engine: SpeakerEngine = {
    diarizer,
    embedder: () => ({ available: async () => true, embed: async () => new Float32Array(4) }),
  };
  const windows = options.windows ?? createMemoryWindowStore();
  const power = createFakePowerPolicy();
  const thermal = createFakeThermal();
  const decoder = createFakeAudioDecoder();
  const api = createFakeRecordingsApi();
  const speakersApi = createFakeSpeakersApi();
  const stagesRepo = options.wrapRepo ? options.wrapRepo(repo) : repo;
  const stages = [
    createDiarizeStage({
      headStarts: createFakeHeadStarts(),
      repo: stagesRepo,
      decoder,
      engine,
      windows,
      speakerModels: createFakeModelStore(),
      speakerSettings: createFakeSpeakerSettings({ onPhone: options.onPhone ?? true }),
      power,
      thermal,
      voicePrints: createFakeVoicePrintStore(options.withOwner ? ownerPrint() : null),
      deviceRamBytes: null,
    }),
    createTranscribeStage({
      windows,
      headStarts: createFakeHeadStarts(),
      transcriber: minuteTranscriber(),
      decoder,
      models: createFakeModelStore(),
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
  ];
  const pipeline = createPipeline({ repo, stages });
  const rerun = createSpeakerRerun({
    repo,
    windows,
    api,
    speakers: speakersApi,
    voicePrints: createFakeVoicePrintStore(options.withOwner ? ownerPrint() : null),
    phoneName: 'Pixel 9',
  });
  return { repo, diarizer, windows, api, pipeline, rerun };
}

// A 25 minute lock-screen recording, as the golden's row has it.
async function addRecording(repo: RecordingsRepo) {
  const { recording } = await repo.add({
    sourceKind: 'plaud',
    sourceName: 'Plaud NotePin',
    externalId: 'plaud-1764893700',
    title: 'Plaud · 5 Dec 07:15',
    recordedAt: '2026-12-05T07:15:00+07:00',
    durationMs: 25 * MIN,
    audioUri: 'file:///a.m4a',
    mimeType: 'audio/mp4',
    stage: 'queued',
    bookmarksMs: [4200, 17500],
    startedFrom: 'lockScreen',
  });
  return recording.id;
}

describe('speakers journey', () => {
  it('happy path: 3 windows, 4 speakers, uploaded with the block, People 3 pushes C6', async () => {
    const { repo, diarizer, api, pipeline, rerun } = setup({ withOwner: true });
    const id = await addRecording(repo);

    pipeline.kick();
    await pipeline.idle();

    expect(diarizer.called).toEqual([0, 1, 2]);
    const row = await repo.get(id);
    expect(row).toMatchObject({
      stage: 'uploaded',
      speakers: { state: 'done', where: 'phone', count: 4, engine: 'pyannote-segmentation-3.0' },
    });
    const segments = await repo.segments(id);
    expect(segments.length).toBeGreaterThanOrEqual(25);
    expect(
      segments.every((s) => typeof s.speaker === 'number' && s.speaker >= 1 && s.speaker <= 4),
    ).toBe(true);
    expect(new Set(segments.map((s) => s.speaker))).toEqual(new Set([1, 2, 3, 4]));

    expect(api.created).toHaveLength(1);
    const body = api.created[0];
    // The spans are K6's, checked against their own golden; this golden is C5's.
    // The transcription details (D32) are SCR-1425's C2, checked against create-request.json in contracts.test.ts.
    const { languages, transcription, ...withoutLanguages } = body ?? {};
    expect(languages).toEqual([{ fromMs: 0, codes: expect.any(Array) }]);
    expect(transcription).toMatchObject({ heatPauses: 0, batteryPauses: 0 });
    expect(shapeDiff(withoutLanguages, golden('recordings/create-request-speakers.json'))).toEqual(
      [],
    );
    expect(body?.speakers?.count).toBe(4);
    expect(body?.speakers?.expected).toBeNull();
    expect(body?.speakers?.owner).toMatchObject({ number: 1, modelSha: EMBEDDING_MODEL_SHA });
    expect(body?.segments).toHaveLength(segments.length);
    expect(body?.segments.every((s) => 'speaker' in s && s.speaker !== null)).toBe(true);
    expect(body?.phoneName).toBe('Pixel 9');

    await rerun.rerun(id, 3);
    expect(api.phoneSpeakers).toHaveLength(1);
    const put = api.phoneSpeakers[0];
    expect(put?.serverId).toBe('server-1');
    expect(shapeDiff(put?.body, golden('speakers/phone-speakers-request.json'))).toEqual([]);
    expect(put?.body.speakers.expected).toBe(3);
    expect(put?.body.speakers.count).toBe(3);
    expect(put?.body.speakers.owner).toMatchObject({ number: 1, modelSha: EMBEDDING_MODEL_SHA });
    expect(put?.body.segments).toHaveLength(segments.length);
    expect(put?.body.segments.every((n) => n !== null && n >= 1 && n <= 3)).toBe(true);
    expect(diarizer.calls).toBe(3);
    expect((await repo.get(id))?.speakers).toMatchObject({ expected: 3, count: 3, where: 'phone' });
  });

  it('two failures hand over to the server', async () => {
    const diarizer = createFakeDiarizer(windowsFourSpeakers, { failOnTries: [1, 2] });
    const { repo, api, pipeline } = setup({ diarizer });
    const id = await addRecording(repo);

    pipeline.kick();
    await pipeline.idle();

    const row = await repo.get(id);
    expect(row).toMatchObject({
      stage: 'uploaded',
      speakers: { state: 'failed', tries: 2, where: 'server' },
    });
    expect((await repo.segments(id)).every((s) => s.speaker === undefined)).toBe(true);
    expect(api.created).toHaveLength(1);
    expect(api.created[0]).not.toHaveProperty('speakers');
    expect(api.created[0]?.segments.every((s) => !('speaker' in s))).toBe(true);
  });

  it('setting off: no diarization and no block', async () => {
    const { repo, diarizer, api, pipeline } = setup({ onPhone: false });
    const id = await addRecording(repo);

    pipeline.kick();
    await pipeline.idle();

    expect(diarizer.calls).toBe(0);
    expect((await repo.get(id))?.speakers).toMatchObject({
      state: 'skipped',
      where: 'server',
      reason: 'off',
    });
    expect(api.created).toHaveLength(1);
    expect(api.created[0]).not.toHaveProperty('speakers');
    expect(api.created[0]?.segments.every((s) => !('speaker' in s))).toBe(true);
  });

  it('stopped mid-run resumes at the first unsaved window', async () => {
    const memory = createMemoryWindowStore();
    let stopped: Promise<void> | null = null;
    let pipelineRef: ReturnType<typeof createPipeline> | null = null;
    // The stop lands right after window 0 is saved.
    const windows: SpeakerWindowStore = {
      ...memory,
      append: async (id, window) => {
        await memory.append(id, window);
        if (window.index === 0 && pipelineRef && !stopped) stopped = pipelineRef.stop();
      },
    };
    const ctx = setup({ windows });
    pipelineRef = ctx.pipeline;
    const id = await addRecording(ctx.repo);

    ctx.pipeline.kick();
    await ctx.pipeline.idle();
    await stopped;

    expect(ctx.diarizer.called).toEqual([0]);
    expect((await memory.load(id)).map((w) => w.index)).toEqual([0]);
    expect((await ctx.repo.get(id))?.speakers).toMatchObject({ state: 'pending', tries: 0 });
    expect(ctx.api.created).toHaveLength(0);

    ctx.pipeline.setActive(true);
    await ctx.pipeline.resume();
    await ctx.pipeline.idle();

    expect(ctx.diarizer.called.slice(1)).toEqual([1, 2]);
    expect(await ctx.repo.get(id)).toMatchObject({
      stage: 'uploaded',
      speakers: { state: 'done', count: 4 },
    });
    expect(ctx.api.created[0]?.speakers?.count).toBe(4);
  });

  it('C6 push fails: the re-run keeps the local result and rejects; Try again sends it', async () => {
    const { repo, api, pipeline, rerun } = setup();
    const id = await addRecording(repo);
    pipeline.kick();
    await pipeline.idle();

    api.failPhoneSpeakersOnce = new ApiFailure('offline', 0, 'offline');
    await expect(rerun.rerun(id, 3)).rejects.toBeInstanceOf(ApiFailure);

    expect((await repo.get(id))?.speakers).toMatchObject({ expected: 3, count: 3 });
    expect((await repo.turns(id)).every((t) => t.speaker <= 3)).toBe(true);
    expect((await repo.segments(id)).every((s) => (s.speaker ?? 0) <= 3)).toBe(true);
    expect(api.phoneSpeakers).toHaveLength(1);

    await rerun.rerun(id, 3);

    expect(api.phoneSpeakers).toHaveLength(2);
    expect(api.phoneSpeakers[1]?.body).toEqual(api.phoneSpeakers[0]?.body);
    expect(api.phoneSpeakers[1]?.serverId).toBe('server-1');
  });
});
