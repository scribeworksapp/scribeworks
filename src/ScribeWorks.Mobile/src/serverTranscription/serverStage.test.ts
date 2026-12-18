import { describe, expect, it } from 'vitest';
import type { StageContext } from '../core/pipeline/Pipeline';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { LocalRecording } from '../core/recordings/types';
import {
  ApiFailure,
  type RecordingsApi,
  type ServerRecordingPage,
  type ServerTranscriptionStatus,
} from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../core/upload/fakeUpload';
import {
  AUDIO_GRACE_MS,
  OFFLINE_RECHECK_MS,
  WAITING_RECHECK_MS,
  WORKING_RECHECK_MS,
  createServerStage,
} from './serverStage';

const NOW = Date.parse('2026-12-18T10:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

const status = (patch: Partial<ServerTranscriptionStatus>): ServerTranscriptionStatus => ({
  state: 'queued',
  progressPct: null,
  queuePosition: null,
  statusLabel: null,
  errorLabel: null,
  modelLabel: null,
  whereLabel: null,
  modelNote: null,
  canRetry: false,
  ...patch,
});

async function pageTemplate(): Promise<ServerRecordingPage> {
  const api = createFakeRecordingsApi();
  return api.getRecording((await api.listShared()).rows[0].id);
}

async function setup(
  options: {
    uploadedAt?: string;
    audioUri?: string | null;
    keepAudioDays?: number;
  } = {},
) {
  const repo: RecordingsRepo = createMemoryRepo();
  const { recording } = await repo.add({
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    externalId: 'e1',
    title: 'T',
    recordedAt: '2026-12-18T07:00:00+07:00',
    durationMs: 5000,
    audioUri: options.audioUri === undefined ? 'file:///a.m4a' : options.audioUri,
    mimeType: 'audio/mp4',
    stage: 'on_server',
    transcribeOn: { where: 'server', model: 'local/whisper', modelLabel: 'Whisper' },
  });
  await repo.update(recording.id, {
    serverId: 'srv-1',
    audioUploaded: true,
    uploadedAt: options.uploadedAt ?? new Date(NOW - 10 * 60_000).toISOString(),
    server: { state: 'queued', progressPct: null },
  });
  const base = createFakeRecordingsApi();
  const template = await pageTemplate();
  let answer: ServerTranscriptionStatus | ApiFailure = status({});
  let page: Partial<ServerRecordingPage> = {};
  let reads = 0;
  const api: RecordingsApi = {
    ...base,
    getRecording: async () => {
      reads++;
      if (answer instanceof ApiFailure) throw answer;
      return { ...template, segments: [], words: 0, ...page, transcription: answer };
    },
  };
  const settings = createFakeUploadSettings();
  await settings.set({ keepAudioDays: options.keepAudioDays ?? 30 });
  const removed: string[] = [];
  let clock = NOW;
  const stage = createServerStage({
    repo,
    recordingsApi: api,
    uploadSettings: settings,
    removeFile: async (uri) => void removed.push(uri),
    now: () => clock,
  });
  const ctx: StageContext = {
    repo,
    signal: new AbortController().signal,
    onProgress: () => {},
  };
  const row = async () => (await repo.get(recording.id)) as LocalRecording;
  return {
    repo,
    id: recording.id,
    stage,
    row,
    removed,
    reads: () => reads,
    reply: (
      next: ServerTranscriptionStatus | ApiFailure,
      more: Partial<ServerRecordingPage> = {},
    ) => {
      answer = next;
      page = more;
    },
    run: async () => stage.run(await row(), ctx),
    runWith: async (c: StageContext) => stage.run(await row(), c),
    tick: (ms: number) => (clock += ms),
    ctx,
  };
}

const lines = [
  { index: 0, startMs: 0, endMs: 1500, timeLabel: '00:00:00', text: 'Hello.', speakerId: null },
  { index: 1, startMs: 1500, endMs: 3000, timeLabel: '00:00:01', text: 'World.', speakerId: null },
];

describe('serverStage accepts', () => {
  it('accepts an on_server row only once its checkAfter has passed', async () => {
    const t = await setup();
    expect(t.stage.accepts(await t.row())).toBe(true);
    await t.repo.update(t.id, {
      server: { state: 'queued', progressPct: null, checkAfter: NOW + 1 },
    });
    expect(t.stage.accepts(await t.row())).toBe(false);
    await t.repo.update(t.id, { stage: 'uploaded' });
    expect(t.stage.accepts(await t.row())).toBe(false);
  });
});

describe('serverStage while the server works', () => {
  it('running: stores the percent and asks again in 5 s', async () => {
    const t = await setup();
    t.reply(status({ state: 'running', progressPct: 42, modelLabel: 'Whisper' }));

    await t.run();

    const row = await t.row();
    expect(row.stage).toBe('on_server');
    expect(row.server).toEqual({
      state: 'running',
      progressPct: 42,
      modelLabel: 'Whisper',
      checkAfter: NOW + WORKING_RECHECK_MS,
    });
  });

  it('queued: shows queued with no percent and asks again in 5 s', async () => {
    const t = await setup();
    t.reply(status({ state: 'queued', progressPct: 90 }));

    await t.run();

    expect((await t.row()).server).toMatchObject({
      state: 'queued',
      progressPct: null,
      checkAfter: NOW + WORKING_RECHECK_MS,
    });
  });
});

describe('serverStage done', () => {
  it('stores the lines, words, language and engine, goes to uploaded, and keeps the server id', async () => {
    const t = await setup();
    t.reply(status({ state: 'done', modelLabel: 'Whisper' }), {
      segments: lines,
      words: 2,
      language: 'en',
      engine: 'whisper',
    });

    await t.run();

    const row = await t.row();
    expect(row).toMatchObject({
      stage: 'uploaded',
      words: 2,
      language: 'en',
      engine: 'whisper',
      serverId: 'srv-1',
      server: { state: 'done', progressPct: 100, modelLabel: 'Whisper' },
    });
    expect(await t.repo.segments(t.id)).toEqual([
      { startMs: 0, endMs: 1500, text: 'Hello.' },
      { startMs: 1500, endMs: 3000, text: 'World.' },
    ]);
  });

  it('an empty transcript with state done is a finished recording with no speech', async () => {
    const t = await setup();
    t.reply(status({ state: 'done' }), {
      segments: [],
      words: 0,
      language: 'en',
      engine: 'whisper',
    });

    await t.run();

    expect(await t.row()).toMatchObject({ stage: 'uploaded', words: 0 });
    expect(await t.repo.segments(t.id)).toEqual([]);
  });

  it('lines on the page do not end the wait while the state says running', async () => {
    const t = await setup();
    t.reply(status({ state: 'running', progressPct: 10 }), { segments: lines, words: 2 });

    await t.run();

    expect((await t.row()).stage).toBe('on_server');
    expect(await t.repo.segments(t.id)).toEqual([]);
  });

  it('keep audio: removes an old file after the lines are stored, and never before', async () => {
    const t = await setup({ uploadedAt: new Date(NOW - 31 * DAY).toISOString() });
    t.reply(status({ state: 'done' }), { segments: lines, words: 2 });
    const order: string[] = [];
    const original = t.repo.update.bind(t.repo);
    t.repo.update = async (id, patch) => {
      order.push(patch.stage ?? (patch.audioUri === null ? 'audio-gone' : 'other'));
      return original(id, patch);
    };

    await t.run();

    expect(t.removed).toEqual(['file:///a.m4a']);
    expect((await t.row()).audioUri).toBeNull();
    expect(order.indexOf('uploaded')).toBeLessThan(order.indexOf('audio-gone'));
  });

  it('keep audio: a young file stays, and so does any file when the setting is 0', async () => {
    const young = await setup();
    young.reply(status({ state: 'done' }), { segments: lines });
    await young.run();
    expect(young.removed).toEqual([]);
    expect((await young.row()).audioUri).toBe('file:///a.m4a');

    const forever = await setup({
      keepAudioDays: 0,
      uploadedAt: new Date(NOW - 90 * DAY).toISOString(),
    });
    forever.reply(status({ state: 'done' }), { segments: lines });
    await forever.run();
    expect(forever.removed).toEqual([]);
  });

  it('keep audio: a file that will not go leaves the finished row alone', async () => {
    const t = await setup({ uploadedAt: new Date(NOW - 31 * DAY).toISOString() });
    t.reply(status({ state: 'done' }), { segments: lines });
    const failing = createServerStage({
      repo: t.repo,
      recordingsApi: {
        ...createFakeRecordingsApi(),
        getRecording: async () => ({
          ...(await pageTemplate()),
          segments: lines,
          transcription: status({ state: 'done' }),
        }),
      },
      uploadSettings: createFakeUploadSettings(),
      removeFile: async () => {
        throw new Error('disk');
      },
      now: () => NOW,
    });

    await failing.run(await t.row(), t.ctx);

    expect((await t.row()).stage).toBe('uploaded');
  });

  it('the app dying after the lines are stored but before the row moves leaves it on_server, and the next run takes them again', async () => {
    const t = await setup();
    t.reply(status({ state: 'done' }), { segments: lines, words: 2 });
    const original = t.repo.update.bind(t.repo);
    let dying = true;
    t.repo.update = async (id, patch) => {
      if (dying && patch.stage === 'uploaded') throw new Error('app died');
      return original(id, patch);
    };

    await expect(t.run()).rejects.toThrow('app died');
    expect((await t.row()).stage).toBe('on_server');
    expect((await t.repo.segments(t.id)).length).toBe(2);

    dying = false;
    await t.run();

    expect((await t.row()).stage).toBe('uploaded');
    expect((await t.repo.segments(t.id)).length).toBe(2);
  });

  it('the app dying before the lines are stored leaves no half row: never uploaded without its lines', async () => {
    const t = await setup();
    t.reply(status({ state: 'done' }), { segments: lines, words: 2 });
    const original = t.repo.appendSegments.bind(t.repo);
    t.repo.appendSegments = async () => {
      throw new Error('app died');
    };

    await expect(t.run()).rejects.toThrow('app died');
    expect((await t.row()).stage).toBe('on_server');

    t.repo.appendSegments = original;
    await t.run();
    expect((await t.row()).stage).toBe('uploaded');
    expect((await t.repo.segments(t.id)).length).toBe(2);
  });
});

describe('serverStage when the person acts during the read', () => {
  it('writes nothing when the row left on_server while the answer was in flight', async () => {
    const t = await setup();
    const rec = await t.row();
    // Transcribe on this phone: queued, transcribeOn cleared, lines none.
    const base = createFakeRecordingsApi();
    const template = await pageTemplate();
    const stage = createServerStage({
      repo: t.repo,
      recordingsApi: {
        ...base,
        getRecording: async () => {
          await t.repo.update(t.id, {
            stage: 'queued',
            transcribeOn: undefined,
            server: undefined,
          });
          return {
            ...template,
            segments: lines,
            words: 2,
            transcription: status({ state: 'done' }),
          };
        },
      },
      uploadSettings: createFakeUploadSettings(),
      removeFile: async () => undefined,
      now: () => NOW,
    });

    await stage.run(rec, t.ctx);

    const row = await t.row();
    expect(row.stage).toBe('queued');
    expect(row.transcribeOn).toBeUndefined();
    expect(row.words).toBeUndefined();
    expect(await t.repo.segments(t.id)).toEqual([]);
  });

  it('writes nothing for a failed answer or a 404 when the row already left', async () => {
    for (const answer of [
      status({ state: 'failed', errorLabel: 'No.' }),
      new ApiFailure('client', 404),
      new ApiFailure('offline'),
    ]) {
      const t = await setup();
      const base = createFakeRecordingsApi();
      const template = await pageTemplate();
      const stage = createServerStage({
        repo: t.repo,
        recordingsApi: {
          ...base,
          getRecording: async () => {
            await t.repo.update(t.id, {
              stage: 'queued',
              transcribeOn: undefined,
              server: undefined,
            });
            if (answer instanceof ApiFailure) throw answer;
            return { ...template, transcription: answer };
          },
        },
        uploadSettings: createFakeUploadSettings(),
        removeFile: async () => undefined,
        now: () => NOW,
      });

      await stage.run(await t.row(), t.ctx);

      expect(await t.row()).toMatchObject({ stage: 'queued' });
      expect((await t.row()).error).toBeUndefined();
    }
  });
});

describe('serverStage failed and gone', () => {
  it('failed: the row fails with the server label, stage server', async () => {
    const t = await setup();
    t.reply(status({ state: 'failed', errorLabel: 'The model ran out of memory.' }));

    await t.run();

    expect(await t.row()).toMatchObject({
      stage: 'failed',
      error: { stage: 'server', message: 'The model ran out of memory.' },
      server: { state: 'failed', errorLabel: 'The model ran out of memory.' },
    });
  });

  it('failed without a label still says something plain', async () => {
    const t = await setup();
    t.reply(status({ state: 'failed' }));

    await t.run();

    expect((await t.row()).error).toEqual({
      stage: 'server',
      message: 'The server could not transcribe this recording.',
    });
  });

  it('404: the recording was deleted on the web, so the row fails with a clear message', async () => {
    const t = await setup();
    t.reply(new ApiFailure('client', 404));

    await t.run();

    const row = await t.row();
    expect(row.stage).toBe('failed');
    expect(row.error).toEqual({
      stage: 'server',
      message: 'This recording was deleted on the server, so there are no lines to wait for.',
    });
  });
});

describe('serverStage when the server cannot be reached', () => {
  it.each([
    ['offline', new ApiFailure('offline')],
    ['a 500', new ApiFailure('server', 500)],
    ['a 401', new ApiFailure('unauthorized', 401)],
    ['a refused account', new ApiFailure('rejected', 403)],
  ])('%s keeps the row and asks again later', async (_name, failure) => {
    const t = await setup();
    t.reply(failure);

    await t.run();

    const row = await t.row();
    expect(row.stage).toBe('on_server');
    expect(row.error).toBeUndefined();
    expect(row.server?.checkAfter).toBe(NOW + OFFLINE_RECHECK_MS);
  });

  it('an unknown state keeps the row and asks again in a minute', async () => {
    const t = await setup();
    t.reply(status({ state: 'something_new' as never }));

    await t.run();

    expect(await t.row()).toMatchObject({ stage: 'on_server' });
    expect((await t.row()).server?.checkAfter).toBe(NOW + WAITING_RECHECK_MS);
  });

  it('a stop while the read is in flight writes nothing', async () => {
    const t = await setup();
    t.reply(status({ state: 'done' }), { segments: lines });
    const controller = new AbortController();
    controller.abort();

    await t.runWith({ ...t.ctx, signal: controller.signal });

    expect((await t.row()).stage).toBe('on_server');
    expect(await t.repo.segments(t.id)).toEqual([]);
  });
});

describe('serverStage when the server has no audio', () => {
  it('sends the row back to be sent again when the phone still has the file', async () => {
    const t = await setup();
    t.reply(status({ state: 'waiting_audio' }));

    await t.run();

    expect(await t.row()).toMatchObject({
      stage: 'queued',
      audioUploaded: false,
      serverId: 'srv-1',
      transcribeOn: { where: 'server' },
    });
    expect((await t.row()).server).toBeUndefined();
  });

  it('fails the row with a clear message when the phone has no file', async () => {
    const t = await setup({ audioUri: null });
    t.reply(status({ state: 'waiting_audio' }));

    await t.run();

    expect(await t.row()).toMatchObject({
      stage: 'failed',
      error: {
        stage: 'server',
        message:
          'The server has no audio for this recording and this phone no longer has the file.',
      },
    });
  });

  it('gives a server that has only just been sent the audio a minute before it sends again', async () => {
    const t = await setup({ uploadedAt: new Date(NOW - AUDIO_GRACE_MS / 2).toISOString() });
    t.reply(status({ state: 'waiting_audio' }));

    await t.run();

    expect(await t.row()).toMatchObject({
      stage: 'on_server',
      audioUploaded: true,
      server: { state: 'waiting_audio', checkAfter: NOW + WAITING_RECHECK_MS },
    });
  });
});
