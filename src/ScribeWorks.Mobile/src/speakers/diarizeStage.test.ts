import { createFakeHeadStarts } from '../core/headStart/fakeHeadStarts';
import { describe, expect, it, vi } from 'vitest';
import { createFakeAudioDecoder } from '../core/audio/fakeAudioDecoder';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { rowWithSpeakers } from '../core/recordings/speakerRows.fixture';
import type { LocalRecording } from '../core/recordings/types';
import { createFakeDiarizer, type FakeDiarizerOptions } from '../core/speakers/fakeDiarizer';
import { createFakeSpeakerSettings } from '../core/speakers/fakeSpeakerSettings';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { windowsFourSpeakers } from '../core/speakers/windows.fixture';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import { createFakeModelStore, createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import type { ModelDownloads } from '../core/transcribe/ModelStore';
import { createDiarizeStage } from './diarizeStage';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';
import type { StoredPrint } from '../core/voice/types';
import { ownerPrint } from './ownerPrint.fixture';

const tuning = vi.hoisted(() => ({ minRam: 0 }));
vi.mock('../core/speakers/speakerTuning', async (importOriginal) => {
  const original = await importOriginal<typeof import('../core/speakers/speakerTuning')>();
  return {
    ...original,
    get MIN_PHONE_RAM_BYTES() {
      return tuning.minRam;
    },
  };
});

async function setup(
  options: {
    row?: LocalRecording;
    diarizer?: FakeDiarizerOptions;
    onPhone?: boolean;
    models?: ModelDownloads;
    available?: boolean;
    deviceRamBytes?: number | null;
    power?: ReturnType<typeof createFakePowerPolicy>;
    thermal?: ReturnType<typeof createFakeThermal>;
    print?: StoredPrint;
  } = {},
) {
  const repo = createMemoryRepo({ now: () => '2026-12-05T00:00:00Z' });
  const row = options.row ?? rowWithSpeakers('pending');
  const { recording } = await repo.add({
    sourceKind: row.sourceKind,
    sourceName: row.sourceName,
    externalId: row.externalId,
    title: row.title,
    recordedAt: row.recordedAt,
    durationMs: row.durationMs,
    audioUri: row.audioUri,
    mimeType: row.mimeType,
    stage: row.stage,
  });
  await repo.update(recording.id, { speakers: row.speakers });
  const id = recording.id;
  const diarizer = createFakeDiarizer(windowsFourSpeakers, {
    ...options.diarizer,
    available: options.available,
  });
  const windows = createMemoryWindowStore();
  const power = options.power ?? createFakePowerPolicy();
  const thermal = options.thermal ?? createFakeThermal();
  const stage = createDiarizeStage({
    headStarts: createFakeHeadStarts(),
    repo,
    decoder: createFakeAudioDecoder(),
    engine: {
      diarizer,
      embedder: () => ({ available: async () => true, embed: async () => new Float32Array() }),
    },
    windows,
    speakerModels: options.models ?? createFakeModelStore(),
    speakerSettings: createFakeSpeakerSettings({ onPhone: options.onPhone ?? true }),
    power,
    thermal,
    voicePrints: createFakeVoicePrintStore(options.print),
    deviceRamBytes: options.deviceRamBytes ?? null,
  });
  const run = async (signal = new AbortController().signal) => {
    const current = (await repo.get(id)) as LocalRecording;
    await stage.run(current, { repo, signal, onProgress: () => {} });
  };
  const get = async () => (await repo.get(id)) as LocalRecording;
  return { id, repo, diarizer, windows, run, get, power, thermal, stage };
}

describe('diarize stage', () => {
  it('joins 3 windows', async () => {
    const t = await setup();
    await t.run();
    const rec = await t.get();
    expect(t.diarizer.called).toEqual([0, 1, 2]);
    expect(rec.stage).toBe('queued');
    expect(rec.speakers).toMatchObject({
      state: 'done',
      where: 'phone',
      count: 4,
      engine: 'pyannote-segmentation-3.0',
    });
    const turns = await t.repo.turns(rec.id);
    expect(turns).toHaveLength(10);
    expect(new Set(turns.map((x) => x.speaker))).toEqual(new Set([1, 2, 3, 4]));
  });

  it('resumes at the first unsaved window', async () => {
    const t = await setup({ row: rowWithSpeakers('running', { speakers: { tries: 1 } }) });
    await t.windows.append(t.id, windowsFourSpeakers[0]!);
    await t.run();
    expect(t.diarizer.called).toEqual([1, 2]);
    expect((await t.get()).speakers?.state).toBe('done');
  });

  it('pauses hot and battery', async () => {
    const hot = await setup();
    hot.thermal.set(true);
    await hot.run();
    expect((await hot.get()).stage).toBe('paused_hot');
    expect((await hot.get()).speakers).toMatchObject({ state: 'pending', tries: 0 });

    const low = await setup({ row: rowWithSpeakers('running', { speakers: { tries: 1 } }) });
    low.power.set({ level: 0.1, charging: false });
    await low.run();
    expect((await low.get()).stage).toBe('paused_battery');
    expect((await low.get()).speakers).toMatchObject({ state: 'running', tries: 1 });

    // A pause part-way keeps the windows saved.
    const mid = await setup();
    const original = mid.diarizer.diarizeWindow;
    mid.diarizer.diarizeWindow = async (...args) => {
      const result = await original(...args);
      if (args[0].index === 0) mid.thermal.set(true);
      return result;
    };
    await mid.run();
    expect((await mid.get()).stage).toBe('paused_hot');
    expect(await mid.windows.load(mid.id)).toHaveLength(1);
    mid.thermal.set(false);
    await mid.run();
    expect((await mid.get()).speakers?.state).toBe('done');
    expect(mid.diarizer.called).toEqual([0, 1, 2]);
  });

  it('retries once in the same run', async () => {
    const t = await setup({ diarizer: { failOnTries: [1] } });
    await t.run();
    const rec = await t.get();
    expect(rec.speakers).toMatchObject({ state: 'done', tries: 2, where: 'phone' });
  });

  it('fails after two tries', async () => {
    const t = await setup({ diarizer: { failOnTries: [1, 2] } });
    await expect(t.run()).resolves.toBeUndefined();
    const rec = await t.get();
    expect(rec.stage).toBe('queued');
    expect(rec.speakers).toMatchObject({ state: 'failed', where: 'server', tries: 2 });
    expect(rec.speakers?.error).toContain('failed');
  });

  it('abort keeps the try count', async () => {
    const t = await setup({ row: rowWithSpeakers('running', { speakers: { tries: 1 } }) });
    const controller = new AbortController();
    controller.abort();
    await expect(t.run(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    const rec = await t.get();
    expect(rec.speakers).toMatchObject({ state: 'running', tries: 1 });
    expect(rec.stage).toBe('queued');
  });

  it('skips when the setting is off', async () => {
    const t = await setup({ onPhone: false });
    await t.run();
    const rec = await t.get();
    expect(rec.speakers).toMatchObject({ state: 'skipped', reason: 'off' });
    expect(rec.stage).toBe('queued');
    expect(t.diarizer.calls).toBe(0);
  });

  it('skips when models are missing', async () => {
    const models = {
      ...createFakeModelStore(),
      state: () => ({ status: 'missing' as const, progress: 0 }),
    };
    const t = await setup({ models });
    await t.run();
    const rec = await t.get();
    expect(rec.speakers).toMatchObject({ state: 'skipped', reason: 'no_models' });
    expect(rec.stage).toBe('queued');
    expect(t.diarizer.calls).toBe(0);
  });

  it('skips when the engine is unavailable', async () => {
    const t = await setup({ available: false });
    await t.run();
    expect((await t.get()).speakers).toMatchObject({ state: 'skipped', reason: 'unavailable' });
    expect(t.diarizer.calls).toBe(0);
  });

  it('skips a phone below the minimum RAM', async () => {
    tuning.minRam = 4_000_000_000;
    try {
      const slow = await setup({ deviceRamBytes: 2_000_000_000 });
      await slow.run();
      expect((await slow.get()).speakers).toMatchObject({ state: 'skipped', reason: 'too_slow' });
      expect(slow.diarizer.calls).toBe(0);
    } finally {
      tuning.minRam = 0;
    }
    const fine = await setup({ deviceRamBytes: 1 });
    await fine.run();
    expect((await fine.get()).speakers?.state).toBe('done');
  });

  it('a done run with a matching print saves owner in the done save', async () => {
    const t = await setup({ print: ownerPrint() });
    const saves: (LocalRecording['speakers'] | undefined)[] = [];
    const update = t.repo.update.bind(t.repo);
    t.repo.update = async (id, patch) => {
      saves.push(patch.speakers);
      return update(id, patch);
    };

    await t.run();

    const finished = saves.find((s) => s?.state === 'done');
    expect(finished?.owner).toMatchObject({ number: 1 });
    expect((await t.get()).speakers?.owner?.score).toBeGreaterThan(0.9);
  });

  it('a done run without a print saves owner null over an older owner', async () => {
    const older = { number: 3, score: 0.9, modelSha: 'old' };
    const t = await setup({ row: rowWithSpeakers('pending', { speakers: { owner: older } }) });

    await t.run();

    const rec = await t.get();
    expect(rec.speakers?.state).toBe('done');
    expect(rec.speakers?.owner).toBeNull();
  });

  it('a failed or paused run leaves owner alone', async () => {
    const older = { number: 3, score: 0.9, modelSha: 'old' };
    const hot = await setup({
      print: ownerPrint(),
      row: rowWithSpeakers('pending', { speakers: { owner: older } }),
    });
    hot.thermal.set(true);
    await hot.run();
    expect((await hot.get()).stage).toBe('paused_hot');
    expect((await hot.get()).speakers?.owner).toEqual(older);

    const failing = await setup({
      print: ownerPrint(),
      row: rowWithSpeakers('pending', { speakers: { owner: older } }),
      diarizer: { failOnTries: [1, 2] },
    });
    await failing.run();
    expect((await failing.get()).speakers).toMatchObject({ state: 'failed', owner: older });
  });
});
