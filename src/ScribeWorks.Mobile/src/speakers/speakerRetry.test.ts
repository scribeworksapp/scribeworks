import { createFakeHeadStarts } from '../core/headStart/fakeHeadStarts';
import { describe, expect, it, vi } from 'vitest';
import { createFakeAudioDecoder } from '../core/audio/fakeAudioDecoder';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { rowWithSpeakers } from '../core/recordings/speakerRows.fixture';
import type { LocalRecording, PhoneSpeakers } from '../core/recordings/types';
import { createFakeDiarizer } from '../core/speakers/fakeDiarizer';
import { createFakeSpeakerSettings } from '../core/speakers/fakeSpeakerSettings';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { windowsFourSpeakers } from '../core/speakers/windows.fixture';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import { createFakeModelStore, createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import { createFakeRecordingsApi } from '../core/upload/fakeUpload';
import { createSpeakerRetry } from './speakerRetry';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';
import type { StoredPrint } from '../core/voice/types';
import { ownerPrint } from './ownerPrint.fixture';

const MIN = 60_000;

async function setup(
  options: {
    speakers?: Partial<PhoneSpeakers>;
    state?: PhoneSpeakers['state'];
    serverId?: string;
    audioUri?: string | null;
    stage?: LocalRecording['stage'];
    failOnTries?: number[];
    print?: StoredPrint;
  } = {},
) {
  const repo = createMemoryRepo({ now: () => '2026-12-05T00:00:00Z' });
  const row = rowWithSpeakers(options.state ?? 'failed', {
    speakers: { tries: 2, where: 'server', error: 'out of memory', ...options.speakers },
  });
  const { recording } = await repo.add({
    sourceKind: row.sourceKind,
    sourceName: row.sourceName,
    externalId: row.externalId,
    title: row.title,
    recordedAt: row.recordedAt,
    durationMs: row.durationMs,
    audioUri: options.audioUri === undefined ? row.audioUri : options.audioUri,
    mimeType: row.mimeType,
    stage: options.stage ?? 'transcribed',
  });
  const id = recording.id;
  await repo.update(id, {
    speakers: row.speakers,
    ...(options.serverId ? { serverId: options.serverId } : {}),
  });
  await repo.appendSegments(
    id,
    Array.from({ length: 25 }, (_, i) => ({
      startMs: i * MIN,
      endMs: (i + 1) * MIN,
      text: `line ${i}`,
    })),
  );
  const windows = createMemoryWindowStore();
  await windows.append(id, windowsFourSpeakers[0]!);
  const diarizer = createFakeDiarizer(windowsFourSpeakers, { failOnTries: options.failOnTries });
  const api = createFakeRecordingsApi();
  const models = createFakeModelStore();
  const retry = createSpeakerRetry({
    headStarts: createFakeHeadStarts(),
    repo,
    decoder: createFakeAudioDecoder(),
    engine: {
      diarizer,
      embedder: () => ({ available: async () => true, embed: async () => new Float32Array() }),
    },
    windows,
    speakerModels: models,
    speakerSettings: createFakeSpeakerSettings({ onPhone: true }),
    power: createFakePowerPolicy(),
    thermal: createFakeThermal(),
    voicePrints: createFakeVoicePrintStore(options.print),
    deviceRamBytes: null,
    api,
    phoneName: 'Pixel 9',
  });
  const get = async () => (await repo.get(id)) as LocalRecording;
  return { repo, id, windows, diarizer, api, retry, get };
}

describe('speaker retry', () => {
  it('failed row: windows cleared, diarized, lines re-assigned, no transcription', async () => {
    const t = await setup();
    const progress = vi.fn();
    await t.retry.retry(t.id, progress);
    const rec = await t.get();
    // The saved window of the old run was cleared, so every window ran again.
    expect(t.diarizer.called).toEqual([0, 1, 2]);
    expect(rec.speakers).toMatchObject({ state: 'done', where: 'phone', count: 4, tries: 1 });
    expect(rec.speakers).not.toHaveProperty('error');
    // The row's stage is untouched: nothing is queued for transcription again.
    expect(rec.stage).toBe('transcribed');
    const segments = await t.repo.segments(t.id);
    expect(segments.map((s) => s.text)).toEqual(Array.from({ length: 25 }, (_, i) => `line ${i}`));
    expect(segments.every((s) => typeof s.speaker === 'number')).toBe(true);
    expect(progress).toHaveBeenCalled();
    expect(t.api.phoneSpeakers).toHaveLength(0);
  });

  it('an uploaded row also sends C6', async () => {
    const t = await setup({ serverId: 'server-9', stage: 'uploaded' });
    await t.retry.retry(t.id);
    expect(t.api.phoneSpeakers).toHaveLength(1);
    expect(t.api.phoneSpeakers[0]?.serverId).toBe('server-9');
    expect(t.api.phoneSpeakers[0]?.body.segments).toHaveLength(25);
    expect((await t.get()).stage).toBe('uploaded');
  });

  it('a row without audio is refused', async () => {
    const t = await setup({ audioUri: null });
    expect(t.retry.canRetry(await t.get())).toBe(false);
    await expect(t.retry.retry(t.id)).rejects.toThrow();
    expect(t.diarizer.called).toEqual([]);
  });

  it('only rows the phone gave up on, after the transcript, can retry', async () => {
    const done = await setup({ state: 'done', speakers: { where: 'phone' } });
    expect(done.retry.canRetry(await done.get())).toBe(false);
    const queued = await setup({ stage: 'queued' });
    expect(queued.retry.canRetry(await queued.get())).toBe(false);
    const off = await setup({ state: 'skipped', speakers: { reason: 'off' } });
    expect(off.retry.canRetry(await off.get())).toBe(false);
    const noModels = await setup({ state: 'skipped', speakers: { reason: 'no_models' } });
    expect(noModels.retry.canRetry(await noModels.get())).toBe(true);
  });

  it('a failing retry keeps the row failed with the error, and can be tried again', async () => {
    const t = await setup({ failOnTries: [1, 2] });
    await expect(t.retry.retry(t.id)).rejects.toThrow('Fake diarizer failed on try 2');
    const rec = await t.get();
    expect(rec.speakers).toMatchObject({
      state: 'failed',
      tries: 2,
      where: 'server',
      error: 'Fake diarizer failed on try 2',
    });
    expect(rec.stage).toBe('transcribed');
    expect(t.retry.canRetry(rec)).toBe(true);
    await t.retry.retry(t.id);
    expect((await t.get()).speakers?.state).toBe('done');
  });

  it('a retry that finishes sets owner', async () => {
    const t = await setup({ print: ownerPrint() });

    await t.retry.retry(t.id);

    expect((await t.get()).speakers?.owner).toMatchObject({ number: 1 });
  });
});
