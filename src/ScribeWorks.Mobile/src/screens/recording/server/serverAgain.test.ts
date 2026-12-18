import { describe, expect, it } from 'vitest';
import type { StageContext } from '../../../core/pipeline/Pipeline';
import { createMemoryRepo } from '../../../core/recordings/memoryRepo';
import type { RecordingsRepo } from '../../../core/recordings/RecordingsRepo';
import type { LocalRecording } from '../../../core/recordings/types';
import { createMemoryWindowStore } from '../../../core/speakers/memoryWindowStore';
import {
  createFakeTranscriptionApi,
  fakeOptions,
} from '../../../core/transcription/fakeTranscriptionApi';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../../../core/upload/fakeUpload';
import { buildCreateRequest } from '../../../upload/createRequest';
import { createUploadStage } from '../../../upload/uploadStage';
import { retryStage } from '../segmentLogic';
import { askServer, languagesToSend, requeueOnPhone, serverRefusal } from './serverAgain';

const serverModel = fakeOptions.models[0];
const cloudModel = fakeOptions.models[1];
const serverRun = {
  where: 'server' as const,
  model: serverModel.ref,
  modelLabel: serverModel.name,
};

async function setup(patch: Partial<LocalRecording> = {}) {
  const repo: RecordingsRepo = createMemoryRepo();
  const { recording } = await repo.add({
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    externalId: 'e1',
    title: 'T',
    recordedAt: '2026-12-18T07:00:00+07:00',
    durationMs: 5000,
    audioUri: 'file:///a.m4a',
    mimeType: 'audio/mp4',
  });
  await repo.update(recording.id, {
    stage: 'failed',
    serverId: 'srv-1',
    audioUploaded: true,
    transcribeOn: serverRun,
    error: { stage: 'server', message: 'The model ran out of memory.' },
    server: { state: 'failed', progressPct: null, errorLabel: 'The model ran out of memory.' },
    ...patch,
  });
  const api = createFakeTranscriptionApi();
  let kicks = 0;
  const deps = { repo, api, kick: () => void kicks++ };
  const row = async () => (await repo.get(recording.id)) as LocalRecording;
  return { repo, api, deps, id: recording.id, row, kicks: () => kicks };
}

describe('askServer', () => {
  it('Try again calls the server once and moves the row to on_server, queued', async () => {
    const t = await setup();
    await askServer(t.deps, await t.row());
    expect(t.api.transcribed).toEqual([{ serverId: 'srv-1' }]);
    const row = await t.row();
    expect(row.stage).toBe('on_server');
    expect(row.error).toBeUndefined();
    expect(row.server?.state).toBe('queued');
    expect(row.transcribeOn).toEqual(serverRun);
    expect(t.kicks()).toBe(1);
  });

  it('Where = server names the chosen model, stores it on the row, and keeps the lines already there', async () => {
    const t = await setup({
      stage: 'uploaded',
      error: undefined,
      transcribeOn: undefined,
      transcriptPending: true,
    });
    await t.repo.appendSegments(t.id, [{ startMs: 0, endMs: 1000, text: 'kept' }]);
    await askServer(t.deps, await t.row(), serverModel);
    expect(t.api.transcribed).toEqual([{ serverId: 'srv-1', model: serverModel.ref }]);
    const row = await t.row();
    expect(row.stage).toBe('on_server');
    expect(row.transcribeOn).toEqual(serverRun);
    expect(row.transcriptPending).toBe(false);
    expect((await t.repo.segments(t.id)).map((s) => s.text)).toEqual(['kept']);
  });

  it('leaves a recording deleted during the request alone', async () => {
    const t = await setup();
    const ask = t.api.transcribeOnServer.bind(t.api);
    t.api.transcribeOnServer = async (serverId, model) => {
      await t.repo.softDelete(t.id);
      return ask(serverId, model);
    };
    await askServer(t.deps, await t.row());
    expect((await t.repo.get(t.id))?.stage).not.toBe('on_server');
    expect(t.kicks()).toBe(0);
  });

  it('a 409 leaves the row as it was and says why in plain words', async () => {
    const t = await setup();
    t.api.failWith = new ApiFailure('client', 409, 'transcript_busy (409)');
    const before = await t.row();
    await expect(askServer(t.deps, before)).rejects.toMatchObject({ status: 409 });
    expect(await t.row()).toEqual(before);
    expect(t.kicks()).toBe(0);
    expect(serverRefusal(t.api.failWith)).toBe(
      'Your server is still working on this recording. Try again when it has finished.',
    );
  });

  it('never sends a model that needs consent', async () => {
    const t = await setup();
    await expect(askServer(t.deps, await t.row(), cloudModel)).rejects.toThrow(/Agree/);
    expect(t.api.transcribed).toEqual([]);
  });

  it('words offline and the other refusals', () => {
    expect(serverRefusal(new ApiFailure('offline'))).toMatch(/reach your server/);
    expect(serverRefusal(new ApiFailure('client', 409, 'no_audio_on_server (409)'))).toMatch(
      /audio/,
    );
    expect(serverRefusal(new ApiFailure('client', 409, 'server_transcription_off (409)'))).toMatch(
      /not transcribing/,
    );
    expect(serverRefusal(new Error('x'))).toMatch(/Try again/);
  });
});

describe('requeueOnPhone', () => {
  it('clears transcribeOn in the same update that queues the row, with transcriptPending and languages', async () => {
    const t = await setup({ language: 'th' });
    await requeueOnPhone(t.repo, await t.row(), ['en']);
    const row = await t.row();
    expect(row).toMatchObject({
      stage: 'queued',
      transcriptPending: true,
      languages: [{ fromMs: 0, codes: ['th'] }],
    });
    expect(row.transcribeOn).toBeUndefined();
    expect(row.server).toBeUndefined();
    expect(row.error).toBeUndefined();
  });

  it('falls back to the one language heard, then to the person list', async () => {
    const t = await setup();
    expect(languagesToSend(await t.row(), ['en', 'th'])).toEqual([
      { fromMs: 0, codes: ['en', 'th'] },
    ]);
    expect(languagesToSend({ ...(await t.row()), language: 'de' }, ['en'])).toEqual([
      { fromMs: 0, codes: ['de'] },
    ]);
  });
});

describe('with the real upload stage', () => {
  async function phoneFinishes(t: Awaited<ReturnType<typeof setup>>) {
    await t.repo.appendSegments(t.id, [{ startMs: 0, endMs: 900, text: 'from the phone' }]);
    await t.repo.update(t.id, { language: 'en', engine: 'whisper-small', stage: 'transcribed' });
  }
  function uploadStage(api: ReturnType<typeof createFakeRecordingsApi>) {
    return createUploadStage({
      api,
      settings: createFakeUploadSettings(),
      phoneName: 'Pixel 9',
      networkAllowed: async () => true,
      sleep: async () => undefined,
      random: () => 1,
      removeFile: async () => undefined,
      windows: createMemoryWindowStore(),
      now: () => '2026-12-18T08:00:00.000Z',
    });
  }
  const ctx = (repo: RecordingsRepo): StageContext => ({
    repo,
    signal: new AbortController().signal,
    onProgress: () => {},
  });

  it("the create's answer was lost: the server ends up with the phone's lines", async () => {
    const t = await setup({ serverId: undefined, audioUploaded: false, stage: 'on_server' });
    const api = createFakeRecordingsApi();
    // The server already holds the recording from the create whose answer never arrived.
    await api.createRecording(
      buildCreateRequest(await t.row(), [], 'Pixel 9', undefined, undefined),
    );
    await requeueOnPhone(t.repo, await t.row(), ['en']);
    await phoneFinishes(t);
    await uploadStage(api).run(await t.row(), ctx(t.repo));
    expect(api.replacedTranscripts).toHaveLength(1);
    expect(api.replacedTranscripts[0].body.segments.map((s) => s.text)).toEqual(['from the phone']);
    expect((await t.row()).stage).toBe('uploaded');
  });

  it('a finished server row transcribed again on the phone ends as uploaded, not on_server', async () => {
    const t = await setup({ stage: 'uploaded', error: undefined, server: undefined });
    await t.repo.appendSegments(t.id, [{ startMs: 0, endMs: 1000, text: 'from the server' }]);
    await requeueOnPhone(t.repo, await t.row(), ['en']);
    expect(await t.repo.segments(t.id)).toEqual([]);
    await phoneFinishes(t);
    const api = createFakeRecordingsApi();
    await uploadStage(api).run(await t.row(), ctx(t.repo));
    const row = await t.row();
    expect(row.stage).toBe('uploaded');
    expect(row.transcribeOn).toBeUndefined();
    expect(api.replacedTranscripts).toHaveLength(1);
  });
});

describe('retryStage', () => {
  it('sends a failed upload of a server row back to queued, a phone row to transcribed', () => {
    expect(retryStage('upload', { transcribeOn: serverRun })).toBe('queued');
    expect(retryStage('upload', {})).toBe('transcribed');
    expect(retryStage('upload')).toBe('transcribed');
    expect(retryStage('transcribe', { transcribeOn: serverRun })).toBe('queued');
  });
});
