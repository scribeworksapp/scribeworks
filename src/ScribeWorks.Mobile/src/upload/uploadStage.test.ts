import { describe, expect, it } from 'vitest';
import type { StageContext } from '../core/pipeline/Pipeline';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { LocalRecording } from '../core/recordings/types';
import { turnsFourSpeakers } from '../core/recordings/speakerRows.fixture';
import { ApiFailure, type ApiFailureKind, type RecordingsApi } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../core/upload/fakeUpload';
import { createMobileDataOnce } from '../core/upload/MobileDataOnce';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { runPipeline } from '../core/pipeline/runPipeline';
import type { Stage } from '../core/pipeline/Pipeline';
import { backoffMs, createUploadStage, maxTries } from './uploadStage';

async function setup(
  options: {
    wifi?: boolean;
    once?: boolean;
    api?: RecordingsApi;
    stage?: LocalRecording['stage'];
    signal?: AbortSignal;
  } = {},
) {
  const repo: RecordingsRepo = createMemoryRepo();
  const { recording } = await repo.add({
    sourceKind: 'plaud',
    sourceName: 'Recorder',
    externalId: 'p1',
    title: 'T',
    recordedAt: '2026-12-05T07:15:00+07:00',
    durationMs: 1000,
    audioUri: 'file:///a.ogg',
    mimeType: 'audio/ogg',
    stage: options.stage ?? 'transcribed',
  });
  await repo.update(recording.id, { language: 'en', engine: 'whisper-small' });
  await repo.appendSegments(recording.id, [{ startMs: 0, endMs: 1, text: 'hi' }]);
  const fake = createFakeRecordingsApi();
  const api = options.api ?? fake;
  const settings = createFakeUploadSettings();
  const sleeps: number[] = [];
  const networkChecks: boolean[] = [];
  const mobileDataOnce = createMobileDataOnce();
  if (options.once) mobileDataOnce.allow([recording.id]);
  const stage = createUploadStage({
    api,
    settings,
    phoneName: 'Pixel 9',
    mobileDataOnce,
    networkAllowed: async (useMobileData) => {
      networkChecks.push(useMobileData);
      return useMobileData || options.wifi !== false;
    },
    sleep: async (ms) => void sleeps.push(ms),
    random: () => 1,
    removeFile: async () => undefined,
    windows: createMemoryWindowStore(),
    now: () => '2026-12-05T08:00:00.000Z',
  });
  const ctx: StageContext = {
    repo,
    signal: options.signal ?? new AbortController().signal,
    onProgress: () => {},
  };
  const run = async () => stage.run((await repo.get(recording.id)) as LocalRecording, ctx);
  const row = async () => (await repo.get(recording.id)) as LocalRecording;
  return {
    mobileDataOnce,
    id: recording.id,
    repo,
    fake,
    settings,
    sleeps,
    networkChecks,
    stage,
    run,
    row,
  };
}

const failing = (kind: ApiFailureKind, message?: string): RecordingsApi => ({
  ...createFakeRecordingsApi(),
  createRecording: async () => {
    throw new ApiFailure(kind, undefined, message);
  },
});

describe('uploadStage', () => {
  it('uploadStage_MobileDataOnceUploadsOnCellular', async () => {
    const t = await setup({ wifi: false, once: true });
    await t.run();

    expect(t.networkChecks).toEqual([true]);
    expect((await t.row()).stage).toBe('uploaded');
  });

  it('uploadStage_MobileDataOnceConsumedAfterUpload', async () => {
    const t = await setup({ wifi: false, once: true });
    expect(t.mobileDataOnce.has(t.id)).toBe(true);
    await t.run();

    expect(t.mobileDataOnce.has(t.id)).toBe(false);
  });

  it('uploadStage_WithoutOnceStillWaits', async () => {
    const t = await setup({ wifi: false });
    await t.run();

    expect(t.networkChecks).toEqual([false]);
    expect((await t.row()).stage).toBe('waiting_network');
  });

  it('uploadStage_AbortDuringUploadLeavesRowWaiting', async () => {
    const controller = new AbortController();
    let started!: () => void;
    const requestStarted = new Promise<void>((resolve) => (started = resolve));
    const api: RecordingsApi = {
      ...createFakeRecordingsApi(),
      createRecording: () => {
        started();
        return new Promise(() => undefined); // never settles: a request that is still in flight
      },
    };
    const t = await setup({ api, signal: controller.signal });
    const running = t.run();
    await requestStarted;
    controller.abort();

    await expect(running).rejects.toThrow('Upload aborted');
    expect(await t.row()).toMatchObject({ stage: 'transcribed' });
    expect((await t.row()).error).toBeUndefined();
  });

  it('uploadStage_AbortDuringAudioPutLeavesRowWaiting', async () => {
    const controller = new AbortController();
    let started!: () => void;
    const putStarted = new Promise<void>((resolve) => (started = resolve));
    const api: RecordingsApi = {
      ...createFakeRecordingsApi(),
      putAudio: () => {
        started();
        return new Promise(() => undefined);
      },
    };
    const t = await setup({ api, signal: controller.signal });
    await t.settings.set({ uploadAudio: true });
    const running = t.run();
    await putStarted;
    controller.abort();

    await expect(running).rejects.toThrow('Upload aborted');
    expect((await t.row()).stage).toBe('transcribed');
  });

  it('creates then sends audio', async () => {
    const t = await setup();
    await t.run();
    expect(t.fake.created).toHaveLength(1);
    expect(t.fake.created[0]).toMatchObject({ phoneName: 'Pixel 9', segments: [{ text: 'hi' }] });
    expect(t.fake.audio).toEqual([{ id: 'server-1', uri: 'file:///a.ogg', mimeType: 'audio/ogg' }]);
    expect(await t.row()).toMatchObject({
      stage: 'uploaded',
      serverId: 'server-1',
      audioUploaded: true,
      uploadedAt: '2026-12-05T08:00:00.000Z',
    });
  });

  it('sends the speakers block and turns for a row whose speakers are done', async () => {
    const t = await setup();
    await t.repo.update(t.id, {
      speakers: {
        state: 'done',
        tries: 1,
        engine: 'phone:pyannote-segmentation-3.0',
        expected: null,
        count: 4,
        names: {},
        where: 'phone',
      },
    });
    await t.repo.saveTurns(t.id, turnsFourSpeakers);
    await t.run();
    expect(t.fake.created[0].speakers).toMatchObject({ count: 4, turns: turnsFourSpeakers });
    expect(t.fake.created[0].segments).toEqual([
      { startMs: 0, endMs: 1, text: 'hi', speaker: null },
    ]);
  });

  it('turns fail: a failing turns() sends nothing and leaves the row for retry', async () => {
    const t = await setup();
    await t.repo.update(t.id, {
      speakers: {
        state: 'done',
        tries: 1,
        engine: 'e',
        expected: null,
        count: 1,
        names: {},
        where: 'phone',
      },
    });
    t.repo.turns = async () => {
      throw new Error('disk gone');
    };
    await expect(t.run()).rejects.toThrow('disk gone');
    expect(t.fake.created).toEqual([]);
    expect((await t.row()).serverId).toBeUndefined();
    expect((await t.row()).stage).not.toBe('uploaded');
  });

  it('turns fail: a 400 from the fake follows the failed-upload path', async () => {
    const t = await setup({ api: failing('client', 'bad speakers (400)') });
    await t.repo.update(t.id, {
      speakers: {
        state: 'done',
        tries: 1,
        engine: 'e',
        expected: null,
        count: 1,
        names: {},
        where: 'phone',
      },
    });
    await t.repo.saveTurns(t.id, turnsFourSpeakers);
    await t.run();
    expect(await t.row()).toMatchObject({
      stage: 'failed',
      error: { stage: 'upload', message: 'bad speakers (400)' },
    });
  });

  it('replay after kill does not duplicate', async () => {
    const t = await setup();
    // Killed after create: the row has its serverId but is back in transcribed (resume).
    await t.repo.update((await t.row()).id, { serverId: 'server-1' });
    await t.run();
    expect(t.fake.created).toHaveLength(0);
    expect(t.fake.audio).toHaveLength(1);
    // Killed before the serverId was saved: the server answers created: false for the same key.
    const u = await setup();
    await u.fake.createRecording({ sourceKind: 'plaud', externalId: 'p1' } as never);
    await u.run();
    expect((await u.row()).serverId).toBe('server-1');
    expect(u.fake.created).toHaveLength(1);
    // Run again over an uploaded row: nothing is sent twice.
    await u.run();
    expect(u.fake.audio).toHaveLength(1);
  });

  it('upload audio off skips audio', async () => {
    const t = await setup();
    await t.settings.set({ uploadAudio: false });
    await t.run();
    expect(t.fake.created).toHaveLength(1);
    expect(t.fake.audio).toEqual([]);
    expect(await t.row()).toMatchObject({ stage: 'uploaded', audioUploaded: false });
  });

  it('waits for wifi unless mobile data', async () => {
    const t = await setup({ wifi: false });
    await t.run();
    expect((await t.row()).stage).toBe('waiting_network');
    expect(t.fake.created).toHaveLength(0);
    await t.settings.set({ useMobileData: true });
    await t.run();
    expect((await t.row()).stage).toBe('uploaded');
    expect(t.networkChecks).toEqual([false, true]);
  });

  it('pending waits for approval', async () => {
    const t = await setup({ api: failing('pending') });
    await t.run();
    expect((await t.row()).stage).toBe('waiting_approval');
    expect(t.sleeps).toEqual([]);
  });

  it('server error backs off then fails', async () => {
    let calls = 0;
    const api: RecordingsApi = {
      ...createFakeRecordingsApi(),
      createRecording: async () => {
        calls++;
        throw new ApiFailure('server', 503, 'Request failed (503)');
      },
    };
    const t = await setup({ api });
    await t.run();
    expect(calls).toBe(maxTries);
    expect(t.sleeps).toHaveLength(maxTries - 1);
    expect(t.sleeps[0]).toBe(5000);
    expect(Math.max(...t.sleeps)).toBeLessThanOrEqual(600_000);
    expect(t.sleeps).toEqual([...t.sleeps].sort((a, b) => a - b));
    expect(await t.row()).toMatchObject({
      stage: 'failed',
      error: { stage: 'upload', message: 'Request failed (503)' },
    });
  });

  it('offline retries, then succeeds', async () => {
    let calls = 0;
    const fake = createFakeRecordingsApi();
    const api: RecordingsApi = {
      ...fake,
      createRecording: async (r) => {
        if (++calls < 3) throw new ApiFailure('offline');
        return fake.createRecording(r);
      },
    };
    const t = await setup({ api });
    await t.run();
    expect(t.sleeps).toHaveLength(2);
    expect((await t.row()).stage).toBe('uploaded');
  });

  it('sends the transcription details with the first upload', async () => {
    let sent: unknown;
    const fake = createFakeRecordingsApi();
    const api: RecordingsApi = {
      ...fake,
      createRecording: async (r) => {
        sent = r.transcription;
        return fake.createRecording(r);
      },
    };
    const t = await setup({ api });
    await t.repo.update(t.id, {
      transcription: {
        modelId: 'whisper-small',
        transcribingMs: 5,
        heatPauses: 1,
        batteryPauses: 0,
      },
    });
    await t.run();
    expect(sent).toEqual({ transcribingMs: 5, heatPauses: 1, batteryPauses: 0 });
  });

  it('client error fails with message', async () => {
    const t = await setup({ api: failing('client', 'title too long (400)') });
    await t.run();
    expect(t.sleeps).toEqual([]);
    expect(await t.row()).toMatchObject({
      stage: 'failed',
      error: { stage: 'upload', message: 'title too long (400)' },
    });
  });

  it('unauthorized fails as signed out', async () => {
    const t = await setup({ api: failing('unauthorized', 'Signed out') });
    await t.run();
    expect(await t.row()).toMatchObject({ stage: 'failed', error: { message: 'Signed out' } });
  });

  it('backoff grows from 5 s to 10 min with jitter', () => {
    expect(backoffMs(0, 1)).toBe(5000);
    expect(backoffMs(0, 0)).toBe(2500);
    expect(backoffMs(20, 1)).toBe(600_000);
  });

  it('accepts only the upload states and uploaded rows with audio on the server', async () => {
    const t = await setup();
    const row = await t.row();
    expect(t.stage.accepts(row)).toBe(true);
    expect(t.stage.accepts({ ...row, stage: 'queued' })).toBe(false);
    expect(t.stage.accepts({ ...row, stage: 'uploaded' })).toBe(false);
    expect(t.stage.accepts({ ...row, stage: 'uploaded', audioUploaded: true })).toBe(true);
  });

  describe('upload audio for this one', () => {
    const uploadedWithFlag = async (options: Parameters<typeof setup>[0] = {}) => {
      const t = await setup(options);
      await t.settings.set({ uploadAudio: false });
      await t.run();
      await t.repo.update((await t.row()).id, { uploadAudioOnce: true });
      return t;
    };

    it('sends the audio once even when upload audio is off', async () => {
      const t = await uploadedWithFlag();
      expect(t.fake.audio).toEqual([]);
      expect(t.stage.accepts(await t.row())).toBe(true);
      await t.run();
      expect(t.fake.created).toHaveLength(1);
      expect(t.fake.audio).toEqual([
        { id: 'server-1', uri: 'file:///a.ogg', mimeType: 'audio/ogg' },
      ]);
      const row = await t.row();
      expect(row).toMatchObject({ stage: 'uploaded', audioUploaded: true });
      expect(row.uploadAudioOnce ?? false).toBe(false);
      expect(t.settings.get().uploadAudio).toBe(false);
    });

    it('waits for wifi like other uploads, and uses mobile data only when allowed', async () => {
      const t = await uploadedWithFlag({ wifi: false });
      await t.run();
      expect((await t.row()).stage).toBe('waiting_network');
      expect(t.fake.audio).toEqual([]);
      expect((await t.row()).uploadAudioOnce).toBe(true);
      await t.settings.set({ useMobileData: true });
      await t.run();
      expect(t.fake.audio).toHaveLength(1);
      expect(t.networkChecks.slice(-2)).toEqual([false, true]);
    });

    it('drops the flag when the server refuses the send, so a kick does not send it again', async () => {
      const api: RecordingsApi = {
        ...createFakeRecordingsApi(),
        putAudio: async () => {
          throw new ApiFailure('client', undefined, 'no');
        },
      };
      const t = await uploadedWithFlag({ api });
      await t.run();
      expect((await t.row()).uploadAudioOnce).toBe(false);
      expect((await t.row()).audioUploaded).toBe(false);
      expect(await t.row()).toMatchObject({
        stage: 'uploaded',
        error: { stage: 'upload', message: 'no' },
      });
      expect(t.stage.accepts(await t.row())).toBe(false);
    });

    it('retries after waiting for wifi and then a failed send', async () => {
      const fake = createFakeRecordingsApi();
      let fail = true;
      const api: RecordingsApi = {
        ...fake,
        putAudio: async (id, uri, mimeType) => {
          if (fail) throw new ApiFailure('server', 500, 'no');
          return fake.putAudio(id, uri, mimeType);
        },
      };
      const t = await setup({ wifi: false, api });
      await t.settings.set({ uploadAudio: false });
      // Already on the server, then flagged while off Wi-Fi.
      await t.repo.update((await t.row()).id, {
        serverId: 'server-1',
        stage: 'uploaded',
        uploadAudioOnce: true,
      });
      await t.run();
      expect((await t.row()).stage).toBe('waiting_network');
      await t.settings.set({ useMobileData: true });
      await t.run();
      expect(await t.row()).toMatchObject({ stage: 'uploaded', uploadAudioOnce: true });
      expect(t.stage.accepts(await t.row())).toBe(true);
      fail = false;
      await t.run();
      expect(await t.row()).toMatchObject({ stage: 'uploaded', audioUploaded: true });
      expect(fake.audio).toHaveLength(1);
    });

    it('leaves rows without the flag alone', async () => {
      const t = await setup();
      await t.settings.set({ uploadAudio: false });
      await t.run();
      expect(t.stage.accepts(await t.row())).toBe(false);
    });
  });
});

describe('uploadStage transcript replace', () => {
  // A row already on the server whose transcript was made again on the phone.
  async function pending(options: Parameters<typeof setup>[0] = {}) {
    const t = await setup({ stage: 'uploaded', ...options });
    await t.repo.update(t.id, {
      serverId: 'server-9',
      languages: [{ fromMs: 0, codes: ['en', 'th'] }],
      transcriptPending: true,
      audioUploaded: true,
    });
    return t;
  }
  const failWith = (api: RecordingsApi, failures: ApiFailure[]): RecordingsApi => ({
    ...api,
    replaceTranscript: async (serverId, body) => {
      const failure = failures.shift();
      if (failure) throw failure;
      return api.replaceTranscript(serverId, body);
    },
  });

  it('sends the transcription details with Transcribe again', async () => {
    const t = await pending();
    await t.repo.update(t.id, {
      transcription: {
        modelId: 'whisper-small',
        transcribingMs: 7,
        heatPauses: 0,
        batteryPauses: 2,
      },
    });
    await t.run();

    expect(t.fake.replacedTranscripts[0]?.body.transcription).toEqual({
      transcribingMs: 7,
      heatPauses: 0,
      batteryPauses: 2,
    });
  });

  it('sends one PUT and no POST, then clears the flag', async () => {
    const t = await pending();
    await t.run();

    expect(t.fake.created).toEqual([]);
    expect(t.fake.replacedTranscripts).toHaveLength(1);
    expect(t.fake.replacedTranscripts[0]).toMatchObject({
      serverId: 'server-9',
      body: {
        phoneName: 'Pixel 9',
        language: 'en',
        engine: 'whisper-small',
        transcribedAt: '2026-12-05T08:00:00.000Z',
        languages: [{ fromMs: 0, codes: ['en', 'th'] }],
        segments: [{ startMs: 0, endMs: 1, text: 'hi' }],
      },
    });
    expect(await t.row()).toMatchObject({ stage: 'uploaded', transcriptPending: false });
  });

  it('goes out on the next kick once the network is back', async () => {
    const t = await pending({ wifi: false });
    await t.run();
    expect(t.fake.replacedTranscripts).toEqual([]);
    expect((await t.row()).stage).toBe('waiting_network');
    expect((await t.row()).transcriptPending).toBe(true);

    const online = createUploadStage({
      api: t.fake,
      settings: t.settings,
      phoneName: 'Pixel 9',
      networkAllowed: async () => true,
      sleep: async () => undefined,
      random: () => 1,
      removeFile: async () => undefined,
      windows: createMemoryWindowStore(),
      now: () => '2026-12-05T08:00:00.000Z',
    });
    await online.run(await t.row(), {
      repo: t.repo,
      signal: new AbortController().signal,
      onProgress: () => {},
    });
    expect(t.fake.replacedTranscripts).toHaveLength(1);
    expect(await t.row()).toMatchObject({ stage: 'uploaded', transcriptPending: false });
  });

  it('tries again after a 409 twice, then the 204 clears the flag', async () => {
    const busy = () => new ApiFailure('server', 409, 'transcript_busy');
    const fake = createFakeRecordingsApi();
    const t = await pending({ api: failWith(fake, [busy(), busy()]) });
    await t.run();

    expect(t.sleeps).toHaveLength(2);
    expect(fake.replacedTranscripts).toHaveLength(1);
    expect(await t.row()).toMatchObject({ stage: 'uploaded', transcriptPending: false });
  });

  it('a 404 clears the flag, puts the row back to uploaded with the error and sends no second PUT', async () => {
    const fake = createFakeRecordingsApi();
    let puts = 0;
    const api: RecordingsApi = {
      ...fake,
      replaceTranscript: async () => {
        puts++;
        throw new ApiFailure('client', 404, 'not_found (404)');
      },
    };
    const t = await pending({ api });
    await t.run();

    expect(await t.row()).toMatchObject({
      stage: 'uploaded',
      transcriptPending: false,
      error: { stage: 'upload', message: 'not_found (404)' },
    });
    await t.run();
    expect(puts).toBe(1);
  });

  it('keeps the flag through a failure that may pass', async () => {
    const offline = Array.from({ length: maxTries }, () => new ApiFailure('offline'));
    const t = await pending({ api: failWith(createFakeRecordingsApi(), offline) });
    await t.run();

    expect(await t.row()).toMatchObject({ stage: 'uploaded', transcriptPending: true });
  });

  it.each([
    ['signed out', new ApiFailure('unauthorized', 401, 'Signed out')],
    ['rejected', new ApiFailure('rejected', 403, 'The server rejected this account')],
  ])('keeps the flag when the account is %s, and the next kick sends it', async (_, failure) => {
    const fake = createFakeRecordingsApi();
    const t = await pending({ api: failWith(fake, [failure]) });
    await t.run();
    expect(await t.row()).toMatchObject({
      stage: 'uploaded',
      transcriptPending: true,
      error: { stage: 'upload', message: failure.message },
    });
    expect(t.stage.accepts(await t.row())).toBe(true);

    await t.run();
    expect(fake.replacedTranscripts).toHaveLength(1);
    expect(await t.row()).toMatchObject({ stage: 'uploaded', transcriptPending: false });
  });

  it('fails as any audio send does when only the audio after the replace fails', async () => {
    const fake = createFakeRecordingsApi();
    const api: RecordingsApi = {
      ...fake,
      putAudio: async () => {
        throw new ApiFailure('client', 413, 'too_large (413)');
      },
    };
    const t = await pending({ api });
    await t.repo.update(t.id, { audioUploaded: false });
    await t.settings.set({ uploadAudio: true });
    await t.run();

    expect(fake.replacedTranscripts).toHaveLength(1);
    expect(await t.row()).toMatchObject({ stage: 'failed', transcriptPending: false });
  });

  it('still sends the audio after the replace when it is due', async () => {
    const t = await pending();
    await t.repo.update(t.id, { audioUploaded: false });
    await t.settings.set({ uploadAudio: true });
    await t.run();

    expect(t.fake.replacedTranscripts).toHaveLength(1);
    expect(t.fake.audio).toEqual([{ id: 'server-9', uri: 'file:///a.ogg', mimeType: 'audio/ogg' }]);
    expect(await t.row()).toMatchObject({ audioUploaded: true, transcriptPending: false });
  });
});

describe('uploadStage when Transcribe again queues the row mid-send', () => {
  type T = Awaited<ReturnType<typeof setup>>;
  // What Transcribe again does: clear the lines and queue the row (pending when it is on the server).
  async function requeue(t: T) {
    const row = await t.row();
    await t.repo.clearSegments(t.id);
    await t.repo.update(t.id, {
      stage: 'queued',
      ...(row.serverId ? { transcriptPending: true } : {}),
    });
  }
  const sentEmpty = (fake: ReturnType<typeof createFakeRecordingsApi>) =>
    [...fake.created, ...fake.replacedTranscripts.map((r) => r.body)].some(
      (b) => b.segments.length === 0,
    );

  it('during the create: keeps the serverId, marks the transcript pending, writes no stage', async () => {
    const fake = createFakeRecordingsApi();
    let t = undefined as unknown as T;
    const api: RecordingsApi = {
      ...fake,
      createRecording: async (request) => {
        const result = await fake.createRecording(request);
        await requeue(t);
        return result;
      },
    };
    t = await setup({ api });
    await t.run();

    expect(await t.row()).toMatchObject({
      stage: 'queued',
      serverId: 'server-1',
      transcriptPending: true,
    });
    expect(fake.replacedTranscripts).toEqual([]);
    expect(fake.audio).toEqual([]);
  });

  it('during the replace: keeps the flag and writes no stage', async () => {
    const fake = createFakeRecordingsApi();
    let t = undefined as unknown as T;
    const api: RecordingsApi = {
      ...fake,
      replaceTranscript: async (id, body) => {
        await fake.replaceTranscript(id, body);
        await requeue(t);
      },
    };
    t = await setup({ api, stage: 'uploaded' });
    await t.repo.update(t.id, {
      serverId: 'server-9',
      languages: [{ fromMs: 0, codes: ['en'] }],
      transcriptPending: true,
      audioUploaded: true,
    });
    await t.run();

    expect(await t.row()).toMatchObject({ stage: 'queued', transcriptPending: true });
  });

  it('during the audio send: saves audioUploaded, writes no stage', async () => {
    const fake = createFakeRecordingsApi();
    let t = undefined as unknown as T;
    const api: RecordingsApi = {
      ...fake,
      putAudio: async (id, uri, mime) => {
        await fake.putAudio(id, uri, mime);
        await requeue(t);
      },
    };
    t = await setup({ api });
    await t.settings.set({ uploadAudio: true });
    await t.run();

    expect(await t.row()).toMatchObject({
      stage: 'queued',
      audioUploaded: true,
      uploadAudioOnce: false,
      transcriptPending: true,
    });
  });

  it('during a backoff sleep: sends nothing more, and nothing empty', async () => {
    let t = undefined as unknown as T;
    const fake = createFakeRecordingsApi();
    let posts = 0;
    const api: RecordingsApi = {
      ...fake,
      createRecording: async (request) => {
        posts++;
        if (posts === 1) throw new ApiFailure('offline');
        return fake.createRecording(request);
      },
    };
    t = await setup({ api });
    const original = t.sleeps;
    const withRequeue = createUploadStage({
      api,
      settings: t.settings,
      phoneName: 'Pixel 9',
      networkAllowed: async () => true,
      sleep: async (ms) => {
        original.push(ms);
        await requeue(t);
      },
      random: () => 1,
      removeFile: async () => undefined,
      windows: createMemoryWindowStore(),
      now: () => '2026-12-05T08:00:00.000Z',
    });
    await withRequeue.run(await t.row(), {
      repo: t.repo,
      signal: new AbortController().signal,
      onProgress: () => {},
    });

    expect(posts).toBe(1);
    expect(original).toHaveLength(1);
    expect(sentEmpty(fake)).toBe(false);
    expect((await t.row()).stage).toBe('queued');
  });

  it('while a try fails for good: writes no failure over the queued row', async () => {
    let t = undefined as unknown as T;
    const api: RecordingsApi = {
      ...createFakeRecordingsApi(),
      createRecording: async () => {
        await requeue(t);
        throw new ApiFailure('client', 400, 'bad');
      },
    };
    t = await setup({ api });
    await t.run();

    expect(await t.row()).toMatchObject({ stage: 'queued' });
    expect((await t.row()).error).toBeUndefined();
  });

  it('through the pipeline: one POST, then one PUT with the new lines, uploaded and cleared', async () => {
    let t = undefined as unknown as T;
    const fake = createFakeRecordingsApi();
    let first = true;
    const api: RecordingsApi = {
      ...fake,
      createRecording: async (request) => {
        const result = await fake.createRecording(request);
        if (first) {
          first = false;
          await requeue(t);
        }
        return result;
      },
    };
    t = await setup({ api });
    const transcribe: Stage = {
      name: 'transcribe',
      accepts: (rec) => rec.stage === 'queued',
      run: async (rec, { repo }) => {
        await repo.appendSegments(rec.id, [{ startMs: 0, endMs: 2, text: 'new lines' }]);
        await repo.update(rec.id, {
          stage: 'transcribed',
          languages: [{ fromMs: 0, codes: ['en'] }],
          language: 'en',
          engine: 'whisper-small',
        });
      },
    };
    const pipeline = runPipeline([transcribe, t.stage], {
      repo: t.repo,
      signal: new AbortController().signal,
      now: () => '2026-12-05T08:00:00.000Z',
    });
    pipeline.kick();
    await pipeline.idle();
    // A row a stage already ran on waits for the next kick (the app kicks when the new transcript is done).
    pipeline.kick();
    await pipeline.idle();

    expect(fake.created).toHaveLength(1);
    expect(fake.replacedTranscripts).toHaveLength(1);
    expect(fake.replacedTranscripts[0]?.body.segments).toEqual([
      { startMs: 0, endMs: 2, text: 'new lines' },
    ]);
    expect(await t.row()).toMatchObject({ stage: 'uploaded', transcriptPending: false });
  });
});

describe('uploadStage for a row the server transcribes', () => {
  const transcribeOn = {
    where: 'server' as const,
    model: 'local/whisper-large-v3-turbo-int8',
    modelLabel: 'Whisper large-v3-turbo · int8',
  };

  async function serverSetup(options: Parameters<typeof setup>[0] = {}) {
    const t = await setup({ ...options, stage: 'queued' });
    await t.repo.clearSegments(t.id);
    await t.repo.update(t.id, { language: undefined, engine: undefined, transcribeOn });
    await t.settings.set({ uploadAudio: false, useMobileData: false });
    return t;
  }

  it('uploadStage_ServerRowIsCreatedWithNoLinesAndItsAudioSentWithUploadAudioOff', async () => {
    const t = await serverSetup();
    await t.run();
    expect(t.fake.created).toHaveLength(1);
    expect(t.fake.created[0]).toMatchObject({
      segments: [],
      transcribeOn: { where: 'server', model: transcribeOn.model },
    });
    expect(t.fake.created[0].language).toBeUndefined();
    expect(t.fake.created[0].engine).toBeUndefined();
    expect(t.fake.created[0].speakers).toBeUndefined();
    expect(t.fake.audio).toHaveLength(1);
    const row = await t.row();
    expect(row).toMatchObject({
      stage: 'on_server',
      serverId: 'server-1',
      audioUploaded: true,
      audioUri: 'file:///a.ogg',
      transcribeOn,
      server: { state: 'queued', progressPct: null },
      speakers: { state: 'skipped', where: 'server' },
    });
  });

  it('uploadStage_ServerRowWaitsForWifiWithMobileDataOff', async () => {
    const t = await serverSetup({ wifi: false });
    await t.run();
    expect(t.networkChecks).toEqual([false]);
    expect(t.fake.created).toHaveLength(0);
    expect(t.fake.audio).toHaveLength(0);
    expect(await t.row()).toMatchObject({ stage: 'waiting_network', transcribeOn });
  });

  it('uploadStage_ServerRowGoesOverMobileDataWhenAllowed', async () => {
    const t = await serverSetup({ wifi: false });
    await t.settings.set({ useMobileData: true });
    await t.run();
    expect((await t.row()).stage).toBe('on_server');
  });

  it('uploadStage_ServerOffGivesTheRowBackToThePhone', async () => {
    const off = new ApiFailure('client', 409, 'server_transcription_off (409)');
    const api: RecordingsApi = {
      ...createFakeRecordingsApi(),
      createRecording: async () => {
        throw off;
      },
    };
    const t = await serverSetup({ api });
    await t.run();
    const row = await t.row();
    expect(row.stage).toBe('queued');
    expect(row.transcribeOn).toBeUndefined();
    expect(row.serverId).toBeUndefined();
    expect(row.error).toBeUndefined();
    expect(t.fake.audio).toHaveLength(0);
    expect(t.sleeps).toEqual([]);
  });

  it('uploadStage_OtherClientRefusalFailsTheRowAndKeepsItsAudio', async () => {
    const api = failing('client', 'bad_request (400)');
    const t = await serverSetup({ api });
    await t.run();
    expect(await t.row()).toMatchObject({
      stage: 'failed',
      transcribeOn,
      audioUri: 'file:///a.ogg',
    });
  });

  it('uploadStage_ServerRowRetriesOfflineAsToday', async () => {
    let calls = 0;
    const base = createFakeRecordingsApi();
    const api: RecordingsApi = {
      ...base,
      createRecording: async (request) => {
        if (++calls <= 2) throw new ApiFailure('offline');
        return base.createRecording(request);
      },
    };
    const t = await serverSetup({ api });
    await t.run();
    expect(calls).toBe(3);
    expect(t.sleeps).toHaveLength(2);
    expect((await t.row()).stage).toBe('on_server');
  });

  it('uploadStage_ServerRowFailsAfterTheTriesRunOutAndStaysOnThePhone', async () => {
    const t = await serverSetup({ api: failing('server', 'Request failed (503)') });
    await t.run();
    expect(await t.row()).toMatchObject({
      stage: 'failed',
      transcribeOn,
      audioUri: 'file:///a.ogg',
    });
    expect(t.sleeps).toHaveLength(maxTries - 1);
  });

  it('uploadStage_AppDyingAfterTheCreateNeverCreatesTwiceNorSendsAudioTwice', async () => {
    const base = createFakeRecordingsApi();
    let dies = true;
    const api: RecordingsApi = {
      ...base,
      putAudio: async (id, uri, mime) => {
        if (dies) throw new Error('process died');
        return base.putAudio(id, uri, mime);
      },
    };
    const t = await serverSetup({ api });
    await expect(t.run()).rejects.toThrow('process died');
    expect(await t.row()).toMatchObject({ stage: 'uploading', serverId: 'server-1' });
    // The next start puts an interrupted upload of a server row back to queued.
    await t.repo.update(t.id, { stage: 'queued' });
    dies = false;
    await t.run();
    expect(base.created).toHaveLength(1);
    expect(base.audio).toHaveLength(1);
    expect((await t.row()).stage).toBe('on_server');
  });

  it('uploadStage_AppDyingAfterTheAudioWentDoesNotSendItAgain', async () => {
    const t = await serverSetup();
    await t.repo.update(t.id, { serverId: 'server-1', audioUploaded: true, stage: 'queued' });
    await t.run();
    expect(t.fake.created).toHaveLength(0);
    expect(t.fake.audio).toHaveLength(0);
    expect((await t.row()).stage).toBe('on_server');
  });

  it('uploadStage_ServerRowWithoutAudioFailsInsteadOfWaitingForever', async () => {
    const t = await serverSetup();
    await t.repo.update(t.id, { audioUri: null });
    await t.run();
    expect(await t.row()).toMatchObject({ stage: 'failed', transcribeOn });
  });

  it('uploadStage_AbortedServerRowGoesBackToQueued', async () => {
    const controller = new AbortController();
    const base = createFakeRecordingsApi();
    const api: RecordingsApi = {
      ...base,
      createRecording: async () => {
        controller.abort();
        return new Promise<never>(() => undefined);
      },
    };
    const t = await serverSetup({ api, signal: controller.signal });
    await expect(t.run()).rejects.toThrow();
    expect(await t.row()).toMatchObject({ stage: 'queued', transcribeOn });
  });

  it('uploadStage_ServerRowResumedWhileItIsCreated_StillSendsItsAudioOnce', async () => {
    const base = createFakeRecordingsApi();
    const t = await serverSetup({
      api: {
        ...base,
        createRecording: async (request) => {
          // What resume() does with an uploading server row.
          await t.repo.update(t.id, { stage: 'queued' });
          return base.createRecording(request);
        },
      },
    });
    await t.run();
    expect(base.audio).toHaveLength(1);
    const row = await t.row();
    expect(row).toMatchObject({ stage: 'on_server', serverId: 'server-1', transcribeOn });
    expect(row.transcriptPending).toBeFalsy();
  });

  it('uploadStage_ServerRowGivenToThePhoneWhileItIsCreated_StaysQueuedForThePhone', async () => {
    const base = createFakeRecordingsApi();
    const t = await serverSetup({
      api: {
        ...base,
        createRecording: async (request) => {
          await t.repo.update(t.id, { stage: 'queued', transcribeOn: undefined });
          return base.createRecording(request);
        },
      },
    });
    await t.run();
    expect(base.audio).toHaveLength(0);
    const row = await t.row();
    expect(row).toMatchObject({ stage: 'queued', serverId: 'server-1', transcriptPending: true });
    expect(row.transcribeOn).toBeUndefined();
  });
});
