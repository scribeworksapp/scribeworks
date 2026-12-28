import { windowSimilarVoices } from '../core/speakers/windows.fixture';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LockCardNative, RecorderStatus } from '../../modules/lock-card';
import type {
  HeadStart,
  HeadStartPiece,
  HeadStartRunner,
  HeadStartStore,
} from '../core/headStart/HeadStart';
import { createFakeHeadStartRules } from '../core/headStart/fakeHeadStartRules';
import {
  createFakeLiveJobs,
  type FakeLiveJobs,
  type FakeLiveJobsScript,
} from '../core/headStart/fakeLiveJobs';
import type { LiveJobs } from '../core/headStart/LiveJobs';
import { createMemoryHeadStartStore } from '../core/headStart/memoryHeadStartStore';
import { createFakeLockCard, type FakeLockCard } from '../core/recorder/fakeLockCard';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { WindowResult } from '../core/speakers/Diarizer';
import { createFakeModelStore } from '../core/transcribe/fakeTranscribe';
import type { HostEnv } from '../lockedSync/host';
import type { HeadStartsDeps } from '../services/headStarts';
import { createStoredSpeakerSettings } from '../speakers/storedSpeakerSettings';
import { createHeadStartRunner } from './headStartRunner';

const WINDOW = 300_000;
const MODEL = 'parakeet-tdt-0.6b-int8';
const env: HostEnv = {
  platform: 'android',
  appState: () => 'active',
  onAppState: () => () => undefined,
  onNetwork: () => () => undefined,
  now: () => 0,
};

const piece = (startMs: number, endMs: number, text = 'words'): HeadStartPiece => ({
  startMs,
  endMs,
  text,
  levelDb: -20,
  codes: ['en'],
});
const abortSignal = () => new AbortController().signal;
// Everything the fakes do is a promise, so a macrotask turn lets all of it run.
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

interface Options {
  script?: FakeLiveJobsScript;
  speakersOn?: boolean;
  speakerModelsReady?: boolean;
  store?: HeadStartStore;
  jobs?: (inner: FakeLiveJobs, lockCard: FakeLockCard) => LiveJobs;
  lockCard?: (lockCard: FakeLockCard) => LockCardNative;
  mayRun?: boolean;
  settingsFile?: Promise<{ onPhone: boolean }>;
  languages?: () => never[];
}

async function setup(options: Options = {}) {
  const fakeCard = createFakeLockCard();
  await fakeCard.setLiveCopyEnabled(true);
  const lockCard = options.lockCard ? options.lockCard(fakeCard) : fakeCard;
  const rules = createFakeHeadStartRules(options.mayRun ?? true);
  const fakeJobs = createFakeLiveJobs(options.script);
  const jobs = options.jobs ? options.jobs(fakeJobs, fakeCard) : fakeJobs;
  const store = options.store ?? createMemoryHeadStartStore();
  const models = createFakeModelStore();
  await models.select(MODEL);
  const speakerModels = createFakeModelStore();
  if (options.speakerModelsReady === false) {
    speakerModels.state = () => ({ status: 'missing', progress: 0 });
  }
  const speakerSettings = createStoredSpeakerSettings({
    load: () => options.settingsFile ?? Promise.resolve({ onPhone: options.speakersOn ?? true }),
    save: async () => undefined,
  });
  const repo = createMemoryRepo();
  const languages = vi.fn(options.languages ?? (() => []));
  const deps: HeadStartsDeps = {
    lockCard,
    repo,
    rules,
    jobs,
    store,
    models,
    speakerModels,
    speakerSettings,
    languages,
  };
  const runner = createHeadStartRunner(deps);
  return {
    card: fakeCard,
    rules,
    jobs: fakeJobs,
    store,
    models,
    repo,
    runner,
    languages,
    deps,
    start: () => runner.start(env),
  };
}

const finishOf = (runner: HeadStartRunner, id: string) => runner.finish(id, abortSignal());

describe('headStartRunner', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  it('Runner_After10Minutes_HasTwoWindowsAndTheirPieces', async () => {
    const t = await setup({
      script: { advances: [[piece(0, 290_000, 'first')], [piece(300_000, 590_000, 'second')]] },
    });
    t.start();
    const { id } = await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    t.card.advance(WINDOW);
    await settle();
    await t.card.stop();

    expect(
      t.jobs.calls.map((c) =>
        c.kind === 'findSpeakers' ? `find ${c.window.index}` : `advance ${c.toMs}`,
      ),
    ).toEqual(['find 0', 'advance 300000', 'find 1', 'advance 600000']);
    const saved = await finishOf(t.runner, id!);
    expect(saved).toMatchObject({
      version: 1,
      recordingId: id,
      cut: 'turns',
      modelId: MODEL,
      coveredToMs: 590_000,
    });
    expect(saved?.windows.map((w) => [w.index, w.startMs, w.endMs])).toEqual([
      [0, 0, WINDOW],
      [1, WINDOW, 2 * WINDOW],
    ]);
    expect(saved?.pieces.map((p) => p.text)).toEqual(['first', 'second']);
    const second = t.jobs.calls[3];
    expect(second.kind === 'advance' && second.turns).toEqual([]);
  });

  it('Runner_CutsSimilarVoicesApart', async () => {
    // Two voices 0.65 alike that both spoke long in one window.
    const window0: WindowResult = {
      index: 0,
      startMs: 0,
      endMs: WINDOW,
      turns: [
        { startMs: 0, endMs: 150_000, local: 0 },
        { startMs: 150_000, endMs: WINDOW, local: 1 },
      ],
      speakers: [
        { local: 0, centroid: [1, 0], speechMs: 150_000 },
        { local: 1, centroid: [0.65, Math.sqrt(1 - 0.65 ** 2)], speechMs: 150_000 },
      ],
    };
    const t = await setup({
      script: { windows: { 0: window0 }, advances: [[piece(0, 290_000)]] },
    });
    t.start();
    await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    await t.card.stop();

    const advance = t.jobs.calls[1];
    expect(advance.kind === 'advance' && advance.turns).toEqual([
      { startMs: 0, endMs: 150_000, speaker: 1 },
      { startMs: 150_000, endMs: WINDOW, speaker: 2 },
    ]);
  });

  it('Runner_CutsAtAJoinThatLeavesOutTheFold', async () => {
    const store = createMemoryHeadStartStore();
    const t = await setup({ store });
    const { id } = await t.card.start();
    // A second voice nothing like the first, with less speech than the fold keeps.
    await store.save({
      version: 1,
      recordingId: id!,
      cut: 'turns',
      windows: [
        {
          index: 0,
          startMs: 0,
          endMs: WINDOW,
          turns: [
            { startMs: 0, endMs: 2000, local: 0 },
            { startMs: 2000, endMs: WINDOW, local: 1 },
          ],
          speakers: [
            { local: 0, centroid: [1, 0], speechMs: 2000 },
            { local: 1, centroid: [0, 1], speechMs: WINDOW - 2000 },
          ],
        },
      ],
      modelId: MODEL,
      pieces: [],
      coveredToMs: 0,
      decodeMs: 0,
      vocabularyHints: false,
    });
    t.card.advance(WINDOW);
    t.start();
    await settle();

    const advance = t.jobs.calls[0]!;
    if (advance.kind !== 'advance') throw new Error('No advance.');
    expect(advance.cutTurns?.map((turn) => turn.speaker)).toEqual([1, 2]);
  });

  it.each([
    ['parakeet-tdt-0.6b-int8', [1, 1]],
    ['whisper-small', undefined],
  ])('Runner_CarryingOnARecord_%s_PassesTheCutsOfThatModel', async (model, cutSpeakers) => {
    const store = createMemoryHeadStartStore();
    const t = await setup({ store });
    await t.models.select(model);
    const { id } = await t.card.start();
    await store.save({
      version: 1,
      recordingId: id!,
      cut: 'turns',
      windows: [windowSimilarVoices(150_000, WINDOW)],
      modelId: model,
      pieces: [],
      coveredToMs: 0,
      decodeMs: 0,
      vocabularyHints: false,
    });
    t.card.advance(WINDOW);
    t.start();
    await settle();

    const advance = t.jobs.calls[0]!;
    if (advance.kind !== 'advance') throw new Error('No advance.');
    expect(advance.turns?.map((turn) => turn.speaker)).toEqual([1, 2]);
    expect(advance.cutTurns?.map((turn) => turn.speaker)).toEqual(cutSpeakers);
  });

  it('Runner_WhenOpenedLate_CatchesUp', async () => {
    const t = await setup({ script: { advances: [[piece(0, 590_000)]] } });
    const { id } = await t.card.start();
    t.card.advance(2 * WINDOW);
    expect(t.card.getLiveAudio()?.readyMs).toBe(2 * WINDOW);
    t.start();
    await settle();
    await t.card.stop();

    expect(t.jobs.calls.map((c) => c.kind)).toEqual(['findSpeakers', 'findSpeakers', 'advance']);
    const saved = await finishOf(t.runner, id!);
    expect(saved?.windows).toHaveLength(2);
    expect(saved?.coveredToMs).toBe(590_000);
  });

  it('Runner_WhenOpenedLate_CarriesOnAnEarlierRecordOfTheSameModel', async () => {
    const store = createMemoryHeadStartStore();
    const t = await setup({ store, script: { advances: [[piece(300_000, 590_000, 'new')]] } });
    const { id } = await t.card.start();
    const window0: WindowResult = { index: 0, startMs: 0, endMs: WINDOW, turns: [], speakers: [] };
    await store.save({
      version: 1,
      recordingId: id!,
      cut: 'turns',
      windows: [window0],
      modelId: MODEL,
      pieces: [piece(0, 290_000, 'old')],
      coveredToMs: 290_000,
      decodeMs: 5,
      vocabularyHints: false,
    });
    t.card.advance(2 * WINDOW);
    t.start();
    await settle();

    expect(t.jobs.calls[0]).toMatchObject({ kind: 'findSpeakers', window: { index: 1 } });
    expect(t.jobs.calls[1]).toMatchObject({ kind: 'advance', fromMs: 290_000, toMs: 2 * WINDOW });
    const saved = await store.load(id!);
    expect(saved?.pieces.map((p) => p.text)).toEqual(['old', 'new']);
    expect(saved?.decodeMs).toBe(5);
  });

  it('Runner_WhenRulesSayNo_DoesNothing', async () => {
    const t = await setup({ mayRun: false });
    t.start();
    await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    expect(t.rules.refreshes).toBeGreaterThan(0);
    expect(t.jobs.calls).toEqual([]);

    t.rules.set(true);
    t.card.advance(30_000);
    await settle();
    expect(t.jobs.calls.map((c) => c.kind)).toEqual(['findSpeakers', 'advance']);

    t.rules.set(false);
    t.card.advance(WINDOW);
    await settle();
    expect(t.jobs.calls).toHaveLength(2);

    t.rules.set(true);
    t.card.advance(30_000);
    await settle();
    expect(t.jobs.calls.map((c) => c.kind)).toEqual([
      'findSpeakers',
      'advance',
      'findSpeakers',
      'advance',
    ]);
  });

  it('Runner_WhenCopyEnds_ClearsTheRecord', async () => {
    const t = await setup();
    t.start();
    const { id } = await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    expect(await t.store.ids()).toEqual([id]);

    t.card.endLiveCopy('failed');
    await settle();
    expect(await t.store.ids()).toEqual([]);
    expect(await finishOf(t.runner, id!)).toBeNull();
  });

  it('Runner_WhenCopyEndsAsDriftedAfterTheRecorderIsIdle_ClearsTheRecord', async () => {
    const t = await setup();
    t.start();
    const { id } = await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    expect(await t.store.ids()).toEqual([id]);

    // Native's order at Stop: the recorder is idle and the stop still hidden when the copy's end is told.
    const seen: string[] = [];
    t.card.addListener('onLiveAudioEnded', () => seen.push(t.card.getStatus().phase));
    t.card.stopLikeNative({ drifted: true });
    await settle();

    expect(seen).toEqual(['idle']);
    expect(await t.store.ids()).toEqual([]);
    expect(await finishOf(t.runner, id!)).toBeNull();
  });

  it('Runner_WhenCopyEnds_LogsTheIdAndTheReasonOnce', async () => {
    const t = await setup();
    t.start();
    const { id } = await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    expect(warn).not.toHaveBeenCalled();

    t.card.endLiveCopy('drifted');
    await settle();
    expect(warn.mock.calls).toEqual([[`Head start copy of ${id} ended: drifted`]]);
  });

  it('Runner_WhenJobThrows_KeepsWhatWasSaved', async () => {
    const t = await setup({
      script: { advances: [[piece(0, 290_000, 'secret words')]] },
      jobs: (inner) => ({
        findSpeakers: inner.findSpeakers,
        transcription(modelId, fromMs) {
          const real = inner.transcription(modelId, fromMs);
          let n = 0;
          return {
            advance: async (input) => {
              if (++n === 2) throw new Error('engine failed');
              return real.advance(input);
            },
          };
        },
      }),
    });
    t.start();
    const { id } = await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    t.card.advance(WINDOW);
    await settle();
    t.card.advance(WINDOW);
    await settle();

    expect(t.jobs.calls.map((c) => c.kind)).toEqual(['findSpeakers', 'advance', 'findSpeakers']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0].join(' ')).toContain('engine failed');
    expect(warn.mock.calls[0].join(' ')).not.toContain('secret words');
    await t.card.stop();
    const saved = await finishOf(t.runner, id!);
    expect(saved?.pieces.map((p) => p.text)).toEqual(['secret words']);
    expect(saved?.windows).toHaveLength(2);
  });

  it.each([
    ['speakers are off', { speakersOn: false }],
    ['their models are missing', { speakerModelsReady: false }],
  ])('Runner_WhenSpeakersOff_CutsNone (%s)', async (_name, options) => {
    const t = await setup({ ...options, script: { advances: [[piece(0, 290_000)]] } });
    t.start();
    const { id } = await t.card.start();
    t.card.advance(WINDOW + 100_000);
    await settle();
    await t.card.stop();

    expect(t.jobs.calls).toHaveLength(1);
    expect(t.jobs.calls[0]).toMatchObject({ kind: 'advance', toMs: WINDOW, turns: undefined });
    const saved = await finishOf(t.runner, id!);
    expect(saved).toMatchObject({ cut: 'none', windows: [], coveredToMs: 290_000 });
  });

  it('Runner_WhenSpeakersOff_CutsNone: the choice is made once per recording', async () => {
    const t = await setup({ speakersOn: false });
    t.start();
    await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    await t.deps.speakerSettings.set({ onPhone: true });
    t.card.advance(WINDOW);
    await settle();
    expect(t.jobs.calls.map((c) => c.kind)).toEqual(['advance', 'advance']);
  });

  it('Runner_WaitsForTheSpeakerSettingsFile_BeforeChoosingTheCut', async () => {
    let fileRead: (value: { onPhone: boolean }) => void = () => undefined;
    const t = await setup({
      settingsFile: new Promise((resolve) => (fileRead = resolve)),
    });
    t.start();
    await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    expect(t.jobs.calls).toEqual([]);

    fileRead({ onPhone: false });
    await settle();
    t.card.advance(30_000);
    await settle();
    expect(t.jobs.calls.map((c) => c.kind)).toEqual(['advance']);
  });

  it('Runner_WhenModelChanges_StopsTranscribing', async () => {
    const t = await setup({
      script: { advances: [[piece(0, 290_000)], [piece(300_000, 590_000)]] },
    });
    t.start();
    const { id } = await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    await t.models.select('sense-voice-small');
    t.card.advance(WINDOW);
    await settle();
    await t.card.stop();

    expect(t.jobs.calls.map((c) => c.kind)).toEqual(['findSpeakers', 'advance', 'findSpeakers']);
    const saved = await finishOf(t.runner, id!);
    expect(saved).toMatchObject({ modelId: MODEL, coveredToMs: 290_000 });
    expect(saved?.windows).toHaveLength(2);
  });

  it('Runner_WhenModelChanges_ACopyFromBeforeIsNotCarriedOn', async () => {
    const store = createMemoryHeadStartStore();
    const t = await setup({ store });
    const { id } = await t.card.start();
    await store.save({
      version: 1,
      recordingId: id!,
      cut: 'turns',
      windows: [{ index: 0, startMs: 0, endMs: WINDOW, turns: [], speakers: [] }],
      modelId: 'sense-voice-small',
      pieces: [piece(0, 290_000)],
      coveredToMs: 290_000,
      decodeMs: 0,
      vocabularyHints: false,
    });
    t.card.advance(2 * WINDOW);
    t.start();
    await settle();
    expect(t.jobs.calls.map((c) => c.kind)).toEqual(['findSpeakers']);
  });

  describe('clean-up at start', () => {
    const record = (recordingId: string): HeadStart => ({
      version: 1,
      recordingId,
      cut: 'none',
      windows: [],
      modelId: MODEL,
      pieces: [],
      coveredToMs: 0,
      decodeMs: 0,
      vocabularyHints: false,
    });

    it('Runner_AtStart_ClearsRecordsOfNothing', async () => {
      const t = await setup();
      const copy = (await t.card.start()).id!;
      t.card.kill();
      const pending = (await t.card.start()).id!;
      t.card.kill();
      await t.card.recoverLiveCopy(pending);
      const running = (await t.card.start()).id!;
      await t.repo.add({
        sourceKind: 'mic',
        sourceName: 'Phone',
        externalId: 'row',
        title: 'A row',
        recordedAt: '2026-12-23T00:00:00Z',
        durationMs: 1000,
        audioUri: null,
        mimeType: 'audio/m4a',
      });
      for (const id of [running, copy, pending, 'row', 'nothing']) await t.store.save(record(id));
      expect(await t.store.ids()).toHaveLength(5);

      t.start();
      await settle();
      expect((await t.store.ids()).sort()).toEqual([copy, pending, 'row', running].sort());
    });

    it('Runner_AtStart_KeepsOneThatMovesFromCopyToPendingStopToRow', async () => {
      // A recording moves from running to copy to pending stop to row, so each is asked for in that order.
      const asked: string[] = [];
      const t = await setup({
        lockCard: (card) => ({
          ...card,
          liveCopies: async () => {
            asked.push('liveCopies');
            return [];
          },
          pendingStops: async () => {
            asked.push('pendingStops');
            return [];
          },
        }),
      });
      const moving = 'moving';
      t.repo.hasExternalId = async (kind, id) => {
        asked.push('hasExternalId');
        return kind === 'mic' && id === moving;
      };
      await t.store.save(record(moving));
      t.start();
      await settle();

      expect(asked).toEqual(['liveCopies', 'pendingStops', 'hasExternalId']);
      expect(await t.store.ids()).toEqual([moving]);
    });
  });

  describe('races', () => {
    it('Runner_NewRecordingStatusBeforeOldOnStopped_IsNotADiscard', async () => {
      let hold = false;
      const queued: (() => void)[] = [];
      const t = await setup({
        lockCard: (card) =>
          ({
            ...card,
            // onStopped is held back while `hold` is set, so a new recording's status comes first.
            addListener(event: string, listener: (value: never) => void) {
              const add = card.addListener as (e: string, l: unknown) => { remove(): void };
              if (event !== 'onStopped') return add(event, listener);
              return add(event, (stop: never) => {
                if (hold) queued.push(() => listener(stop));
                else listener(stop);
              });
            },
          }) as LockCardNative,
      });
      t.start();
      const { id: first } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      hold = true;
      await t.card.stop();
      const { id: second } = await t.card.start();
      await settle();
      expect(queued).toHaveLength(1);
      expect(await t.store.ids()).toEqual([first]);

      queued.forEach((deliver) => deliver());
      await settle();
      expect(second).not.toBe(first);
      expect((await finishOf(t.runner, first!))?.windows).toHaveLength(1);
    });

    it('Runner_WhenRecordingIsDiscarded_ClearsTheRecord', async () => {
      const t = await setup();
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      expect(await t.store.ids()).toEqual([id]);
      await t.card.discard();
      await settle();
      expect(await t.store.ids()).toEqual([]);
    });

    it('Runner_StopDuringASpeakerWindow_FinishesTheWindowAndStarts_NothingNew', async () => {
      const t = await setup({ script: { advances: [[piece(0, 290_000)]] } });
      const release = t.jobs.hold('running');
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      expect(t.jobs.calls).toHaveLength(1);
      await t.card.stop();
      const finishing = finishOf(t.runner, id!);
      await settle();
      release();
      const saved = await finishing;

      expect(saved?.windows).toHaveLength(1);
      expect(saved?.pieces).toEqual([]);
      expect(t.jobs.calls).toHaveLength(1);
    });

    it('Runner_StopDuringAnAdvance_KeepsTheFirstPiece', async () => {
      const t = await setup({
        speakersOn: false,
        script: {
          advances: [[piece(0, 100_000), piece(100_000, 200_000), piece(200_000, 290_000)]],
        },
      });
      const release = t.jobs.hold('running');
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      expect(t.jobs.calls).toHaveLength(1);
      await t.card.stop();
      release();
      const saved = await finishOf(t.runner, id!);

      expect(saved?.pieces).toHaveLength(1);
      expect(saved?.coveredToMs).toBe(100_000);
      expect(t.jobs.calls).toHaveLength(1);
    });

    it.each(['a speaker window', 'an advance'])(
      'Runner_StopWhileJobWaitsForTheTurn_NeverRuns (%s)',
      async (which) => {
        const t = await setup({
          speakersOn: which === 'a speaker window',
          script: { advances: [[piece(0, 290_000)]] },
        });
        const release = t.jobs.hold('start');
        t.start();
        const { id } = await t.card.start();
        t.card.advance(WINDOW);
        await settle();
        await t.card.stop();
        release();
        await settle();

        expect(await finishOf(t.runner, id!)).toBeNull();
        expect(t.jobs.calls).toHaveLength(1);
        const call = t.jobs.calls[0];
        expect(call.kind === 'findSpeakers' ? call.ran : call.pieces).toBe(
          call.kind === 'findSpeakers' ? false : 0,
        );
      },
    );

    it('Runner_StopBetweenAJobsEndAndItsSave_StillSavesIt', async () => {
      const t = await setup({
        script: { advances: [[piece(0, 290_000)]] },
        jobs: (inner, card) => ({
          transcription: inner.transcription,
          async findSpeakers(...args) {
            const found = await inner.findSpeakers(...args);
            await card.stop();
            return found;
          },
        }),
      });
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();

      const saved = await finishOf(t.runner, id!);
      expect(saved?.windows).toHaveLength(1);
      expect(t.jobs.calls.map((c) => c.kind)).toEqual(['findSpeakers']);
    });

    it.each([
      ['discard', 'a speaker window'],
      ['discard', 'an advance'],
      ['clear', 'a speaker window'],
      ['clear', 'an advance'],
    ] as const)('Runner_%s_During%s_ItsLateResultDoesNotBringTheRecordBack', async (how, job) => {
      const t = await setup({
        speakersOn: job === 'a speaker window',
        script: { advances: [[piece(0, 290_000)], [piece(300_000, 590_000)]] },
      });
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      expect(await t.store.ids()).toEqual([id]);
      const before = t.jobs.calls.length;
      const release = t.jobs.hold('running');
      t.card.advance(WINDOW);
      await settle();
      expect(t.jobs.calls).toHaveLength(before + 1);

      if (how === 'discard') await t.card.discard();
      else await t.runner.clear(id!);
      await settle();
      expect(await t.store.ids()).toEqual([]);
      release();
      await settle();

      expect(await t.store.ids()).toEqual([]);
      expect(t.jobs.calls).toHaveLength(before + 1);
      expect(await finishOf(t.runner, id!)).toBeNull();
    });

    it('Runner_WhenTheRecordingLeaves_NoJobStartsBeforeTheRecorderHasAnswered', async () => {
      let answer: () => void = () => undefined;
      const t = await setup({
        lockCard: (card) => ({
          ...card,
          pendingStops: async () => {
            await new Promise<void>((resolve) => (answer = resolve));
            return card.pendingStops();
          },
        }),
      });
      const release = t.jobs.hold('running');
      t.start();
      await t.card.start();
      t.card.advance(2 * WINDOW);
      await settle();
      expect(t.jobs.calls).toHaveLength(1);

      await t.card.discard();
      release();
      await settle();
      expect(t.jobs.calls).toHaveLength(1);

      answer();
      await settle();
      expect(await t.store.ids()).toEqual([]);
    });

    it('Runner_WhenTheRecorderStillHasTheRecording_TheMarkThatItLeftIsTakenOff', async () => {
      let status: (value: RecorderStatus) => void = () => undefined;
      const t = await setup({
        lockCard: (card) =>
          ({
            ...card,
            addListener(event: string, listener: (value: never) => void) {
              const add = card.addListener as (e: string, l: unknown) => { remove(): void };
              if (event === 'onStatus') status = listener as (value: RecorderStatus) => void;
              return add(event, listener);
            },
          }) as LockCardNative,
      });
      t.start();
      await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      expect(t.jobs.calls).toHaveLength(2);

      status({ phase: 'idle', id: null, elapsedMs: 0, meteringDb: null, bookmarkCount: 0 });
      await settle();
      t.card.advance(WINDOW);
      await settle();
      expect(t.jobs.calls).toHaveLength(4);
    });

    it('Runner_WhenTheRecorderShowsAnotherRecording_NoAdvanceStartsAndNoLanguagesAreRead', async () => {
      let gone = false;
      const t = await setup({
        speakersOn: false,
        lockCard: (card) => ({
          ...card,
          getStatus: () =>
            gone
              ? { phase: 'idle', id: null, elapsedMs: 0, meteringDb: null, bookmarkCount: 0 }
              : card.getStatus(),
        }),
      });
      t.start();
      await t.card.start();
      gone = true;
      t.card.advance(WINDOW);
      await settle();
      expect(t.jobs.calls).toEqual([]);
      expect(t.languages).not.toHaveBeenCalled();

      gone = false;
      t.card.advance(30_000);
      await settle();
      expect(t.jobs.calls).toHaveLength(1);
    });

    it('Runner_WhenTheRecorderShowsAnotherRecording_KeepGoingSaysNo', async () => {
      let gone = false;
      const t = await setup({
        speakersOn: false,
        script: {
          advances: [[piece(0, 100_000), piece(100_000, 200_000), piece(200_000, 290_000)]],
        },
        lockCard: (card) => ({
          ...card,
          getStatus: () =>
            gone
              ? { phase: 'idle', id: null, elapsedMs: 0, meteringDb: null, bookmarkCount: 0 }
              : card.getStatus(),
        }),
      });
      const release = t.jobs.hold('running');
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      gone = true;
      release();
      await settle();
      gone = false;
      await t.card.stop();

      expect((await finishOf(t.runner, id!))?.pieces).toHaveLength(1);
    });

    it('Runner_WhenStopComesWithNoJobRunning_FinishStillGivesTheStoredRecord', async () => {
      const t = await setup();
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      await t.card.stop();
      await settle();

      expect(await t.store.ids()).toEqual([id]);
      const saved = await finishOf(t.runner, id!);
      expect(saved?.windows).toHaveLength(1);
    });

    it('Runner_ClearDuringASave_DoesNotLetTheSaveBringTheRecordBack', async () => {
      const inner = createMemoryHeadStartStore();
      let finishSave: () => void = () => undefined;
      let saving = false;
      const t = await setup({
        store: {
          ...inner,
          save: async (record) => {
            saving = true;
            await new Promise<void>((resolve) => (finishSave = resolve));
            await inner.save(record);
          },
        },
      });
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      expect(saving).toBe(true);
      const clearing = t.runner.clear(id!);
      await settle();
      finishSave();
      await clearing;
      await settle();
      expect(await inner.ids()).toEqual([]);
    });

    it('Runner_AnEventDuringAJob_MakesTheLoopLookAgainBeforeItEnds', async () => {
      const t = await setup();
      const refreshed = t.rules.refresh;
      let refreshes = 0;
      t.rules.refresh = async () => {
        await refreshed();
        if (++refreshes === 2) t.rules.set(true);
      };
      const release = t.jobs.hold('start');
      t.start();
      await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      t.rules.set(false);
      t.card.advance(30_000);
      release();
      await settle();

      expect(t.jobs.calls[0]).toMatchObject({ kind: 'findSpeakers', ran: false });
      expect(t.jobs.calls[1]).toMatchObject({ kind: 'findSpeakers', ran: true });
    });

    it('Runner_WhenKeepGoingSaysNo_TheNextAdvanceUsesANewTranscriptionFromWhereItStopped', async () => {
      const t = await setup({
        speakersOn: false,
        script: {
          advances: [[piece(0, 100_000), piece(100_000, 200_000)], [piece(100_000, 290_000)]],
        },
      });
      const release = t.jobs.hold('running');
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      t.rules.set(false);
      release();
      await settle();
      t.rules.set(true);
      t.card.advance(30_000);
      await settle();
      await t.card.stop();

      expect(t.jobs.calls.map((c) => c.kind === 'advance' && [c.fromMs, c.toMs])).toEqual([
        [0, WINDOW],
        [100_000, WINDOW],
      ]);
      const saved = await finishOf(t.runner, id!);
      expect(saved?.pieces.map((p) => p.endMs)).toEqual([100_000, 290_000]);
    });

    it('Runner_ClearWhileFinishWaits_MakesFinishGiveNull', async () => {
      const t = await setup();
      const release = t.jobs.hold('running');
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      await t.card.stop();
      const finishing = finishOf(t.runner, id!);
      await settle();
      await t.runner.clear(id!);
      expect(await finishing).toBeNull();
      release();
      await settle();
      expect(await t.store.ids()).toEqual([]);
    });

    it('Runner_SecondRecordingWhileTheFirstJobStillRuns_KeepsThemApart', async () => {
      const t = await setup();
      const release = t.jobs.hold('running');
      t.start();
      const { id: first } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      await t.card.stop();
      const { id: second } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      expect(await t.store.ids()).toEqual([second]);

      release();
      await settle();
      const one = await finishOf(t.runner, first!);
      const two = await finishOf(t.runner, second!);
      expect(one?.recordingId).toBe(first);
      expect(two?.recordingId).toBe(second);
      expect(one?.windows).toHaveLength(1);
      expect(two?.windows).toHaveLength(1);
    });

    it('Runner_FinishTwice_GivesTheSameRecord', async () => {
      const t = await setup({ script: { advances: [[piece(0, 290_000)]] } });
      const release = t.jobs.hold('running');
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      await t.card.stop();
      const both = Promise.all([finishOf(t.runner, id!), finishOf(t.runner, id!)]);
      await settle();
      release();
      const [a, b] = await both;
      expect(a).not.toBeNull();
      expect(b).toEqual(a);
      expect(await finishOf(t.runner, id!)).toEqual(a);
    });

    it('Runner_FinishWhoseSignalAborts_TheJobStillEndsAndIsSaved', async () => {
      const t = await setup();
      const release = t.jobs.hold('running');
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      await t.card.stop();
      const controller = new AbortController();
      const finishing = t.runner.finish(id!, controller.signal);
      await settle();
      controller.abort();
      await expect(finishing).rejects.toMatchObject({ name: 'AbortError' });
      await expect(t.runner.finish(id!, controller.signal)).rejects.toMatchObject({
        name: 'AbortError',
      });
      expect(await t.store.ids()).toEqual([]);

      release();
      await settle();
      expect(await t.store.ids()).toEqual([id]);
      expect((await finishOf(t.runner, id!))?.windows).toHaveLength(1);
    });

    it('Runner_WhenTheStoreFailsToRead_FinishGivesNull', async () => {
      const inner = createMemoryHeadStartStore();
      const t = await setup({
        store: {
          ...inner,
          load: async () => {
            throw new Error('disk gone');
          },
        },
      });
      await inner.save({
        version: 1,
        recordingId: 'known',
        cut: 'none',
        windows: [],
        modelId: MODEL,
        pieces: [],
        coveredToMs: 0,
        decodeMs: 0,
        vocabularyHints: false,
      });
      expect(await inner.load('known')).not.toBeNull();
      expect(await finishOf(t.runner, 'known')).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('Runner_WhenTheStoreFailsToSave_StopsWorkAndFinishGivesNull', async () => {
      const inner = createMemoryHeadStartStore();
      const t = await setup({
        store: {
          ...inner,
          save: async () => {
            throw new Error('disk full');
          },
        },
      });
      t.start();
      const { id } = await t.card.start();
      t.card.advance(WINDOW);
      await settle();
      t.card.advance(WINDOW);
      await settle();
      await t.card.stop();

      expect(t.jobs.calls.map((c) => c.kind)).toEqual(['findSpeakers']);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(await finishOf(t.runner, id!)).toBeNull();
    });
  });

  it('Runner_ReadsTheLanguagesBeforeEachAdvance_WhileTheRecordingRuns', async () => {
    const spans = [{ startMs: 0, language: 'en' }] as never[];
    const t = await setup({ languages: () => spans });
    t.start();
    await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    const call = t.jobs.calls.find((c) => c.kind === 'advance');
    expect(call?.kind === 'advance' && call.languages).toBe(spans);
    expect(t.languages).toHaveBeenCalledTimes(1);

    await t.card.stop();
    t.card.advance(WINDOW);
    await settle();
    expect(t.languages).toHaveBeenCalledTimes(1);
  });

  it('Runner_HoldsTheReturnedStopToRemoveItsListeners', async () => {
    const t = await setup();
    const stop = t.start();
    await t.card.start();
    t.card.advance(WINDOW);
    await settle();
    expect(t.jobs.calls).toHaveLength(2);
    stop();
    t.card.advance(WINDOW);
    await settle();
    expect(t.jobs.calls).toHaveLength(2);
  });

  it('Runner_JoinsWithoutTheFold', async () => {
    const voice = (axis: number) => [0, 0, 0, 0].map((_, i) => (i === axis ? 1 : 0));
    const window0: WindowResult = {
      index: 0,
      startMs: 0,
      endMs: WINDOW,
      turns: [
        { startMs: 0, endMs: 200_000, local: 0 },
        { startMs: 200_000, endMs: 205_000, local: 1 },
      ],
      speakers: [
        { local: 0, centroid: voice(0), speechMs: 200_000 },
        { local: 1, centroid: voice(1), speechMs: 5_000 },
      ],
    };
    const window1: WindowResult = {
      index: 1,
      startMs: WINDOW,
      endMs: 2 * WINDOW,
      turns: [{ startMs: WINDOW, endMs: 500_000, local: 0 }],
      speakers: [{ local: 0, centroid: voice(0), speechMs: 200_000 }],
    };
    const t = await setup({ script: { windows: { 0: window0, 1: window1 } } });
    t.start();
    await t.card.start();
    t.card.advance(2 * WINDOW);
    await settle();

    const advances = t.jobs.calls.filter((c) => c.kind === 'advance');
    const turns =
      advances[advances.length - 1].kind === 'advance' ? advances[advances.length - 1] : null;
    const given = turns?.kind === 'advance' ? turns.turns : undefined;
    expect(given).toContainEqual({ startMs: 200_000, endMs: 205_000, speaker: 2 });
    expect(new Set(given?.map((turn) => turn.speaker)).size).toBe(2);
  });
});
