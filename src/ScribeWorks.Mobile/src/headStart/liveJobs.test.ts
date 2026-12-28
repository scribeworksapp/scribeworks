import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { AdvanceInput, LiveAudioRef } from '../core/headStart/LiveJobs';
import { createEngineTurn } from '../core/headStart/engineTurn';
import type { Diarizer, WindowResult } from '../core/speakers/Diarizer';
import type { ModelFiles, ModelState } from '../core/transcribe/ModelStore';
import type { Decoder } from '../speech/types';
import { bytesFiles, HEADER_BYTES, liveAudio, realFile } from './liveAudio.fixture';
import { createLiveAudioReader, type LiveAudioFiles } from './liveAudioReader';
import { createLiveJobs } from './liveJobs';

const audio: LiveAudioRef = { uri: 'file:///live/a.wav', dataOffset: HEADER_BYTES };
const folders: string[] = [];
afterAll(() => Promise.all(folders.map((f) => rm(f, { recursive: true, force: true }))));

// Speech 2 s to 5 s of every 7 s: pauses of 4 s, longer than the segmenter's merge gap.
const PERIOD_MS = 7_000;
const bursts = (totalMs: number): [number, number][] =>
  Array.from({ length: Math.floor(totalMs / PERIOD_MS) }, (_, i): [number, number] => [
    i * PERIOD_MS + 2_000,
    i * PERIOD_MS + 5_000,
  ]);

const speechModel: ModelFiles = { id: 'parakeet', engine: 'nemo_transducer', files: {} };

interface Setup {
  status?: ModelState['status'];
  files?: LiveAudioFiles;
  onCreateDecoder?: () => Promise<void> | void;
  decodeFails?: boolean;
  speech?: [number, number][];
  onDiarize?: () => Promise<void> | void;
}

function setup(options: Setup = {}) {
  const turn = createEngineTurn();
  const calls = {
    ensure: 0,
    decoders: 0,
    released: 0,
    decodes: [] as { length: number; codes: readonly string[] }[],
    windows: [] as { index: number; threshold: number; threads: number; aborted: boolean }[],
  };
  const status = options.status ?? 'ready';
  const speechStore = {
    whenLoaded: async () => {},
    state: (): ModelState => ({ status, progress: 0 }),
    ensure: async () => (calls.ensure++, speechModel),
  };
  const speakerStore = {
    ...speechStore,
    selectedId: () => 'speaker-models',
    ensure: async () => (calls.ensure++, { id: 'speaker-models', files: {} }),
  };
  const diarizer: Diarizer = {
    available: async () => true,
    async diarizeWindow(window, { threshold, threads }, _progress, signal) {
      calls.windows.push({ index: window.index, threshold, threads, aborted: signal.aborted });
      await options.onDiarize?.();
      let samples = 0;
      for await (const chunk of window.chunks) samples += chunk.samples.length;
      const result: WindowResult = {
        index: window.index,
        startMs: window.startMs,
        endMs: window.endMs,
        turns: [],
        speakers: [{ local: samples, centroid: null, speechMs: 0 }],
      };
      return result;
    },
  };
  const decoder: Decoder = {
    modelId: 'parakeet',
    hotwords: true,
    async decode(samples, codes) {
      calls.decodes.push({ length: samples.length, codes });
      if (options.decodeFails) throw new Error('decode failed');
      return { text: `n${samples.length}`, language: '', ms: 1 };
    },
    async release() {
      calls.released++;
    },
  };
  const bytes = liveAudio(600_000, options.speech ?? bursts(600_000));
  const source = bytesFiles(bytes);
  const jobs = createLiveJobs({
    diarizer,
    turn,
    models: speechStore,
    speakerModels: speakerStore,
    reader: createLiveAudioReader(options.files ?? source.files),
    createDecoder: async () => {
      calls.decoders++;
      await options.onCreateDecoder?.();
      return decoder;
    },
  });
  return { jobs, turn, calls, source, bytes };
}

const keepGoing = () => true;
const input = (toMs: number, extra: Partial<AdvanceInput> = {}): AdvanceInput => ({
  audio,
  toMs,
  languages: [],
  keepGoing,
  ...extra,
});

// Holds the engine turn until the returned function is called.
function holdTurn(turn: ReturnType<typeof createEngineTurn>) {
  let release = () => {};
  const held = turn.run(
    'pipeline',
    null,
    () => new Promise<void>((resolve) => (release = resolve)),
  );
  return { release: () => (release(), held) };
}

describe('live jobs', () => {
  it('LiveJobs_WhenPhraseCrossesTheEdge_DecodesItOnceInTheNextCall', async () => {
    // Three bursts of different lengths, so each decode shows which phrase it was. The edge at 17.5 s is inside the third.
    const speech: [number, number][] = [
      [2_000, 4_000],
      [9_000, 12_500],
      [16_000, 20_000],
      [26_000, 27_000],
    ];
    const { jobs, calls } = setup({ speech });
    const transcription = jobs.transcription('parakeet', 0);
    const first = await transcription.advance(input(17_500));
    expect(first.pieces).toHaveLength(2);
    expect(calls.decodes).toHaveLength(2);
    expect(first.coveredToMs).toBeLessThan(16_000);

    const second = await transcription.advance(input(30_000));
    expect(second.pieces).toHaveLength(2);
    const crossing = second.pieces[0]!;
    expect(crossing.startMs).toBeLessThan(16_000 + 400);
    expect(crossing.endMs).toBeGreaterThan(20_000);
    expect(calls.decodes).toHaveLength(4);
    expect(crossing.text).toBe(`n${calls.decodes[2]!.length}`);
    expect(calls.decodes[2]!.length).toBeGreaterThan(4_000 * 16);
    expect(new Set(calls.decodes.map((d) => d.length)).size).toBe(4);
  });

  it('LiveJobs_InTwoCalls_GivesTheSamePiecesAsOne', async () => {
    const whole = setup();
    const one = await whole.jobs.transcription('parakeet', 0).advance(input(600_000));
    expect(one.pieces.length).toBeGreaterThan(70);

    // 297.5 s is inside a burst.
    const split = setup();
    const transcription = split.jobs.transcription('parakeet', 0);
    const first = await transcription.advance(input(297_500));
    const second = await transcription.advance(input(600_000));
    expect(first.pieces.length).toBeGreaterThan(30);
    expect(second.pieces.length).toBeGreaterThan(30);
    expect([...first.pieces, ...second.pieces]).toEqual(one.pieces);
    expect(second.coveredToMs).toBe(one.coveredToMs);
  });

  it('LiveJobs_WhenRefusedAfterWaitingForTheTurn_RunsNothing', async () => {
    const { jobs, turn, calls, source } = setup();
    // A job that is let through first, so the collector is shown to see what happens.
    expect(
      await jobs.findSpeakers(audio, { index: 0, startMs: 0, endMs: 30_000 }, () => true),
    ).not.toBeNull();
    expect(calls.windows).toHaveLength(1);
    expect(source.state.opened).toBe(1);

    let allowed = true;
    const held = holdTurn(turn);
    const speakers = jobs.findSpeakers(
      audio,
      { index: 1, startMs: 0, endMs: 30_000 },
      () => allowed,
    );
    const transcription = jobs
      .transcription('parakeet', 0)
      .advance(input(30_000, { keepGoing: () => allowed }));
    allowed = false;
    await held.release();
    expect(await speakers).toBeNull();
    const result = await transcription;
    expect(result).toEqual({ pieces: [], coveredToMs: 0, decodeMs: 0, vocabularyHints: false });
    expect(calls.windows).toHaveLength(1);
    expect(calls.decoders).toBe(0);
    expect(source.state.opened).toBe(1);
    expect(calls.ensure).toBe(1);
  });

  it('LiveJobs_WhenModelIsMissing_ThrowsAndNeverDownloads', async () => {
    const { jobs, turn, calls, source } = setup({ status: 'missing' });
    await expect(
      jobs.findSpeakers(audio, { index: 0, startMs: 0, endMs: 30_000 }, () => true),
    ).rejects.toThrow(/not on the phone/);
    await expect(jobs.transcription('parakeet', 0).advance(input(30_000))).rejects.toThrow(
      /not on the phone/,
    );
    expect(calls.ensure).toBe(0);
    expect(calls.decoders).toBe(0);
    expect(source.state.opened).toBe(0);
    // The turn was let go.
    expect(await turn.run('pipeline', null, async () => 'free')).toBe('free');

    // Downloading and failed models are not on the phone either.
    for (const status of ['downloading', 'failed'] as const) {
      const other = setup({ status });
      await expect(
        other.jobs.transcription('parakeet', 0).advance(input(30_000)),
      ).rejects.toThrow();
      expect(other.calls.ensure).toBe(0);
    }
  });

  it('LiveJobs_WhenFileIsDeletedWhileRunning_StillFinishes', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'live-jobs-'));
    folders.push(folder);
    const path = join(folder, 'a.wav');
    const write = () => writeFile(path, liveAudio(60_000, bursts(60_000)));
    await write();
    const files = await realFile(path);
    const speech = bursts(60_000);

    // The file goes away after the job has the turn and before the engine has loaded.
    const transcribing = setup({ files, speech, onCreateDecoder: () => files.remove() });
    const result = await transcribing.jobs.transcription('parakeet', 0).advance(input(60_000));
    expect(result.pieces.length).toBeGreaterThan(5);
    await expect(access(path)).rejects.toThrow();

    // And after the speaker finder has started.
    await write();
    const speakers = setup({ files, onDiarize: () => files.remove() });
    const found = await speakers.jobs.findSpeakers(
      audio,
      { index: 0, startMs: 0, endMs: 60_000 },
      () => true,
    );
    expect(found?.speakers[0]?.local).toBe(60_000 * 16);
    await expect(access(path)).rejects.toThrow();
  });

  it('LiveJobs_WhenKeepGoingSaysNo_CoversOnlyWhatItDecoded', async () => {
    const { jobs, calls } = setup();
    const result = await jobs
      .transcription('parakeet', 0)
      .advance(input(60_000, { keepGoing: () => false }));
    expect(result.pieces).toEqual([]);
    expect(calls.decoders).toBe(0);

    const later = setup();
    let asked = 0;
    const stopped = await later.jobs
      .transcription('parakeet', 0)
      .advance(input(60_000, { keepGoing: () => ++asked < 3 }));
    expect(later.calls.decodes).toHaveLength(2);
    expect(stopped.pieces).toHaveLength(2);
    expect(stopped.coveredToMs).toBe(stopped.pieces[1]!.endMs);
    // asked once before the engine loaded, then once after each piece, and not again
    expect(asked).toBe(3);
  });

  it('LiveJobs_WhenKeepGoingSaysNo_InThePhrase_CoversUpToTheCut', async () => {
    // One phrase, cut in two where the speaker changes; keepGoing says no after the first part.
    const { jobs, calls } = setup({ speech: [[2_000, 6_000]] });
    const turns = [
      { startMs: 0, endMs: 4_000, speaker: 0 },
      { startMs: 4_000, endMs: 8_000, speaker: 1 },
    ];
    let asked = 0;
    const result = await jobs
      .transcription('parakeet', 0)
      .advance(input(20_000, { turns, keepGoing: () => ++asked < 2 }));
    expect(calls.decodes).toHaveLength(1);
    expect(result.pieces).toHaveLength(1);
    expect(result.pieces[0]!.endMs).toBeCloseTo(4_000, -2);
    expect(result.coveredToMs).toBe(result.pieces[0]!.endMs);

    // Without the no, both parts are decoded.
    const both = setup({ speech: [[2_000, 6_000]] });
    const whole = await both.jobs.transcription('parakeet', 0).advance(input(20_000, { turns }));
    expect(whole.pieces).toHaveLength(2);
    expect(whole.coveredToMs).toBeGreaterThan(result.coveredToMs);
  });

  it('LiveJobs_WithCutTurns_CutsThereInsteadOfAtTheTurns', async () => {
    const { jobs, calls } = setup({ speech: [[2_000, 6_000]] });
    const turns = [
      { startMs: 0, endMs: 4_000, speaker: 1 },
      { startMs: 4_000, endMs: 8_000, speaker: 2 },
    ];
    const cutTurns = [{ startMs: 0, endMs: 8_000, speaker: 1 }];
    await jobs.transcription('parakeet', 0).advance(input(20_000, { turns, cutTurns }));
    expect(calls.decodes).toHaveLength(1);
  });

  it('LiveJobs_WhenKeepGoingSaysNoInSilence_StopsReadingAfterTheChunk', async () => {
    // Ten minutes of room tone: no phrase, so only the per-chunk question can stop the read.
    const { jobs, source, calls } = setup({ speech: [] });
    let asked = 0;
    const result = await jobs
      .transcription('parakeet', 0)
      .advance(input(600_000, { keepGoing: () => ++asked < 3 }));
    // 3 asks: before the engine loads, after chunk 1, after chunk 2 (no)
    expect(asked).toBe(3);
    expect(source.reads.map((r) => r.offset)).toHaveLength(2);
    expect(result).toEqual({ pieces: [], coveredToMs: 0, decodeMs: 0, vocabularyHints: true });
    expect(calls.released).toBe(1);

    // Control: when it keeps saying yes, the whole stretch is read (20 chunks of 30 s).
    const whole = setup({ speech: [] });
    await whole.jobs.transcription('parakeet', 0).advance(input(600_000));
    expect(whole.source.reads).toHaveLength(20);
  });

  it('LiveJobs_WhenSilent_ReturnsNoPiecesAndKeepsCoveredTo', async () => {
    const { jobs, calls } = setup();
    // 0 to 2 s is room tone only.
    const quiet = jobs.transcription('parakeet', 0);
    const result = await quiet.advance(input(1_900));
    expect(result).toEqual({ pieces: [], coveredToMs: 0, decodeMs: 0, vocabularyHints: true });
    expect(calls.decoders).toBe(1);
    expect(calls.released).toBe(1);

    // The same job does give pieces once there is speech, so the empty result is not a broken reader.
    const speech = await quiet.advance(input(12_000));
    expect(speech.pieces).toHaveLength(1);
    expect(speech.coveredToMs).toBe(speech.pieces[0]!.endMs);
    const again = await quiet.advance(input(12_000));
    expect(again.pieces).toEqual([]);
    expect(again.coveredToMs).toBe(speech.coveredToMs);
  });

  it('LiveJobs_WhenDecodeThrows_ReleasesTheEngineAndTheTurn', async () => {
    const { jobs, turn, calls, source } = setup({ decodeFails: true });
    await expect(jobs.transcription('parakeet', 0).advance(input(30_000))).rejects.toThrow(
      'decode failed',
    );
    expect(calls.decodes).toHaveLength(1);
    expect(calls.released).toBe(1);
    expect(source.state).toEqual({ opened: 1, closed: 1 });
    expect(await turn.run('live', null, async () => 'free')).toBe('free');
  });

  it('LiveJobs_PassesTheCodesOfTheSpanAtEachPiece', async () => {
    const { jobs, calls } = setup();
    const result = await jobs.transcription('parakeet', 0).advance(
      input(30_000, {
        languages: [
          { fromMs: 0, codes: ['en'] },
          { fromMs: 10_000, codes: ['th', 'en'] },
        ],
      }),
    );
    expect(result.pieces.map((p) => [p.startMs < 10_000, p.codes])).toEqual([
      [true, ['en']],
      [true, ['en']],
      [false, ['th', 'en']],
      [false, ['th', 'en']],
    ]);
    expect(calls.decodes.map((d) => d.codes)).toEqual(result.pieces.map((p) => p.codes));
  });

  it('asks the speaker finder for the usual threshold, 2 threads and a signal that never aborts', async () => {
    const { jobs, calls } = setup();
    const found = await jobs.findSpeakers(
      audio,
      { index: 3, startMs: 10_000, endMs: 20_000 },
      () => true,
    );
    expect(calls.windows).toEqual([{ index: 3, threshold: 0.5, threads: 2, aborted: false }]);
    expect(found?.speakers[0]?.local).toBe(10_000 * 16);
  });
});
