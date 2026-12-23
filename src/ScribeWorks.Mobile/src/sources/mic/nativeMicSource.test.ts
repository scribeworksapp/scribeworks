import { createFakeHeadStarts } from '../../core/headStart/fakeHeadStarts';
import { describe, expect, it } from 'vitest';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeLockCard } from '../../core/recorder/fakeLockCard';
import { MicPermissionError, type MicPermissionPort } from '../../core/recorder/MicSource';
import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import { createMemoryRepo } from '../../core/recordings/memoryRepo';
import type { LanguageSpan } from '../../core/languages/spans';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { acceptImport } from '../file/acceptImport';
import { defaultSpansOf } from './defaultSpans';
import { createNativeMicSource } from './nativeMicSource';

const T0 = Date.UTC(2026, 11, 5, 0, 15, 0);

const grantedMic: MicPermissionPort = {
  get: async () => ({ granted: true, canAskAgain: true }),
  request: async () => ({ granted: true, canAskAgain: true }),
};

function setup(
  over: { permission?: MicPermissionPort; missing?: Set<string>; repo?: RecordingsRepo } = {},
) {
  let defaults: LanguageSpan[] = [{ fromMs: 0, codes: ['en'] }];
  const lockCard = createFakeLockCard({ now: () => T0 });
  const repo = over.repo ?? createMemoryRepo();
  const pipeline = createFakePipeline();
  const headStarts = createFakeHeadStarts();
  const missing = over.missing ?? new Set<string>();
  // A recovered .wav is there once native has moved it into place.
  const fileExists = async (uri: string) =>
    !missing.has(uri) && (!uri.endsWith('.wav') || lockCard.movedFiles.has(uri));
  // A new one after lockCard.kill(), which drops every listener, as a restarted app would.
  const build = () =>
    createNativeMicSource(lockCard, {
      headStarts,
      repo,
      pipeline,
      micPermission: over.permission ?? {
        get: async () => ({ granted: true, canAskAgain: true }),
        request: async () => ({ granted: true, canAskAgain: true }),
      },
      defaultSpans: () => defaults,
      fileExists,
    });
  const mic = build();
  return {
    lockCard,
    repo,
    pipeline,
    headStarts,
    mic,
    restart: build,
    missing,
    setDefaults: (next: LanguageSpan[]) => {
      defaults = next;
    },
  };
}

describe('nativeMicSource', () => {
  it('gives the default spans as its languages while idle, and ignores a change', () => {
    const { mic } = setup();
    expect(mic.languages()).toEqual([{ fromMs: 0, codes: ['en'] }]);
    mic.setLanguages(['th']);
    expect(mic.languages()).toEqual([{ fromMs: 0, codes: ['en'] }]);
  });

  describe('languages', () => {
    const TWELVE_47 = (12 * 60 + 47) * 1000;

    it('saves two spans for a change at 12:47', async () => {
      const { mic, lockCard } = setup();
      await mic.start();
      lockCard.advance(TWELVE_47);
      mic.setLanguages(['en', 'th']);
      lockCard.advance(1000);
      const row = await mic.stop();
      expect(row.languages).toEqual([
        { fromMs: 0, codes: ['en'] },
        { fromMs: TWELVE_47, codes: ['en', 'th'] },
      ]);
    });

    it('puts a change made while paused at the elapsed time', async () => {
      const { mic, lockCard } = setup();
      await mic.start();
      lockCard.advance(30_000);
      await mic.pause();
      mic.setLanguages(['th']);
      expect(mic.languages()).toEqual([
        { fromMs: 0, codes: ['en'] },
        { fromMs: 30_000, codes: ['th'] },
      ]);
    });

    it('merges two changes 5 s apart into one', async () => {
      const { mic, lockCard } = setup();
      await mic.start();
      lockCard.advance(20_000);
      mic.setLanguages(['th']);
      lockCard.advance(5000);
      mic.setLanguages(['en', 'th']);
      const row = await mic.stop();
      expect(row.languages).toEqual([
        { fromMs: 0, codes: ['en'] },
        { fromMs: 20_000, codes: ['en', 'th'] },
      ]);
    });

    it('keeps the same array between changes and tells subscribers about a change', async () => {
      const { mic, lockCard } = setup();
      const heard: number[] = [];
      mic.subscribe(() => heard.push(1));
      await mic.start();
      const before = mic.languages();
      expect(mic.languages()).toBe(before);
      heard.length = 0;
      lockCard.advance(20_000);
      mic.setLanguages(['en']);
      expect(heard).toEqual([]);
      expect(mic.languages()).toBe(before);
      mic.setLanguages(['th']);
      expect(heard).toEqual([1]);
      expect(mic.languages()).not.toBe(before);
    });

    it('gives the defaults as one span for a lock-screen start with no change', async () => {
      const { mic, lockCard } = setup();
      await lockCard.startFromLockScreen();
      lockCard.advance(1000);
      expect((await mic.stop()).languages).toEqual([{ fromMs: 0, codes: ['en'] }]);
    });

    it('gives the defaults for a stop found on launch', async () => {
      const lockCard = createFakeLockCard({ now: () => T0 });
      await lockCard.start();
      lockCard.advance(2000);
      lockCard.emitStoppedFromCard();
      const repo = createMemoryRepo();
      const mic = createNativeMicSource(lockCard, {
        headStarts: createFakeHeadStarts(),
        repo,
        pipeline: createFakePipeline(),
        micPermission: grantedMic,
        defaultSpans: () => [{ fromMs: 0, codes: ['th'] }],
        fileExists: async () => true,
      });
      await mic.drain();
      expect((await repo.list())[0].languages).toEqual([{ fromMs: 0, codes: ['th'] }]);
    });

    it('leaves nothing over after a discard', async () => {
      const { mic, lockCard } = setup();
      await mic.start();
      lockCard.advance(20_000);
      mic.setLanguages(['th']);
      await mic.discard();
      expect(mic.languages()).toEqual([{ fromMs: 0, codes: ['en'] }]);
      await mic.start();
      expect(mic.languages()).toEqual([{ fromMs: 0, codes: ['en'] }]);
      expect((await mic.stop()).languages).toEqual([{ fromMs: 0, codes: ['en'] }]);
    });

    // The real defaultSpansOf over the fake model store, so the list and the selected model decide the spans.
    function withModels() {
      const models = createFakeModelStore();
      const lockCard = createFakeLockCard({ now: () => T0 });
      const mic = createNativeMicSource(lockCard, {
        headStarts: createFakeHeadStarts(),
        repo: createMemoryRepo(),
        pipeline: createFakePipeline(),
        micPermission: grantedMic,
        defaultSpans: defaultSpansOf(models),
        fileExists: async () => true,
      });
      return { models, lockCard, mic };
    }

    it('keeps what was on at the start when Settings change during the recording', async () => {
      const { models, lockCard, mic } = withModels();
      await models.select('whisper-small');
      await models.setLanguages([{ code: 'en', on: true }]);
      await mic.start();
      lockCard.advance(1000);
      await models.setLanguages([{ code: 'fr', on: true }]);
      expect(mic.languages()).toEqual([{ fromMs: 0, codes: ['en'] }]);
      expect((await mic.stop()).languages).toEqual([{ fromMs: 0, codes: ['en'] }]);
    });

    it('saves ["th"] for a recording with the Thai model', async () => {
      const { models, mic } = withModels();
      await models.setLanguages([{ code: 'en', on: true }]);
      await models.select('gigaspeech2-thai');
      await mic.start();
      expect((await mic.stop()).languages).toEqual([{ fromMs: 0, codes: ['th'] }]);
    });

    it('gives the same defaults array until the list or the model changes', async () => {
      const { models } = withModels();
      const spans = defaultSpansOf(models);
      await models.select('whisper-small');
      await models.setLanguages([{ code: 'en', on: true }]);
      const first = spans();
      expect(spans()).toBe(first);
      await models.setLanguages([{ code: 'fr', on: true }]);
      const second = spans();
      expect(second).not.toBe(first);
      expect(spans()).toBe(second);
      await models.select('gigaspeech2-thai');
      expect(spans()).not.toBe(second);
    });
  });

  it('rejects with MicPermissionError when the mic is denied', async () => {
    const denied = { granted: false, canAskAgain: false };
    const { mic, lockCard } = setup({
      permission: { get: async () => denied, request: async () => denied },
    });
    await expect(mic.start()).rejects.toMatchObject({ canAskAgain: false });
    await expect(mic.start()).rejects.toBeInstanceOf(MicPermissionError);
    expect(lockCard.getStatus().phase).toBe('idle');
  });

  it('asks for the mic when not yet granted', async () => {
    let asked = 0;
    const { mic, lockCard } = setup({
      permission: {
        get: async () => ({ granted: false, canAskAgain: true }),
        request: async () => {
          asked++;
          return { granted: true, canAskAgain: true };
        },
      },
    });
    await mic.start();
    expect(asked).toBe(1);
    expect(lockCard.getStatus().phase).toBe('recording');
  });

  it('start rejects when the native start rejects, and nothing is recorded', async () => {
    const { mic, lockCard, repo } = setup();
    lockCard.failNext('start', new Error('no recorder'));
    await expect(mic.start()).rejects.toThrow('no recorder');
    expect(await repo.list()).toEqual([]);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('saves an in-app stop as one queued row', async () => {
    const { mic, lockCard, repo, pipeline } = setup();
    await mic.start();
    lockCard.advance(4200);
    await mic.bookmark();
    lockCard.advance(1000);
    mic.setTitle('  Standup ');
    const row = await mic.stop();
    expect(row).toMatchObject({
      sourceKind: 'mic',
      title: 'Standup',
      durationMs: 5200,
      recordedAt: '2026-12-05T00:15:00+00:00',
      bookmarksMs: [4200],
      stage: 'queued',
    });
    expect(await repo.list()).toHaveLength(1);
    expect(pipeline.kicks).toBe(1);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('nativeMicSource_LockScreenStop_SavesStartedFrom', async () => {
    const { mic, lockCard } = setup();
    await lockCard.startFromLockScreen();
    lockCard.advance(1000);

    expect((await mic.stop()).startedFrom).toBe('lockScreen');
  });

  it('nativeMicSource_AppStop_SavesNoStartedFrom', async () => {
    const { mic } = setup();
    await mic.start();
    const row = await mic.stop();

    expect(row.startedFrom).toBeUndefined();
    expect('startedFrom' in row).toBe(false);
  });

  it('uses the default title when none was typed', async () => {
    const { mic, lockCard } = setup();
    await mic.start();
    lockCard.advance(10);
    mic.setTitle('   ');
    expect((await mic.stop()).title).toBe('Phone mic · 5 Dec 00:15');
  });

  it('saves a card stop while JS is alive through the onStopped drain', async () => {
    const { lockCard, repo } = setup();
    await lockCard.start();
    lockCard.advance(3000);
    const saved = new Promise<void>((resolve) => repo.subscribe(resolve));
    lockCard.emitStoppedFromCard();
    await saved;
    const rows = await repo.list();
    expect(rows).toHaveLength(1);
    expect(rows[0].durationMs).toBe(3000);
  });

  it('saves a card stop made while JS was dead through the launch drain', async () => {
    const lockCard = createFakeLockCard({ now: () => T0 });
    await lockCard.start();
    lockCard.advance(2000);
    lockCard.emitStoppedFromCard();
    const repo = createMemoryRepo();
    const pipeline = createFakePipeline();
    const mic = createNativeMicSource(lockCard, {
      headStarts: createFakeHeadStarts(),
      repo,
      pipeline,
      micPermission: {
        get: async () => ({ granted: true, canAskAgain: true }),
        request: async () => ({ granted: true, canAskAgain: true }),
      },
      defaultSpans: () => [{ fromMs: 0, codes: ['en'] }],
      fileExists: async () => true,
    });
    await mic.drain();
    expect(await repo.list()).toHaveLength(1);
    expect(pipeline.kicks).toBe(1);
  });

  it('discard leaves no row', async () => {
    const { mic, repo, lockCard } = setup();
    await mic.start();
    await mic.discard();
    await mic.drain();
    expect(await repo.list()).toEqual([]);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('acks and skips a pending stop whose file is missing', async () => {
    const { mic, lockCard, repo, missing } = setup();
    await mic.start();
    lockCard.advance(1000);
    const stop = lockCard.emitStoppedFromCard();
    missing.add(stop.fileUri);
    await mic.drain();
    expect(await repo.list()).toEqual([]);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('keeps a failing stop pending while the others save', async () => {
    const repo = createMemoryRepo();
    const realAdd = repo.add.bind(repo);
    let failing = true;
    repo.add = async (input) => {
      if (failing && input.durationMs === 1000) {
        throw new Error('disk full');
      }
      return realAdd(input);
    };
    const { mic, lockCard } = setup({ repo });
    await mic.start();
    lockCard.advance(1000);
    lockCard.emitStoppedFromCard();
    await mic.start();
    lockCard.advance(2000);
    lockCard.emitStoppedFromCard();
    await mic.drain();
    expect((await repo.list()).map((r) => r.durationMs)).toEqual([2000]);
    expect(await lockCard.pendingStops()).toHaveLength(1);
    failing = false;
    await mic.drain();
    expect(await repo.list()).toHaveLength(2);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('gives one row after a crash between add and ack', async () => {
    const lockCard = createFakeLockCard({ now: () => T0 });
    await lockCard.start();
    lockCard.advance(1000);
    lockCard.emitStoppedFromCard();
    lockCard.failNext('ackStop', new Error('killed'));
    const repo = createMemoryRepo();
    const mic = createNativeMicSource(lockCard, {
      headStarts: createFakeHeadStarts(),
      repo,
      pipeline: createFakePipeline(),
      micPermission: grantedMic,
      defaultSpans: () => [{ fromMs: 0, codes: ['en'] }],
      fileExists: async () => true,
    });
    await mic.drain();
    expect(await repo.list()).toHaveLength(1);
    expect(await lockCard.pendingStops()).toHaveLength(1);
    await mic.drain();
    expect(await repo.list()).toHaveLength(1);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('runs one drain at a time and picks up a stop that arrives during it in a follow-up pass', async () => {
    const repo = createMemoryRepo();
    const realAdd = repo.add.bind(repo);
    const added: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let entered!: () => void;
    const inAdd = new Promise<void>((resolve) => (entered = resolve));
    repo.add = async (input) => {
      added.push(input.externalId);
      if (added.length === 1) {
        entered();
        await gate;
      }
      return realAdd(input);
    };
    const { mic, lockCard, pipeline } = setup({ repo });
    await mic.start();
    lockCard.advance(1000);
    lockCard.emitStoppedFromCard(); // onStopped starts drain 1, which blocks in add
    await inAdd;
    await mic.start();
    lockCard.advance(2000);
    lockCard.emitStoppedFromCard(); // arrives mid-drain: queued for one more pass
    const second = mic.drain();
    release();
    await second;
    expect(added).toHaveLength(2);
    expect(new Set(added).size).toBe(2);
    expect(pipeline.kicks).toBe(2);
    expect(await repo.list()).toHaveLength(2);
    expect(await lockCard.pendingStops()).toEqual([]);
  });
});

describe('nativeMicSource: the readable copy', () => {
  const FIVE_S = 5000;

  // Calls that reach native, so a test can show a call did not happen.
  function spyOnCopies(lockCard: ReturnType<typeof setup>['lockCard']) {
    const calls: string[] = [];
    for (const method of ['removeLiveCopy', 'recoverLiveCopy'] as const) {
      const real = lockCard[method].bind(lockCard);
      lockCard[method] = async (id) => {
        calls.push(`${method}:${id}`);
        return real(id);
      };
    }
    return calls;
  }

  // Every call of the method rejects until the returned function is called.
  function failAlways(
    lockCard: ReturnType<typeof setup>['lockCard'],
    method: 'removeLiveCopy' | 'recoverLiveCopy',
  ) {
    const real = lockCard[method].bind(lockCard);
    lockCard[method] = async () => {
      throw new Error('io');
    };
    return () => {
      lockCard[method] = real;
    };
  }

  async function recordAndKill(over: Parameters<typeof setup>[0] = {}, ms = FIVE_S) {
    const t = setup(over);
    await t.lockCard.setLiveCopyEnabled(true);
    await t.mic.start();
    t.lockCard.advance(ms);
    const id = t.lockCard.getStatus().id as string;
    t.lockCard.kill();
    return { ...t, id, mic: t.restart() };
  }

  it('Drain_AfterAKill_SavesTheCopyAsAWavRecordingOnce', async () => {
    const { mic, lockCard, repo, id, pipeline } = await recordAndKill();
    expect(await lockCard.liveCopies()).toEqual([{ id, durationMs: FIVE_S }]);
    await mic.drain();
    await mic.drain();
    await mic.drain();
    const rows = await repo.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      externalId: id,
      sourceKind: 'mic',
      mimeType: 'audio/wav',
      audioUri: `file:///documents/recordings/${id}.wav`,
      durationMs: FIVE_S,
      bookmarksMs: [],
      stage: 'queued',
      languages: [{ fromMs: 0, codes: ['en'] }],
    });
    expect(rows[0]?.title).toMatch(/Phone mic/);
    expect(pipeline.kicks).toBe(1);
    expect(await lockCard.pendingStops()).toEqual([]);
    expect(await lockCard.liveCopies()).toEqual([]);
  });

  it('Drain_AfterAKillWhileRecovering_LosesNothing', async () => {
    const { mic, lockCard, repo, id } = await recordAndKill();
    lockCard.killDuringRecover(id);
    await lockCard.recoverLiveCopy(id);
    const uri = `file:///documents/recordings/${id}.wav`;
    // The stop is there, the file is not, and the copy is still the only audio.
    expect((await lockCard.pendingStops()).map((stop) => stop.fileUri)).toEqual([uri]);
    expect(lockCard.movedFiles.has(uri)).toBe(false);
    expect(await lockCard.liveCopies()).toHaveLength(1);
    await mic.drain();
    expect(await repo.list()).toHaveLength(1);
    expect((await repo.list())[0]).toMatchObject({ audioUri: uri, mimeType: 'audio/wav' });
    await mic.drain();
    expect(await repo.list()).toHaveLength(1);
    expect(lockCard.movedFiles.has(uri)).toBe(true);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('Drain_AfterAKillWhileRecovering_KeepsTheStopWhenFinishingTheMoveFails', async () => {
    const { mic, lockCard, repo, id } = await recordAndKill();
    lockCard.killDuringRecover(id);
    await lockCard.recoverLiveCopy(id);
    const restore = failAlways(lockCard, 'recoverLiveCopy');
    await mic.drain();
    expect(await repo.list()).toEqual([]);
    expect(await lockCard.pendingStops()).toHaveLength(1);
    expect(await lockCard.liveCopies()).toHaveLength(1);
    restore();
    await mic.drain();
    expect(await repo.list()).toHaveLength(1);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('Drain_AfterAKillBetweenTheRowAndTheAck_SavesOneRow', async () => {
    const { mic, lockCard, repo, restart } = await recordAndKill();
    lockCard.failNext('ackStop', new Error('killed'));
    await mic.drain();
    expect(await repo.list()).toHaveLength(1);
    expect(await lockCard.pendingStops()).toHaveLength(1);
    lockCard.kill();
    await restart().drain();
    expect(await repo.list()).toHaveLength(1);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('Drain_WhenStoppedNormally_RemovesTheCopyAndKeepsTheM4a', async () => {
    const { mic, lockCard, repo } = setup();
    const calls = spyOnCopies(lockCard);
    await lockCard.setLiveCopyEnabled(true);
    await mic.start();
    lockCard.advance(FIVE_S);
    const row = await mic.stop();
    expect(row).toMatchObject({
      mimeType: 'audio/mp4',
      audioUri: `file:///documents/recordings/${row.externalId}.m4a`,
    });
    expect(calls).toEqual([`removeLiveCopy:${row.externalId}`]);
    expect(await lockCard.liveCopies()).toEqual([]);
    expect(await repo.list()).toHaveLength(1);
  });

  it('Save_WhenNativeReportsAStop_RemovesTheCopyAsPartOfSavingWithoutAnotherDrain', async () => {
    const { mic, lockCard, repo } = setup();
    const calls = spyOnCopies(lockCard);
    await lockCard.setLiveCopyEnabled(true);
    await mic.start();
    lockCard.advance(FIVE_S);
    const id = lockCard.getStatus().id as string;

    // Native saves the stop and reports it; nothing in this test calls drain() afterwards.
    lockCard.stopLikeNative();
    for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve));

    expect(await repo.list()).toHaveLength(1);
    expect(calls).toEqual([`removeLiveCopy:${id}`]);
    expect(await lockCard.liveCopies()).toEqual([]);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('Drain_WhenRemovingTheCopyFails_KeepsTheRowAndTheNextDrainRemovesTheCopy', async () => {
    const { mic, lockCard, repo } = setup();
    await lockCard.setLiveCopyEnabled(true);
    await mic.start();
    lockCard.advance(FIVE_S);
    const id = lockCard.getStatus().id as string;
    const restore = failAlways(lockCard, 'removeLiveCopy');
    await mic.stop();
    expect(await repo.list()).toHaveLength(1);
    expect(await lockCard.pendingStops()).toEqual([]);
    expect(await lockCard.liveCopies()).toEqual([{ id, durationMs: FIVE_S }]);
    restore();
    await mic.drain();
    expect(await lockCard.liveCopies()).toEqual([]);
    expect(await repo.list()).toHaveLength(1);
  });

  it('Drain_WhenStoppedBetweenTheTwoReads_SavesOneRow', async () => {
    const { mic, lockCard, repo } = setup();
    await lockCard.setLiveCopyEnabled(true);
    await mic.start();
    lockCard.advance(FIVE_S);
    const calls = spyOnCopies(lockCard);
    const realCopies = lockCard.liveCopies.bind(lockCard);
    const realStops = lockCard.pendingStops.bind(lockCard);
    let stopped = false;
    // Whichever read comes first, the recording stops right after it.
    const stopAfter = async <T>(read: () => Promise<T>): Promise<T> => {
      const result = await read();
      if (!stopped) {
        stopped = true;
        lockCard.emitStoppedFromCard();
      }
      return result;
    };
    lockCard.liveCopies = () => stopAfter(realCopies);
    lockCard.pendingStops = () => stopAfter(realStops);
    await mic.drain();
    await mic.drain();
    expect(stopped).toBe(true);
    // The recording that stopped was never taken for a leftover copy.
    expect(calls.filter((call) => call.startsWith('recoverLiveCopy'))).toEqual([]);
    const rows = await repo.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.mimeType).toBe('audio/mp4');
    expect(await lockCard.pendingStops()).toEqual([]);
    expect(await lockCard.liveCopies()).toEqual([]);
  });

  it('Drain_WhenRowExists_RemovesTheCopy', async () => {
    const { mic, lockCard, repo, restart } = setup();
    await lockCard.setLiveCopyEnabled(true);
    await mic.start();
    lockCard.advance(FIVE_S);
    const id = lockCard.getStatus().id as string;
    // The row is saved and the stop acked, then the app dies before the copy is removed.
    const restore = failAlways(lockCard, 'removeLiveCopy');
    await mic.stop();
    lockCard.kill();
    restore();
    expect(await lockCard.liveCopies()).toHaveLength(1);
    const calls = spyOnCopies(lockCard);
    await restart().drain();
    expect(calls).toEqual([`removeLiveCopy:${id}`]);
    expect(await lockCard.liveCopies()).toEqual([]);
    expect(await repo.list()).toHaveLength(1);
  });

  it('Drain_WhenRowExists_RemovesTheCopyAlsoWhenTheRowWasDeleted', async () => {
    const { mic, lockCard, repo, restart } = setup();
    await lockCard.setLiveCopyEnabled(true);
    await mic.start();
    lockCard.advance(FIVE_S);
    const restore = failAlways(lockCard, 'removeLiveCopy');
    const row = await mic.stop();
    lockCard.kill();
    restore();
    await repo.softDelete(row.id);
    expect(await repo.list()).toEqual([]);
    expect(await lockCard.liveCopies()).toHaveLength(1);
    const calls = spyOnCopies(lockCard);
    await restart().drain();
    expect(calls).toEqual([`removeLiveCopy:${row.externalId}`]);
    expect(await lockCard.liveCopies()).toEqual([]);
    expect(await repo.list()).toEqual([]);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('Drain_WhenTheCopyIsUnderASecond_RemovesItWithoutARecording', async () => {
    const { mic, lockCard, repo } = await recordAndKill({}, 999);
    const calls = spyOnCopies(lockCard);
    await mic.drain();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatch(/^removeLiveCopy:/);
    expect(await lockCard.liveCopies()).toEqual([]);
    expect(await repo.list()).toEqual([]);
  });

  it('Drain_WhileRecording_LeavesTheRunningCopyAlone', async () => {
    const { mic, lockCard, repo, restart } = setup();
    await lockCard.setLiveCopyEnabled(true);
    await mic.start();
    lockCard.advance(FIVE_S);
    const calls = spyOnCopies(lockCard);
    await mic.drain();
    expect(calls).toEqual([]);
    expect(lockCard.getLiveAudio()).not.toBeNull();
    expect(await repo.list()).toEqual([]);
    // It was still there: a kill now brings the recording back from it.
    lockCard.kill();
    await restart().drain();
    expect(await repo.list()).toHaveLength(1);
    expect((await repo.list())[0]?.durationMs).toBe(FIVE_S);
  });

  it('Drain_WhenCopiesFail_StillSavesPendingStops_Listing', async () => {
    const { mic, lockCard, repo } = setup();
    await lockCard.setLiveCopyEnabled(true);
    await mic.start();
    lockCard.advance(FIVE_S);
    lockCard.failNext('liveCopies', new Error('io'));
    const row = await mic.stop();
    expect(row.mimeType).toBe('audio/mp4');
    expect(await repo.list()).toHaveLength(1);
    expect(await lockCard.pendingStops()).toEqual([]);
  });

  it('Drain_WhenCopiesFail_StillSavesPendingStops_Recovering', async () => {
    const { lockCard, repo, id, restart } = await recordAndKill();
    const mic = restart();
    await mic.start();
    lockCard.advance(FIVE_S + 1);
    const restore = failAlways(lockCard, 'recoverLiveCopy');
    const row = await mic.stop();
    expect(row.externalId).not.toBe(id);
    expect((await repo.list()).map((r) => r.externalId)).toEqual([row.externalId]);
    // The killed recording's copy is untouched and comes back on the next drain.
    expect(await lockCard.liveCopies()).toEqual([{ id, durationMs: FIVE_S }]);
    restore();
    await mic.drain();
    expect((await repo.list()).map((r) => r.externalId).sort()).toEqual(
      [id, row.externalId].sort(),
    );
  });

  it('Drain_AfterAKill_StoresTheContentTypeThatImportsStoreForWav', async () => {
    const { mic, repo } = await recordAndKill();
    await mic.drain();
    const check = acceptImport('recording.wav', null);
    expect((await repo.list())[0]?.mimeType).toBe(check.accepted ? check.mimeType : null);
  });

  it('Drain_AfterAKill_KeepsTheHeadStartOfTheCopy', async () => {
    const { mic, headStarts, repo } = await recordAndKill({}, 11 * 60_000);
    await mic.drain();
    expect((await repo.list())[0]?.mimeType).toBe('audio/wav');
    expect(headStarts.clears).toEqual([]);
  });

  it('Drain_AfterAKillWhileRecovering_KeepsTheHeadStartOfTheCopy', async () => {
    const { mic, lockCard, headStarts, repo, id } = await recordAndKill({}, 11 * 60_000);
    lockCard.killDuringRecover(id);
    await lockCard.recoverLiveCopy(id);
    await mic.drain();
    expect((await repo.list())[0]?.mimeType).toBe('audio/wav');
    expect(headStarts.clears).toEqual([]);
  });

  it('Drain_WhenStoppedNormally_KeepsTheHeadStart', async () => {
    const { mic, lockCard, headStarts } = setup();
    await lockCard.setLiveCopyEnabled(true);
    await mic.start();
    lockCard.advance(FIVE_S);
    await mic.stop();
    expect(headStarts.clears).toEqual([]);
  });

  it('Drain_DuringARecovery_DoesNotSaveAHalfRecoveredStop', async () => {
    const { mic, lockCard, repo } = await recordAndKill();
    const realRecover = lockCard.recoverLiveCopy.bind(lockCard);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let entered!: () => void;
    const inRecover = new Promise<void>((resolve) => (entered = resolve));
    lockCard.recoverLiveCopy = async (id) => {
      entered();
      await gate;
      return realRecover(id);
    };
    const first = mic.drain();
    await inRecover;
    const second = mic.drain();
    release();
    await Promise.all([first, second]);
    expect(await repo.list()).toHaveLength(1);
    expect((await repo.list())[0]?.mimeType).toBe('audio/wav');
  });

  it('Drain_WhenAHalfRecoveredStopHasARow_DoesNotRecoverItAgain', async () => {
    const { mic, lockCard, repo, id } = await recordAndKill();
    lockCard.killDuringRecover(id);
    await lockCard.recoverLiveCopy(id);
    await repo.add({
      sourceKind: 'mic',
      sourceName: 'Phone mic',
      externalId: id,
      title: 'Saved before',
      recordedAt: '2026-12-05T00:15:00+00:00',
      durationMs: FIVE_S,
      audioUri: 'file:///documents/recordings/saved.m4a',
      mimeType: 'audio/mp4',
    });
    const calls = spyOnCopies(lockCard);
    await mic.drain();
    expect(calls.filter((call) => call.startsWith('recoverLiveCopy'))).toEqual([]);
    expect(await repo.list()).toHaveLength(1);
  });

  // A stop that no mic source of this runtime saw happen: a recording stopped, and the app was killed before it saved.
  async function stopUnseen(lockCard: ReturnType<typeof setup>['lockCard'], ms = FIVE_S) {
    await lockCard.start();
    lockCard.advance(ms);
    return lockCard.stop();
  }

  it('Drain_WhenKilledBeforeTheLengthCheck_ClearsTheHeadStartBeforeTheRowExists', async () => {
    const seen: { headStarts?: ReturnType<typeof setup>['headStarts'] } = {};
    const base = createMemoryRepo();
    const clearedWhenAdded: string[][] = [];
    const repo: RecordingsRepo = {
      ...base,
      add: (input) => {
        clearedWhenAdded.push([...(seen.headStarts?.clears ?? [])]);
        return base.add(input);
      },
    };
    const t = setup({ repo });
    seen.headStarts = t.headStarts;
    await t.lockCard.setLiveCopyEnabled(true);
    t.lockCard.kill();
    const stop = await stopUnseen(t.lockCard);
    expect(stop.fileUri.endsWith('.m4a')).toBe(true);
    await t.restart().drain();
    expect(clearedWhenAdded).toEqual([[stop.id]]);
    expect(await repo.list()).toHaveLength(1);
    expect(t.headStarts.clears).toEqual([stop.id]);
  });

  it('Drain_WhenStoppedFromTheCard_KeepsTheHeadStart', async () => {
    const { mic, lockCard, headStarts, repo } = setup();
    await lockCard.setLiveCopyEnabled(true);
    await mic.start();
    lockCard.advance(FIVE_S);
    lockCard.emitStoppedFromCard();
    await mic.drain();
    expect(await repo.list()).toHaveLength(1);
    expect(headStarts.clears).toEqual([]);
  });

  it('Drain_WhenTheSecondReadOfStopsFails_StillSavesTheOrdinaryStops', async () => {
    const { lockCard, repo, id, restart } = await recordAndKill();
    lockCard.kill();
    const other = await stopUnseen(lockCard);
    const mic = restart();
    const realStops = lockCard.pendingStops.bind(lockCard);
    let reads = 0;
    lockCard.pendingStops = async () => {
      reads++;
      if (reads === 2) throw new Error('io');
      return realStops();
    };
    await mic.drain();
    expect(reads).toBe(2);
    expect((await repo.list()).map((row) => row.externalId)).toEqual([other.id]);
    // The recovered one waits, and is saved once by the next drain.
    expect((await lockCard.pendingStops()).map((stop) => stop.id)).toEqual([id]);
    await mic.drain();
    expect((await repo.list()).map((row) => row.externalId).sort()).toEqual([id, other.id].sort());
  });

  it('Drain_WhenTheSecondReadOfStopsFails_StillSavesTheOrdinaryStops_AfterAHalfRecoveredStop', async () => {
    const { lockCard, repo, id, restart } = await recordAndKill();
    lockCard.kill();
    lockCard.killDuringRecover(id);
    await lockCard.recoverLiveCopy(id);
    const other = await stopUnseen(lockCard);
    const mic = restart();
    const realStops = lockCard.pendingStops.bind(lockCard);
    let reads = 0;
    lockCard.pendingStops = async () => {
      reads++;
      if (reads === 2) throw new Error('io');
      return realStops();
    };
    await mic.drain();
    expect(reads).toBe(2);
    expect((await repo.list()).map((row) => row.externalId)).toEqual([other.id]);
    // The recovered one waits, and is saved once by the next drain.
    expect((await lockCard.pendingStops()).map((stop) => stop.id)).toEqual([id]);
    await mic.drain();
    expect((await repo.list()).map((row) => row.externalId).sort()).toEqual([id, other.id].sort());
  });

  describe('when the server transcribes', () => {
    const stamped = (repo: RecordingsRepo, on: boolean): RecordingsRepo => ({
      ...repo,
      add: (input) =>
        repo.add(
          on
            ? {
                ...input,
                transcribeOn: { where: 'server' as const, model: 'm', modelLabel: 'M' },
              }
            : input,
        ),
    });

    it('Save_WhenServerTranscribes_ClearsTheHeadStart', async () => {
      const { mic, lockCard, headStarts } = setup({ repo: stamped(createMemoryRepo(), true) });
      await mic.start();
      lockCard.advance(FIVE_S);
      const row = await mic.stop();
      expect(row.transcribeOn).toBeDefined();
      expect(headStarts.clears).toEqual([row.externalId]);
    });

    it('Save_WhenARecoveredRecordingIsTranscribedByTheServer_ClearsTheHeadStart', async () => {
      const t = setup({ repo: stamped(createMemoryRepo(), true) });
      await t.lockCard.setLiveCopyEnabled(true);
      await t.mic.start();
      t.lockCard.advance(FIVE_S);
      const id = t.lockCard.getStatus().id as string;
      t.lockCard.kill();
      await t.restart().drain();
      expect((await t.repo.list())[0]?.mimeType).toBe('audio/wav');
      expect(t.headStarts.clears).toEqual([id]);
    });

    it('Save_WhenThePhoneTranscribes_KeepsTheHeadStart', async () => {
      const { mic, lockCard, headStarts } = setup({ repo: stamped(createMemoryRepo(), false) });
      await mic.start();
      lockCard.advance(FIVE_S);
      const row = await mic.stop();
      expect(row.transcribeOn).toBeUndefined();
      expect(headStarts.clears).toEqual([]);
    });
  });
});
