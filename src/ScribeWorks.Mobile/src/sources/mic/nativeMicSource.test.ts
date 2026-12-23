import { createFakeHeadStarts } from '../../core/headStart/fakeHeadStarts';
import { describe, expect, it } from 'vitest';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeLockCard } from '../../core/recorder/fakeLockCard';
import { MicPermissionError, type MicPermissionPort } from '../../core/recorder/MicSource';
import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import { createMemoryRepo } from '../../core/recordings/memoryRepo';
import type { LanguageSpan } from '../../core/languages/spans';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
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
  const missing = over.missing ?? new Set<string>();
  const mic = createNativeMicSource(lockCard, {
    headStarts: createFakeHeadStarts(),
    repo,
    pipeline,
    micPermission: over.permission ?? {
      get: async () => ({ granted: true, canAskAgain: true }),
      request: async () => ({ granted: true, canAskAgain: true }),
    },
    defaultSpans: () => defaults,
    fileExists: async (uri) => !missing.has(uri),
  });
  return {
    lockCard,
    repo,
    pipeline,
    mic,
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
