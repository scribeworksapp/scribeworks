import { windowSimilarVoices } from '../core/speakers/windows.fixture';
import type { WindowResult } from '../core/speakers/Diarizer';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { describe, expect, it, vi } from 'vitest';
import type { AudioDecoder, PcmChunk } from '../core/audio/AudioDecoder';
import { createFakeHeadStarts } from '../core/headStart/fakeHeadStarts';
import type { HeadStart, HeadStartPiece } from '../core/headStart/HeadStart';
import type { LanguageSpan } from '../core/languages/spans';
import { runPipeline } from '../core/pipeline/runPipeline';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { Segment, SpeakerTurn } from '../core/recordings/types';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import { createFakeModelStore, createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import { createPhraseSegmenter } from '../speech/phraseSegmenter';
import { phraseLevelDb } from '../speech/phraseLevel';
import { concat, hiss, speech } from '../speech/test-support/synthetic';
import type { Decoder, Phrase } from '../speech/types';
import { createSherpaTranscriber } from './sherpaTranscriber';
import { createTranscribeStage } from './transcribeStage';

const EN: LanguageSpan[] = [{ fromMs: 0, codes: ['en'] }];
// Not Whisper, whose engine decodes a phrase with few words again in pieces.
const MODEL = 'sense-voice-small';

// Three phrases of different lengths, each after more than a second of silence: 800, 900 and 1000 ms of speech.
const three = concat(
  hiss(500, 0.002),
  speech(800),
  hiss(2000, 0.002, 2),
  speech(900),
  hiss(2000, 0.002, 3),
  speech(1000),
  hiss(1200, 0.002, 4),
);

// A 13 s phrase, 720 ms of pause (long enough to switch in, too short to merge or to stop two lines joining), a 5 s phrase,
// and a third a second and a half after it. The first two do not fit one 15 s phrase.
const long = concat(
  hiss(500, 0.002),
  speech(13_000),
  hiss(1200, 0.002, 2),
  speech(5000),
  hiss(2000, 0.002, 3),
  speech(800),
  hiss(1200, 0.002, 4),
);

// Speech-like noise, so that every sample says where in the recording it is.
function noisy(ms: number): Float32Array {
  const out = new Float32Array((ms * 16000) / 1000);
  let state = 5;
  for (let i = 0; i < out.length; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const envelope = 0.1 + 0.9 * Math.abs(Math.sin((Math.PI * 2.5 * i) / 16000));
    out[i] = 0.2 * envelope * ((state / 0xffffffff) * 2 - 1);
  }
  return out;
}

// 30 s of speech with no pause: the 15 s cap cuts it into phrases that touch (300 to 14 500, 14 500 to 28 880, and a
// last one).
const dense = concat(hiss(500, 0.002), noisy(30_000), hiss(1200, 0.002, 2));

// Where in the copy the audio the engine was given begins, found by its first samples (the engine's gain is one factor).
function copyPositionOf(samples: Float32Array, copy: Float32Array): number {
  for (let j = 0; j + 16 < copy.length; j++) {
    if (Math.abs(copy[j]!) < 1e-3) continue;
    const gain = samples[0]! / copy[j]!;
    let same = true;
    for (let k = 1; k < 16 && same; k++)
      same = Math.abs(samples[k]! - gain * copy[j + k]!) < 1e-4 * Math.abs(gain);
    if (same) return Math.round((j * 1000) / 16000);
  }
  return -1;
}

const msOf = (pcm: Float32Array) => Math.round((pcm.length * 1000) / 16000);

function phrasesOf(pcm: Float32Array): Phrase[] {
  const phrases: Phrase[] = [];
  const segmenter = createPhraseSegmenter(0, (phrase) => phrases.push(phrase), 15_000);
  for (let at = 0; at < pcm.length; at += 8000) segmenter.push(pcm.subarray(at, at + 8000));
  segmenter.flush();
  return phrases;
}

// The engine says how long the audio it was given is, so a piece that was cut earlier or later reads differently.
const textOf = (samples: Float32Array) => `w${Math.round(samples.length / 16)}`;

function lengthEngine(
  seen: { codes: (readonly string[])[]; decodes: number[] } = { codes: [], decodes: [] },
) {
  const engine: Decoder = {
    modelId: MODEL,
    decode: async (samples, codes) => {
      seen.codes.push(codes);
      seen.decodes.push(Math.round(samples.length / 16));
      return { text: textOf(samples), language: 'en', ms: 7 };
    },
    release: async () => undefined,
  };
  return { engine, seen };
}

// What the live job would have kept of the first `count` phrases, on the copy's clock.
function pieces(pcm: Float32Array, count: number): HeadStartPiece[] {
  return phrasesOf(pcm)
    .slice(0, count)
    .map((phrase) => ({
      startMs: phrase.startedAtMs,
      endMs: phrase.endedAtMs,
      text: textOf(phrase.samples),
      language: 'en',
      levelDb: phraseLevelDb(phrase.samples),
      codes: ['en'],
    }));
}

function record(list: HeadStartPiece[], extra: Partial<HeadStart> = {}): HeadStart {
  return {
    version: 1,
    recordingId: 'r1',
    cut: 'none',
    windows: [],
    modelId: MODEL,
    pieces: list,
    coveredToMs: list.at(-1)?.endMs ?? 0,
    decodeMs: 14,
    vocabularyHints: false,
    ...extra,
  };
}

// Serves the audio from fromMs on, half a second at a time, and records where each read started.
function scriptedDecoder(pcm: Float32Array, starts: number[] = []): AudioDecoder {
  return {
    decode: async function* (_uri, { fromMs }): AsyncGenerator<PcmChunk> {
      starts.push(fromMs);
      for (let at = Math.round((fromMs * 16000) / 1000); at < pcm.length; at += 8000)
        yield { startMs: (at * 1000) / 16000, samples: pcm.subarray(at, at + 8000) };
    },
  };
}

// The same recording as the m4a reads it when it started `lateMs` after the copy (negative: before it).
const shifted = (pcm: Float32Array, lateMs: number) =>
  lateMs >= 0
    ? concat(hiss(lateMs, 0.002, 9), pcm)
    : pcm.subarray(Math.round((-lateMs * 16000) / 1000));

async function setup(options: {
  pcm: Float32Array;
  head?: HeadStart;
  engine?: Decoder;
  turns?: SpeakerTurn[];
  languages?: LanguageSpan[];
  power?: ReturnType<typeof createFakePowerPolicy>;
  thermal?: ReturnType<typeof createFakeThermal>;
  // The length the row says the recording has; the audio's own length by default.
  durationMs?: number;
  // The windows saved on the phone for the row.
  window?: WindowResult;
  // The selected model; MODEL by default.
  model?: string;
}) {
  const repo = createMemoryRepo({ now: () => '2026-12-05T00:00:00Z' });
  const starts: number[] = [];
  const headStarts = createFakeHeadStarts(options.head ? { r1: options.head } : {});
  const power = options.power ?? createFakePowerPolicy();
  const models = createFakeModelStore();
  await models.select(options.model ?? MODEL);
  const windows = createMemoryWindowStore();
  const stage = createTranscribeStage({
    windows,
    headStarts,
    transcriber: createSherpaTranscriber({
      createDecoder: async () => options.engine ?? lengthEngine().engine,
    }),
    decoder: scriptedDecoder(options.pcm, starts),
    models,
    power,
    thermal: options.thermal,
    now: () => '2026-12-05T08:29:00+07:00',
  });
  const { recording } = await repo.add({
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    externalId: 'r1',
    title: 'r1',
    recordedAt: '2026-12-05T07:15:00+07:00',
    durationMs: options.durationMs ?? msOf(options.pcm),
    audioUri: 'file:///a.m4a',
    mimeType: 'audio/mp4',
    stage: 'queued',
    languages: options.languages ?? EN,
  });
  await repo.update(recording.id, {
    speakers: { ...recording.speakers!, state: options.turns ? 'done' : 'skipped' },
  });
  if (options.window) await windows.append(recording.id, options.window);
  if (options.turns) await repo.saveTurns(recording.id, options.turns);
  const pipeline = runPipeline([stage], {
    repo,
    signal: new AbortController().signal,
    now: () => '2026-12-05T00:00:00Z',
  });
  const run = async () => {
    pipeline.kick();
    await pipeline.idle();
    return (await repo.get(recording.id))!;
  };
  return { repo, recording, run, starts, headStarts, power };
}

// Where the stage opens the decoder: 10 s before the switch-over, to warm the phrase finder.
const warm = (switchMs: number) => Math.max(0, switchMs - 10_000);

const lines = (segments: Segment[]) =>
  segments.map((s) => ({ text: s.text, startMs: s.startMs, endMs: s.endMs, speaker: s.speaker }));

// What a run without a head start gives for the three-phrase recording: one line for each phrase.
const asToday = [
  { text: 'w1280', startMs: 320, endMs: 1600, speaker: undefined },
  { text: 'w1380', startMs: 3120, endMs: 4500, speaker: undefined },
  { text: 'w1480', startMs: 6020, endMs: 7500, speaker: undefined },
];

describe('transcribeStage with a head start', () => {
  it('Transcribe_WithAHeadStart_GivesTheSameLinesAsWithout', async () => {
    // Speaker 1 talks through the first two phrases and speaker 2 the third.
    const turns: SpeakerTurn[] = [
      { startMs: 0, endMs: 20_500, speaker: 1 },
      { startMs: 20_500, endMs: 40_000, speaker: 2 },
    ];
    const whole = await setup({ pcm: long, turns });
    await whole.run();
    // The first two phrases are one sentence cut by the cap: one line.
    expect(lines(await whole.repo.segments(whole.recording.id))).toEqual([
      { text: 'w13480 w5480', startMs: 320, endMs: 20_000, speaker: 1 },
      { text: 'w1260', startMs: 21_520, endMs: 22_780, speaker: 2 },
    ]);

    const seen = lengthEngine();
    const split = await setup({
      pcm: long,
      turns,
      engine: seen.engine,
      head: record(pieces(long, 2), { cut: 'turns' }),
    });
    const done = await split.run();
    expect(lines(await split.repo.segments(split.recording.id))).toEqual([
      { text: 'w13480 w5480', startMs: 320, endMs: 20_000, speaker: 1 },
      { text: 'w1260', startMs: 21_520, endMs: 22_780, speaker: 2 },
    ]);
    // The switch falls in the middle of the pause (13 800 to 14 520); the second phrase is decoded again and joins
    // the first, which was held, not flushed.
    expect(split.starts).toEqual([warm(14_160)]);
    expect(seen.seen.decodes).toEqual([5480, 1260]);
    expect(done).toMatchObject({ stage: 'transcribed', words: 3 });
  });

  it('Transcribe_AfterAHeadStart_KeepsTodaysCuts_AlsoWhenStoppedAndContinued', async () => {
    // Three phrases; the rule's turns change speaker inside the second and the third.
    const pcm = concat(
      hiss(500, 0.002),
      speech(800),
      hiss(2000, 0.002, 2),
      speech(3000),
      hiss(2000, 0.002, 3),
      speech(3000),
      hiss(1200, 0.002, 4),
    );
    const turns: SpeakerTurn[] = [
      { startMs: 0, endMs: 5000, speaker: 1 },
      { startMs: 5000, endMs: 10_500, speaker: 2 },
      { startMs: 10_500, endMs: 20_000, speaker: 1 },
    ];
    const power = createFakePowerPolicy();
    const seen = lengthEngine();
    const stopping: Decoder = {
      ...seen.engine,
      decode: async (samples, codes) => {
        const decoded = await seen.engine.decode(samples, codes);
        if (seen.seen.decodes.length === 1) power.set({ level: 0.1, charging: false });
        return decoded;
      },
    };
    // A model whose speakers the rule only names.
    const model = 'parakeet-tdt-0.6b-int8';
    const t = await setup({
      pcm,
      turns,
      model,
      engine: stopping,
      power,
      window: windowSimilarVoices(5000, 20_000),
      head: record(pieces(pcm, 1), { cut: 'turns', modelId: model }),
    });
    expect((await t.run()).stage).toBe('paused_battery');
    power.set({ level: 1, charging: true });
    expect((await t.run()).stage).toBe('transcribed');
    // One decode a phrase, before and after the stop: the rule's turns cut nothing.
    expect(seen.seen.decodes).toHaveLength(2);
    expect(Math.min(...seen.seen.decodes)).toBeGreaterThan(3000);
  });

  it('Transcribe_WithAHeadStart_DecodesOnlyTheRest', async () => {
    const seen = lengthEngine();
    const { repo, recording, run } = await setup({
      pcm: three,
      engine: seen.engine,
      head: record(pieces(three, 2)),
    });
    await run();
    // The second phrase is dropped with the gap before it: it and the third are decoded from the m4a.
    expect(seen.seen.decodes).toEqual([1380, 1480]);
    expect(lines(await repo.segments(recording.id))).toEqual(asToday);
  });

  it('Transcribe_WhenModelDiffers_IgnoresAndClears', async () => {
    const { repo, recording, run, starts, headStarts } = await setup({
      pcm: three,
      head: record(pieces(three, 2), { modelId: 'parakeet-tdt-0.6b-int8' }),
    });
    await run();
    expect(lines(await repo.segments(recording.id))).toEqual(asToday);
    expect(starts).toEqual([0]);
    expect(headStarts.clears).toEqual(['r1']);
  });

  it('Transcribe_WhenCutDiffers_IgnoresAndClears', async () => {
    // The row has no speakers, so a record cut at turns does not fit; and the other way round.
    const none = await setup({ pcm: three, head: record(pieces(three, 2), { cut: 'turns' }) });
    await none.run();
    expect(lines(await none.repo.segments(none.recording.id))).toEqual(asToday);
    expect(none.starts).toEqual([0]);
    expect(none.headStarts.clears).toEqual(['r1']);

    const turns: SpeakerTurn[] = [{ startMs: 0, endMs: 20_000, speaker: 1 }];
    const cut = await setup({ pcm: three, turns, head: record(pieces(three, 2), { cut: 'none' }) });
    await cut.run();
    expect(lines(await cut.repo.segments(cut.recording.id))).toEqual(
      asToday.map((line) => ({ ...line, speaker: 1 })),
    );
    expect(cut.starts).toEqual([0]);
    expect(cut.headStarts.clears).toEqual(['r1']);
  });

  it('Transcribe_WhenTheRecordIsLongerThanTheRecording_IgnoresAndClears', async () => {
    const live = pieces(three, 3);
    const over = msOf(three) + 501;
    // Covered to more than 500 ms past the end.
    const covered = await setup({ pcm: three, head: record(live, { coveredToMs: over }) });
    await covered.run();
    expect(lines(await covered.repo.segments(covered.recording.id))).toEqual(asToday);
    expect(covered.starts).toEqual([0]);
    expect(covered.headStarts.clears).toEqual(['r1']);

    // The last piece ends more than 500 ms past the end.
    const last = live.map((p, i) => (i === 2 ? { ...p, endMs: over } : p));
    const piece = await setup({ pcm: three, head: record(last, { coveredToMs: 3000 }) });
    await piece.run();
    expect(lines(await piece.repo.segments(piece.recording.id))).toEqual(asToday);
    expect(piece.starts).toEqual([0]);
    expect(piece.headStarts.clears).toEqual(['r1']);
  });

  it('Transcribe_WhenTheRecordIsExactly500msLonger_IsUsed', async () => {
    const seen = lengthEngine();
    const { headStarts, run } = await setup({
      pcm: three,
      engine: seen.engine,
      head: record(pieces(three, 2), { coveredToMs: msOf(three) + 500 }),
    });
    await run();
    expect(seen.seen.decodes).toEqual([1380, 1480]);
    expect(headStarts.clears).toEqual(['r1']);
  });

  it('Transcribe_WhenLanguageChanged_DecodesAgainFromThere', async () => {
    const seen = lengthEngine();
    const live = pieces(three, 3);
    // Thai from 3 s on: the second and third pieces were decoded as English.
    const languages: LanguageSpan[] = [
      { fromMs: 0, codes: ['en'] },
      { fromMs: 3000, codes: ['th'] },
    ];
    const { repo, recording, run, starts } = await setup({
      pcm: three,
      engine: seen.engine,
      head: record(live),
      languages,
    });
    await run();
    // The first piece has the language of the row and stays. Covered to the start of the second, less the margin.
    expect(starts).toEqual([warm(live[1]!.startMs - 150)]);
    expect(seen.seen.codes).toEqual([['th'], ['th']]);
    // Decoded again from a new start, so the times of the later lines can move by a frame.
    const after = await repo.segments(recording.id);
    expect(after).toHaveLength(3);
    expect(lines(after.slice(0, 1))).toEqual(asToday.slice(0, 1));
  });

  it('Transcribe_WhenTheLanguagesAreTheSameInAnotherOrder_KeepsThePieces', async () => {
    const seen = lengthEngine();
    const live = pieces(three, 2).map((p) => ({ ...p, codes: ['th', 'en'] }));
    const { run, starts } = await setup({
      pcm: three,
      engine: seen.engine,
      head: record(live),
      languages: [{ fromMs: 0, codes: ['en', 'th'] }],
    });
    await run();
    expect(seen.seen.decodes).toEqual([1380, 1480]);
    expect(starts).toHaveLength(1);
  });

  describe('when the recording and the copy are 300 ms apart', () => {
    it.each([300, -300])(
      'Transcribe_WhenTheRecordingIs300msOff_LosesAndRepeatsNothing (m4a %i ms later)',
      async (late) => {
        const seen = lengthEngine();
        const { repo, recording, run } = await setup({
          pcm: shifted(three, late),
          engine: seen.engine,
          head: record(pieces(three, 2)),
        });
        await run();
        // Each phrase is read once, whole: the first from the copy, the other two from the m4a.
        expect((await repo.segments(recording.id)).map((s) => s.text)).toEqual([
          'w1280',
          'w1380',
          'w1480',
        ]);
        expect(seen.seen.decodes).toEqual([1380, 1480]);
      },
    );

    it.each([300, -300])(
      'Transcribe_WithDenseSpeechAnd300msOff_LosesAtMost160ms (m4a %i ms later)',
      async (late) => {
        // Several switch points: the lead-in decides where the cap cuts the speech and so where the switch falls.
        for (const lead of [500, 537, 574, 611, 648, 685, 722, 759]) {
          const copy = concat(hiss(lead, 0.002), noisy(30_000), hiss(1200, 0.002, 2));
          const live = pieces(copy, 1);
          const switchMs = Math.round(live[0]!.endMs - 150);
          // The recorder writes the copy and the m4a 300 ms apart: the m4a at T holds what the copy held at T - late.
          const heard: number[] = [];
          const engine: Decoder = {
            modelId: MODEL,
            decode: async (samples) => {
              heard.push(copyPositionOf(samples, copy));
              return { text: 'speech', language: 'en', ms: 1 };
            },
            release: async () => undefined,
          };
          const { run, starts } = await setup({
            pcm: shifted(copy, late),
            engine,
            head: record(live),
            durationMs: msOf(copy),
          });
          await run();
          // No pause to switch in: 150 ms before the end of the piece, and the decoder opens 10 s earlier.
          expect(starts).toEqual([warm(switchMs)]);
          // The m4a at the switch holds the copy at switchMs - late. The copy up to the end of the piece is in the
          // lines, so the loss is the copy between the end of the piece and where the first phrase begins.
          const holds = switchMs - late;
          expect(Math.max(0, holds - live[0]!.endMs)).toBeLessThanOrEqual(160);
          // The phrase finder knows the room, so it starts within a frame or two of the switch.
          expect(heard[0]! - holds).toBeGreaterThanOrEqual(0);
          expect(heard[0]! - holds).toBeLessThanOrEqual(40);
        }
      },
    );
  });

  it('Transcribe_WhenCoveredToTheEnd_FinishesWithoutDecoding', async () => {
    // Every phrase was decoded while recording and none is left: the m4a is read from 150 ms before the end of the
    // piece, which is silence, and the engine is never asked.
    const seen = lengthEngine();
    const all = pieces(dense, 3);
    const { repo, recording, run, starts } = await setup({
      pcm: dense,
      engine: seen.engine,
      head: record(all),
    });
    const done = await run();
    expect(seen.seen.decodes).toEqual([]);
    expect(starts).toEqual([warm(all[2]!.endMs - 150)]);
    expect(done).toMatchObject({ stage: 'transcribed', progress: 1 });
    // The third piece does not join: the line would be over 30 s.
    expect(lines(await repo.segments(recording.id))).toEqual([
      { text: 'w14200 w14380', startMs: 300, endMs: 28_880, speaker: undefined },
      { text: 'w1880', startMs: 28_880, endMs: 30_760, speaker: undefined },
    ]);
  });

  it('Transcribe_WhenDeletedWhileWaiting_SavesNothing', async () => {
    const seen = lengthEngine();
    const { repo, recording, run, headStarts, starts } = await setup({
      pcm: three,
      engine: seen.engine,
      head: record(pieces(three, 2)),
    });
    const release = headStarts.holdFinish();
    const running = run();
    // The row is saved as transcribing before the wait, so wait until the stage is in it.
    await vi.waitFor(() => expect(headStarts.finishes).toEqual(['r1']));
    await repo.softDelete(recording.id);
    release();
    const row = await running;
    expect(row.deletedAt).toBeDefined();
    expect(await repo.segments(recording.id)).toEqual([]);
    expect(row.stage).toBe('transcribing');
    expect(row.words).toBeUndefined();
    expect(seen.seen.decodes).toEqual([]);
    expect(starts).toEqual([]);
    expect(headStarts.clears).toEqual(['r1']);
  });

  it('Transcribe_WhenPausedBeforeALine_KeepsTheHeadStart', async () => {
    const power = createFakePowerPolicy();
    const { repo, recording, run, headStarts, starts } = await setup({
      pcm: three,
      head: record(pieces(three, 2), { decodeMs: 1000, vocabularyHints: true }),
      power,
    });
    // The battery runs low while the stage waits for the head start, so the run stops as it starts.
    const release = headStarts.holdFinish();
    const running = run();
    await vi.waitFor(() => expect(headStarts.finishes).toEqual(['r1']));
    power.set({ level: 0.1, charging: false });
    release();
    const paused = await running;
    expect(paused.stage).toBe('paused_battery');
    expect(await repo.segments(recording.id)).toEqual([]);
    // Nothing of it was used, so none of its time or hints are counted yet and it is still there for the next run.
    expect(paused.transcription).toMatchObject({ transcribingMs: 0, batteryPauses: 1 });
    expect(paused.transcription?.vocabularyHints).toBeFalsy();
    expect(headStarts.clears).toEqual([]);
    expect(headStarts.records.has('r1')).toBe(true);

    power.set({ level: 1, charging: true });
    const done = await run();
    expect(done.stage).toBe('transcribed');
    expect(lines(await repo.segments(recording.id))).toEqual(asToday);
    expect(starts).toHaveLength(2);
    expect(starts[0]).toBe(starts[1]);
    expect(headStarts.clears).toEqual(['r1']);
    // The record's decode time and hints, once, and the engine's own 7 ms for each of the two phrases decoded.
    expect(done.transcription).toMatchObject({ transcribingMs: 1014, vocabularyHints: true });
  });

  it('Transcribe_WhenPausedAfterALine_ResumesFromTheLastLine', async () => {
    const power = createFakePowerPolicy();
    const seen = lengthEngine();
    const stopping: Decoder = {
      ...seen.engine,
      decode: async (samples, codes) => {
        const decoded = await seen.engine.decode(samples, codes);
        // The battery runs low as the first phrase after the switch is decoded; its line and the one before are stored.
        if (seen.seen.decodes.length === 1) power.set({ level: 0.1, charging: false });
        return decoded;
      },
    };
    const { repo, recording, run, headStarts, starts } = await setup({
      pcm: three,
      engine: stopping,
      head: record(pieces(three, 2), { decodeMs: 1000 }),
      power,
    });
    const paused = await run();
    expect(paused.stage).toBe('paused_battery');
    const kept = await repo.segments(recording.id);
    expect(kept.map((s) => s.text)).toEqual(['w1280', 'w1380']);
    // A line is stored, so the record is spent: its time is counted and it is gone.
    expect(headStarts.clears).toEqual(['r1']);
    expect(paused.transcription?.transcribingMs).toBe(1007);

    power.set({ level: 1, charging: true });
    const done = await run();
    expect(done.stage).toBe('transcribed');
    // The next run starts where the last line ended and does not ask for the head start.
    expect(starts).toHaveLength(2);
    expect(starts[1]).toBe(kept[1]!.endMs);
    expect(headStarts.finishes).toEqual(['r1']);
    expect(lines(await repo.segments(recording.id))).toEqual(asToday);
    expect(done.transcription?.transcribingMs).toBe(1014);
  });

  it('Transcribe_AfterTranscribeAgain_StartsFromNothing', async () => {
    const seen = lengthEngine();
    const { repo, recording, run, starts, headStarts } = await setup({
      pcm: three,
      engine: seen.engine,
      head: record(pieces(three, 2)),
    });
    await run();
    expect(seen.seen.decodes).toEqual([1380, 1480]);
    // Transcribe again: the lines and the run go, and the row is queued.
    await repo.clearSegments(recording.id);
    await repo.update(recording.id, { stage: 'queued', transcription: undefined });
    const again = await run();
    expect(starts).toHaveLength(2);
    expect(starts[1]).toBe(0);
    expect(lines(await repo.segments(recording.id))).toEqual(asToday);
    expect(again.transcription?.transcribingMs).toBe(21);
    expect(headStarts.finishes).toEqual(['r1', 'r1']);
    expect(headStarts.records.size).toBe(0);
  });

  it('Transcribe_CountsTheHeadStartsDecodeTimeOnce', async () => {
    const { run, headStarts } = await setup({
      pcm: three,
      head: record(pieces(three, 2), { decodeMs: 500, vocabularyHints: true }),
    });
    const done = await run();
    // 500 from the record, 7 for each of the two phrases decoded after Stop.
    expect(done.transcription).toMatchObject({ transcribingMs: 514, vocabularyHints: true });
    expect(headStarts.clears).toEqual(['r1']);
  });

  it('Transcribe_WithoutAHeadStart_DoesNotCountOne', async () => {
    const { run } = await setup({ pcm: three });
    const done = await run();
    expect(done.transcription).toMatchObject({ transcribingMs: 21 });
    expect(done.transcription?.vocabularyHints).toBeFalsy();
  });

  it('Transcribe_WhenARowHasLines_DoesNotAskForAHeadStartAndClearsIt', async () => {
    const { repo, recording, run, headStarts } = await setup({
      pcm: three,
      head: record(pieces(three, 2)),
    });
    await repo.appendSegments(recording.id, [{ startMs: 320, endMs: 1600, text: 'w1280' }]);
    await run();
    expect(headStarts.finishes).toEqual([]);
    expect(headStarts.clears).toEqual(['r1']);
    expect(headStarts.records.has('r1')).toBe(false);
  });

  it('Transcribe_AfterAKillWithLines_TranscribeAgainStartsFromNothing', async () => {
    // The first run is killed after its first line is stored: the app dies, the row stays transcribing with a line.
    const seen = lengthEngine();
    const { repo, recording, run, starts, headStarts } = await setup({
      pcm: three,
      engine: seen.engine,
      head: record(pieces(three, 2)),
    });
    let writes = 0;
    const append = repo.appendSegments;
    repo.appendSegments = async (id, segments) => {
      await append(id, segments);
      if (++writes === 1) throw new Error('killed');
    };
    await run();
    repo.appendSegments = append;
    // The record went before the line was stored, so it is gone however the run ended.
    expect(headStarts.records.has('r1')).toBe(false);
    expect((await repo.segments(recording.id)).length).toBeGreaterThan(0);

    // Transcribe again.
    await repo.clearSegments(recording.id);
    await repo.update(recording.id, { stage: 'queued', transcription: undefined });
    seen.seen.decodes.length = 0;
    starts.length = 0;
    await run();
    expect(starts).toEqual([0]);
    expect(seen.seen.decodes).toEqual([1280, 1380, 1480]);
    expect(lines(await repo.segments(recording.id))).toEqual(asToday);
  });

  it('Transcribe_ClearsTheHeadStartBeforeTheFirstLineIsStored', async () => {
    const { repo, recording, run, headStarts } = await setup({
      pcm: three,
      head: record(pieces(three, 2)),
    });
    const append = repo.appendSegments;
    let recordWhenStored: boolean | undefined;
    repo.appendSegments = async (id, segments) => {
      recordWhenStored ??= headStarts.records.has('r1');
      await append(id, segments);
    };
    await run();
    expect(recordWhenStored).toBe(false);
    expect((await repo.segments(recording.id)).length).toBe(3);
  });

  it('Transcribe_WhenTheRunFails_ClearsTheHeadStart', async () => {
    const failing: Decoder = {
      modelId: MODEL,
      decode: async () => {
        throw new Error('The model failed.');
      },
      release: async () => undefined,
    };
    const { run, headStarts } = await setup({
      pcm: three,
      engine: failing,
      head: record(pieces(three, 2)),
    });
    expect((await run()).stage).toBe('failed');
    expect(headStarts.clears).toEqual(['r1']);
  });
});
