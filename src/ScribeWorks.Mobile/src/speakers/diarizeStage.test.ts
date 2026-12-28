import type { HeadStart } from '../core/headStart/HeadStart';
import { createFakeHeadStarts } from '../core/headStart/fakeHeadStarts';
import { describe, expect, it, vi } from 'vitest';
import { createFakeAudioDecoder } from '../core/audio/fakeAudioDecoder';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { rowWithSpeakers } from '../core/recordings/speakerRows.fixture';
import type { LocalRecording } from '../core/recordings/types';
import type { WindowResult } from '../core/speakers/Diarizer';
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
    headStarts?: ReturnType<typeof createFakeHeadStarts>;
    results?: WindowResult[];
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
  const diarizer = createFakeDiarizer(options.results ?? windowsFourSpeakers, {
    ...options.diarizer,
    available: options.available,
  });
  const windows = createMemoryWindowStore();
  const power = options.power ?? createFakePowerPolicy();
  const thermal = options.thermal ?? createFakeThermal();
  const headStarts = options.headStarts ?? createFakeHeadStarts();
  const stage = createDiarizeStage({
    headStarts,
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
  const run = async (
    signal = new AbortController().signal,
    onProgress: (fraction: number) => void = () => {},
  ) => {
    const current = (await repo.get(id)) as LocalRecording;
    await stage.run(current, { repo, signal, onProgress });
  };
  const get = async () => (await repo.get(id)) as LocalRecording;
  return { id, repo, diarizer, windows, run, get, power, thermal, stage, headStarts };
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

  it('keeps two similar voices of one window apart', async () => {
    // Two voices 0.65 alike that both spoke long in the first window; the other windows are silent.
    const results: WindowResult[] = windowsFourSpeakers.map((w) => ({
      ...w,
      turns: [],
      speakers: [],
    }));
    results[0] = {
      ...results[0]!,
      turns: [
        { startMs: 0, endMs: 150_000, local: 0 },
        { startMs: 150_000, endMs: 300_000, local: 1 },
      ],
      speakers: [
        { local: 0, centroid: [1, 0], speechMs: 150_000 },
        { local: 1, centroid: [0.65, Math.sqrt(1 - 0.65 ** 2)], speechMs: 150_000 },
      ],
    };
    const t = await setup({ results });
    await t.run();
    expect((await t.get()).speakers).toMatchObject({ state: 'done', count: 2 });
    expect((await t.repo.turns(t.id)).map((x) => x.speaker)).toEqual([1, 2]);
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

const MIN = 60_000;

function windowOf(index: number, fromMin: number, toMin: number): WindowResult {
  return {
    index,
    startMs: fromMin * MIN,
    endMs: toMin * MIN,
    turns: [{ startMs: fromMin * MIN, endMs: toMin * MIN, local: 0 }],
    speakers: [{ local: 0, centroid: [1, 0, 0, 0], speechMs: (toMin - fromMin) * MIN }],
  };
}

function headStartOf(windows: WindowResult[], overrides: Partial<HeadStart> = {}): HeadStart {
  return {
    version: 1,
    recordingId: 'ext-1',
    cut: 'turns',
    windows,
    modelId: 'parakeet',
    pieces: [],
    coveredToMs: windows.at(-1)?.endMs ?? 0,
    decodeMs: 0,
    vocabularyHints: false,
    ...overrides,
  };
}

const live = (...ends: number[]) =>
  ends.map((end, i) => {
    const startMs = i === 0 ? 0 : ends[i - 1]!;
    return {
      ...windowOf(i, 0, 1),
      startMs,
      endMs: end,
      turns: [{ startMs, endMs: end, local: 0 }],
    };
  });
const rowOf = (minutes: number) => rowWithSpeakers('pending', { durationMs: minutes * MIN });

// The windows the engine is asked for, as the stage passes them.
function spyOnWindows(diarizer: { diarizeWindow: (...args: never[]) => unknown }) {
  const asked: { index: number; startMs: number; endMs: number }[] = [];
  const original = diarizer.diarizeWindow as (
    window: { index: number; startMs: number; endMs: number },
    ...rest: unknown[]
  ) => unknown;
  (diarizer as { diarizeWindow: unknown }).diarizeWindow = (
    window: { index: number; startMs: number; endMs: number },
    ...rest: unknown[]
  ) => {
    asked.push({ index: window.index, startMs: window.startMs, endMs: window.endMs });
    return original(window, ...rest);
  };
  return asked;
}

describe('diarize stage after a head start', () => {
  const results = [windowOf(0, 0, 10), windowOf(1, 10, 20), windowOf(2, 10, 12)];

  it('Diarize_WithTwoLiveWindows_FindsOnlyTheRest', async () => {
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf(live(5 * MIN, 10 * MIN)) });
    const t = await setup({ row: rowOf(12), headStarts, results });
    const asked = spyOnWindows(t.diarizer);
    await t.run();
    expect(asked).toEqual([{ index: 2, startMs: 600_000, endMs: 720_000 }]);
    expect((await t.windows.load(t.id)).map((w) => [w.index, w.startMs, w.endMs])).toEqual([
      [0, 0, 300_000],
      [1, 300_000, 600_000],
      [2, 600_000, 720_000],
    ]);
    expect((await t.get()).speakers).toMatchObject({ state: 'done' });
    expect(headStarts.finishes).toEqual(['ext-1']);
    expect(headStarts.clears).toEqual([]);
  });

  it('Diarize_WhenLiveWindowsCoverAll_OnlyJoins', async () => {
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf(live(5 * MIN, 10 * MIN)) });
    const t = await setup({ row: rowOf(10), headStarts, results });
    await t.run();
    expect(t.diarizer.calls).toBe(0);
    expect((await t.get()).speakers).toMatchObject({ state: 'done', count: 1 });
    expect(await t.repo.turns(t.id)).toHaveLength(2);
    expect(headStarts.clears).toEqual([]);
  });

  it('Diarize_WhenWindowsHaveAGap_StartsFromNothing', async () => {
    const gap = [windowOf(0, 0, 5), windowOf(1, 6, 10)];
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf(gap) });
    const t = await setup({ row: rowOf(10), headStarts, results });
    const asked = spyOnWindows(t.diarizer);
    await t.run();
    expect(asked).toEqual([{ index: 0, startMs: 0, endMs: 600_000 }]);
    expect(headStarts.clears).toEqual(['ext-1']);
    expect((await t.windows.load(t.id)).map((w) => w.endMs)).toEqual([600_000]);
  });

  it('starts from nothing when the windows run past the recording', async () => {
    const long = headStartOf(live(5 * MIN, 10 * MIN + 501));
    const headStarts = createFakeHeadStarts({ 'ext-1': long });
    const t = await setup({ row: rowOf(10), headStarts, results });
    await t.run();
    expect(t.diarizer.called).toEqual([0]);
    expect(headStarts.clears).toEqual(['ext-1']);

    const close = createFakeHeadStarts({ 'ext-1': headStartOf(live(5 * MIN, 10 * MIN + 500)) });
    const u = await setup({ row: rowOf(10), headStarts: close, results });
    await u.run();
    expect(u.diarizer.calls).toBe(0);
    expect(close.clears).toEqual([]);
  });

  it('Diarize_WhenRowHasWindows_NeverAsksForAHeadStart', async () => {
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf(live(5 * MIN, 10 * MIN)) });
    const t = await setup({ row: rowOf(25), headStarts });
    await t.windows.append(t.id, windowsFourSpeakers[0]!);
    await t.run();
    expect(t.diarizer.called).toEqual([1, 2]);
    expect(headStarts.finishes).toEqual([]);
    expect(headStarts.clears).toEqual([]);
  });

  it('asks for a head start on a row with none saved, and a record with no windows is left alone', async () => {
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf([]) });
    const t = await setup({ headStarts });
    await t.run();
    expect(headStarts.finishes).toEqual(['ext-1']);
    expect(headStarts.clears).toEqual([]);
    expect(t.diarizer.called).toEqual([0, 1, 2]);
  });

  it('Diarize_WhenAbortedWhileWaiting_LeavesTheRowUnchanged', async () => {
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf(live(5 * MIN, 10 * MIN)) });
    const release = headStarts.holdFinish();
    const t = await setup({ row: rowOf(12), headStarts, results });
    const before = await t.get();
    const saves: unknown[] = [];
    const update = t.repo.update.bind(t.repo);
    t.repo.update = async (id, patch) => {
      saves.push(patch);
      return update(id, patch);
    };
    const controller = new AbortController();
    const running = t.run(controller.signal);
    const outcome = expect(running).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(headStarts.finishes).toEqual(['ext-1']));
    controller.abort();
    await outcome;
    release();
    expect(await t.get()).toEqual(before);
    expect(saves).toEqual([]);
    expect(await t.windows.load(t.id)).toEqual([]);
    expect(t.diarizer.calls).toBe(0);
    expect(headStarts.clears).toEqual([]);
  });

  it('Diarize_WhenDeletedWhileWaiting_SavesNothing', async () => {
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf(live(5 * MIN, 10 * MIN)) });
    const release = headStarts.holdFinish();
    const t = await setup({ row: rowOf(12), headStarts, results });
    const saves: unknown[] = [];
    const update = t.repo.update.bind(t.repo);
    t.repo.update = async (id, patch) => {
      saves.push(patch);
      return update(id, patch);
    };
    const running = t.run();
    await vi.waitFor(() => expect(headStarts.finishes).toEqual(['ext-1']));
    await t.repo.softDelete(t.id);
    const deletedAt = (await t.get()).deletedAt;
    expect(deletedAt).toBeDefined();
    release();
    await running;
    expect(saves).toEqual([]);
    expect(await t.windows.load(t.id)).toEqual([]);
    expect(t.diarizer.calls).toBe(0);
    expect((await t.get()).speakers?.state).toBe('pending');
  });

  it('Diarize_WithAnUnreadableWindowsFile_EndsAsOnMain', async () => {
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf(live(5 * MIN, 10 * MIN)) });
    const t = await setup({ row: rowOf(10), headStarts, results });
    t.windows.load = async () => {
      throw new Error('Unexpected end of JSON');
    };
    await expect(t.run()).resolves.toBeUndefined();
    const rec = await t.get();
    expect(rec.stage).toBe('queued');
    expect(rec.speakers).toMatchObject({ state: 'failed', where: 'server', tries: 2 });
    expect(headStarts.finishes).toEqual([]);
    expect(headStarts.clears).toEqual([]);
    expect(t.diarizer.calls).toBe(0);
  });

  it('Diarize_WhenTheHeadStartCannotBeStored_GoesOnWithout', async () => {
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf(live(5 * MIN, 10 * MIN)) });
    const t = await setup({ row: rowOf(12), headStarts, results });
    const asked = spyOnWindows(t.diarizer);
    const append = t.windows.append.bind(t.windows);
    let calls = 0;
    t.windows.append = async (id, window) => {
      if (++calls === 2) throw new Error('No space left on device');
      return append(id, window);
    };
    await t.run();
    expect(calls).toBeGreaterThan(2);
    expect(asked.map((w) => w.index)).toEqual([0, 1]);
    expect(asked).toEqual([
      { index: 0, startMs: 0, endMs: 600_000 },
      { index: 1, startMs: 600_000, endMs: 720_000 },
    ]);
    expect(headStarts.clears).toEqual(['ext-1']);
    const rec = await t.get();
    expect(rec.speakers).toMatchObject({ state: 'done', tries: 1 });
    expect(rec.speakers?.error).toBeUndefined();
    expect((await t.windows.load(t.id)).map((w) => w.endMs)).toEqual([600_000, 1_200_000]);
  });

  it('Diarize_ResumesARowOf10MinuteWindows', async () => {
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf(live(5 * MIN, 10 * MIN)) });
    const t = await setup({ row: rowOf(25), headStarts });
    const asked = spyOnWindows(t.diarizer);
    await t.windows.append(t.id, windowsFourSpeakers[0]!);
    await t.run();
    expect(asked).toEqual([
      { index: 1, startMs: 600_000, endMs: 1_200_000 },
      { index: 2, startMs: 1_200_000, endMs: 1_500_000 },
    ]);
    expect((await t.get()).speakers).toMatchObject({ state: 'done', count: 4 });
  });

  it('resumes after 5 minute windows with 10 minute ones from where they end', async () => {
    const mixed = [windowOf(0, 0, 5), windowOf(1, 5, 15), windowOf(2, 15, 25)];
    const t = await setup({ row: rowOf(25), results: mixed });
    const asked = spyOnWindows(t.diarizer);
    await t.windows.append(t.id, windowOf(0, 0, 5));
    await t.run();
    expect(asked).toEqual([
      { index: 1, startMs: 300_000, endMs: 900_000 },
      { index: 2, startMs: 900_000, endMs: 1_500_000 },
    ]);
  });

  it('Diarize_ProgressStartsAtTheCoveredShare', async () => {
    const headStarts = createFakeHeadStarts({ 'ext-1': headStartOf(live(5 * MIN, 10 * MIN)) });
    const t = await setup({ row: rowOf(12), headStarts, results });
    const seen: number[] = [];
    await t.run(undefined, (fraction) => seen.push(fraction));
    expect(seen[0]).toBeCloseTo(10 / 12);
    expect(seen.at(-1)).toBe(1);
    expect(seen.every((p, i) => i === 0 || p >= seen[i - 1]!)).toBe(true);

    const plain = await setup({ row: rowOf(12), results });
    const first: number[] = [];
    await plain.run(undefined, (fraction) => first.push(fraction));
    expect(first[0]).toBeCloseTo(10 / 12);
  });
});
