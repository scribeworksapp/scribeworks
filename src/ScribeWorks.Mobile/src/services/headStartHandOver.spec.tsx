// The hand-over at Stop, through the real stages, jobs, runner and pipeline: a recording that was worked on while it ran
// must give the transcript it gives with the switch off. Import the fixture first, because it mocks modules.
import {
  audioSlice,
  createJourney,
  JOURNEY_MS,
  type HeardBurst,
  type Journey,
  type JourneyLayout,
  type Variant,
} from './headStartJourney.fixture';
import { File, FileMode } from 'expo-file-system';
import type { AudioDecoder } from '../core/audio/AudioDecoder';
import type { HeadStart } from '../core/headStart/HeadStart';
import type { LocalRecording, Segment } from '../core/recordings/types';
import type { Transcriber } from '../core/transcribe/Transcriber';

jest.setTimeout(180_000);

const MINUTE = 60_000;
// The phrase finder's warm-up before the switch-over (sherpaTranscriber WARM_MS).
const WARM_MS = 10_000;
// One burst of the made-up speech, and one frame of the scripted decoder, are 32 ms.
const FRAME_MS = 32;
// Contract change 2, point 3: times from the copy and from the m4a can differ by this much.
const TIME_SLACK_MS = 20;

// ---- Seeing what the transcription reads ---------------------------------------------------------------------------
// The audio the transcribe stage's transcriber asks the decoder for. The fixture's engines see only the phrases cut out of
// it, so the warm-up audio that only the phrase finder reads is counted here: each read has its start and the seconds
// of every chunk. jest hoists this mock above the imports; the fixture's createTranscriber is the one that gets wrapped.
interface Read {
  fromMs: number;
  chunks: { startMs: number; seconds: number }[];
}
const reads: Read[] = [];

function mockWatch(inner: AudioDecoder): AudioDecoder {
  return {
    decode: (uri, options) => {
      const read: Read = { fromMs: options.fromMs, chunks: [] };
      reads.push(read);
      const iterator = inner.decode(uri, options)[Symbol.asyncIterator]();
      return {
        [Symbol.asyncIterator]: () => ({
          async next() {
            const step = await iterator.next();
            if (!step.done) {
              read.chunks.push({
                startMs: step.value.startMs,
                seconds: step.value.samples.length / 16_000,
              });
            }
            return step;
          },
        }),
      };
    },
  };
}

jest.mock('./transcriber', () => {
  const actual = jest.requireActual('./transcriber');
  return {
    ...actual,
    createTranscriber: (...args: unknown[]): Transcriber => {
      const real = actual.createTranscriber(...args) as Transcriber;
      return {
        transcribe: (rec, options) =>
          real.transcribe(rec, { ...options, decoder: mockWatch(options.decoder) }),
      };
    },
  };
});

// ---- Runs ----------------------------------------------------------------------------------------------------------

type Line = Pick<Segment, 'startMs' | 'endMs' | 'text' | 'speaker'>;

interface Run {
  journey: Journey;
  id: string;
  row: LocalRecording;
  lines: Line[];
  heard: Map<string, HeardBurst>;
  // The record just before Stop; null with the switch off.
  before: HeadStart | null;
  // What the transcriber read after Stop.
  reads: Read[];
  // Where the transcriber took over, on the m4a's clock: 0 with no head start. Read off the start of its read, which is the
  // warm-up before the switch.
  switchMs: number;
}

interface RunOptions {
  switchOn: boolean;
  layout?: JourneyLayout;
  variant?: Variant;
  // The copy's lead over the m4a (the fixture's copyLeadMs).
  lead?: number;
  recordMs?: number;
  stop?: 'app' | 'card';
}

// The fake native reports a readyMs of the recorded time, whatever length its copy has. A real native reports only what
// it has written, so for a copy that runs behind the m4a (a negative lead) the reports are cut by the lag, here by wrapping
// the card before the app is built again.
async function createLaggingJourney(options: Parameters<typeof createJourney>[0], lead: number) {
  const journey = await createJourney(options);
  if (lead >= 0) return journey;
  const { card } = journey;
  const addListener = card.addListener.bind(card) as (event: string, listener: unknown) => unknown;
  const getLiveAudio = card.getLiveAudio.bind(card);
  const honest = <T extends { readyMs: number }>(audio: T): T => ({
    ...audio,
    readyMs: audio.readyMs + lead,
  });
  Object.assign(card, {
    addListener: (event: string, listener: (audio: { readyMs: number }) => void) =>
      event === 'onLiveAudio'
        ? addListener(event, (audio: { readyMs: number }) => listener(honest(audio)))
        : addListener(event, listener),
    getLiveAudio: () => {
      const audio = getLiveAudio();
      return audio && honest(audio);
    },
  });
  journey.kill();
  await journey.restart();
  return journey;
}

async function run(options: RunOptions): Promise<Run> {
  const { layout = 'spaced', variant = 0, lead = 0, recordMs = JOURNEY_MS } = options;
  const journey = await createLaggingJourney(
    { switchOn: options.switchOn, copyLeadMs: lead, audio: { layout, variant } },
    lead,
  );
  const id = await journey.startRecording();
  await journey.record(recordMs);
  return finish(journey, id, options.stop ?? 'app');
}

async function finish(journey: Journey, id: string, stop: 'app' | 'card'): Promise<Run> {
  const before = await journey.headStartStore.load(id);
  reads.length = 0;
  if (stop === 'card') await journey.stopFromCard();
  else await journey.stopInApp();
  await journey.settle();
  const row = (await journey.rowOf(id))!;
  const seen = [...reads];
  const first = seen[0];
  return {
    journey,
    id,
    row,
    lines: await journey.transcriptOf(id),
    heard: await journey.heardOf(id),
    before,
    reads: seen,
    switchMs: first && first.fromMs > 0 ? first.fromMs + WARM_MS : 0,
  };
}

// One run shared by the tests that look at it. A test run on its own makes it.
function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => (made ??= make());
}

const baseline = once(() => run({ switchOn: false }));
const spaced = once(() => run({ switchOn: true }));
const denseBaseline = once(() => run({ switchOn: false, layout: 'dense', variant: 1 }));

const tagsOf = (text: string) => [...text.matchAll(/([ab]\d+):\d+/g)].map((match) => match[1]!);
const shape = (lines: readonly Line[]) =>
  lines.map((line) => ({ tags: tagsOf(line.text), speaker: line.speaker }));

// The bursts whose audio the switch is in, or that it could repeat or lose: from the longest loss before it (150 ms) to the
// longest repeat after it (300 ms of offset and 150 ms of margin).
function burstsAtSwitch(journey: Journey, id: string, switchMs: number) {
  return journey
    .audioOf(id)
    .bursts.filter((burst) => burst.startMs < switchMs + 450 && burst.endMs > switchMs - 150);
}

function deltaOf(off: Run, on: Run, tag: string) {
  return (on.heard.get(tag)?.heardMs ?? 0) - (off.heard.get(tag)?.heardMs ?? 0);
}

// The same lines, as the contract allows: text and speaker equal, times within 20 ms.
function expectSameLines(off: Run, on: Run) {
  expect(on.lines).toHaveLength(off.lines.length);
  for (const [i, line] of on.lines.entries()) {
    const expected = off.lines[i]!;
    expect(line.text).toBe(expected.text);
    expect(line.speaker).toBe(expected.speaker);
    expect(Math.abs(line.startMs - expected.startMs)).toBeLessThanOrEqual(TIME_SLACK_MS);
    expect(Math.abs(line.endMs - expected.endMs)).toBeLessThanOrEqual(TIME_SLACK_MS);
  }
}

const gapAround = (journey: Journey, id: string, atMs: number) =>
  journey
    .audioOf(id)
    .bursts.every((burst) => atMs < burst.startMs - 500 || atMs > burst.endMs + 500);

function expectEveryBurstHeardOnce(off: Run, on: Run, maxDeltaMs: number) {
  expect([...on.heard.keys()].sort()).toEqual([...off.heard.keys()].sort());
  for (const tag of off.heard.keys()) {
    expect(Math.abs(deltaOf(off, on, tag))).toBeLessThanOrEqual(maxDeltaMs);
    expect(on.heard.get(tag)!.lines).toBe(off.heard.get(tag)!.lines);
    expect(on.heard.get(tag)!.speakers).toEqual(off.heard.get(tag)!.speakers);
  }
}

describe('the hand-over at Stop', () => {
  it('HandOver_SwitchOnAndOff_GiveTheSameTranscript', async () => {
    const off = await baseline();
    const on = await spaced();

    // The collector works: with the switch off the transcriber reads the whole recording, from 0, and the head start has
    // nothing; with it on, the transcriber takes over from a point inside the recording.
    expect(off.before).toBeNull();
    expect(off.reads).toHaveLength(1);
    expect(off.reads[0]!.fromMs).toBe(0);
    expect(on.reads).toHaveLength(1);
    expect(on.switchMs).toBeGreaterThan(500_000);

    // Where it takes over: in the middle of the gap before the last piece that follows a gap of 600 ms, which is dropped
    // with everything after it (C7), and so not at coveredToMs and in no burst.
    const pieces = on.before!.pieces;
    const last = pieces.at(-1)!;
    const beforeLast = pieces.at(-2)!;
    expect(last.startMs - beforeLast.endMs).toBeGreaterThanOrEqual(600);
    expect(on.switchMs).toBe(Math.round((beforeLast.endMs + last.startMs) / 2));
    expect(on.switchMs).toBeLessThan(on.before!.coveredToMs);
    expect(gapAround(on.journey, on.id, on.switchMs)).toBe(true);

    // The same transcript. Only a phrase that holds the switch may differ in text, and in this recording, with a pause of
    // 2 s or more between bursts, no phrase does, so nothing may. Times may differ by up to 20 ms, the one allowance of
    // contract change 2 (the copy's samples and the m4a's frames are cut in other places).
    expect(on.lines).toHaveLength(61);
    expectSameLines(off, on);
    expect(on.row).toMatchObject({ stage: 'uploaded', speakers: { state: 'done', count: 3 } });
    expect(await on.journey.headStartStore.ids()).toEqual([]);
    expect(await on.journey.card.liveCopies()).toEqual([]);
    expect(on.journey.engines.maxConcurrent).toBe(1);
  });

  it('HandOver_AfterStop_OnlyTheTailIsDecoded', async () => {
    const off = await baseline();
    const on = await spaced();
    const { engines } = on.journey;
    const switchMs = on.switchMs;
    const tailSeconds = (JOURNEY_MS - switchMs) / 1000;

    // The collector: with the switch off, everything is decoded after Stop; with it on, the head start decoded most of it
    // while recording.
    expect(off.journey.engines.secondsOf('decode', { phase: 'afterStop' })).toBeGreaterThan(400);
    expect(engines.secondsOf('decode', { who: 'live', phase: 'recording' })).toBeGreaterThan(400);

    // The transcriber read the 10 s before the switch for the phrase finder, then the tail to the end: counted apart.
    const [read] = on.reads;
    const readSeconds = read!.chunks.reduce((sum, chunk) => sum + chunk.seconds, 0);
    expect(read!.fromMs).toBe(switchMs - WARM_MS);
    expect(read!.chunks[0]!.startMs).toBe(switchMs - WARM_MS);
    const warmSeconds = WARM_MS / 1000;
    expect(readSeconds - warmSeconds).toBeCloseTo(tailSeconds, 1);

    // No engine got any of the warm-up: what a decode got after Stop is at most the tail, and every burst it heard begins
    // after the switch, none before it.
    const afterStop = engines.calls.filter((call) => call.phase === 'afterStop');
    expect(engines.secondsOf('decode', { phase: 'afterStop' })).toBeGreaterThan(50);
    expect(engines.secondsOf('decode', { phase: 'afterStop' })).toBeLessThanOrEqual(tailSeconds);
    const bursts = on.journey.audioOf(on.id).bursts;
    const decodedAfterStop = new Set(
      afterStop.filter((call) => call.kind === 'decode').flatMap((call) => tagsOf(call.text ?? '')),
    );
    expect(decodedAfterStop.size).toBeGreaterThan(5);
    for (const tag of decodedAfterStop) {
      expect(bursts.find((burst) => burst.tag === tag)!.startMs).toBeGreaterThan(switchMs);
    }
    // The burst of the last piece, which was dropped, is decoded again after Stop, and the live decode had it too.
    const lastTag = tagsOf(on.before!.pieces.at(-1)!.text)[0]!;
    expect(decodedAfterStop.has(lastTag)).toBe(true);
    // The speaker finder: only the window the head start did not reach (10:00 to the end) runs after Stop, on the pipeline's
    // turn, with its own audio and nothing before 10:00.
    const windows = afterStop.filter((call) => call.kind === 'diarize');
    expect(windows.map((call) => [call.who, call.index, call.startMs, call.endMs])).toEqual([
      ['pipeline', 2, 10 * MINUTE, JOURNEY_MS],
    ]);
    expect(windows[0]!.seconds).toBeCloseTo((JOURNEY_MS - 10 * MINUTE) / 1000, 1);
    expect(afterStop.every((call) => call.who === 'pipeline')).toBe(true);
  });

  it('HandOver_StopInTheMiddleOfASpeakerWindow_UsesThatWindow', async () => {
    // Stopped at 7:30: window 0 (to 5:00) is whole and was done while recording, window 1 (5:00 to 10:00) is half over.
    const recordMs = 7.5 * MINUTE;
    const off = await run({ switchOn: false, recordMs });
    const on = await run({ switchOn: true, recordMs });

    expect(
      on.before!.windows.map((window) => [window.index, window.startMs, window.endMs]),
    ).toEqual([[0, 0, 5 * MINUTE]]);
    const { engines } = on.journey;
    const windows = engines.calls.filter((call) => call.kind === 'diarize');
    // Window 0 on the head start's turn while recording; the rest of the second one, from where the first ended, on the
    // pipeline's turn after Stop. Nothing is found twice and nothing between 5:00 and 7:30 is left out.
    expect(windows.map((call) => [call.who, call.phase, call.index, call.startMs])).toEqual([
      ['live', 'recording', 0, 0],
      ['pipeline', 'afterStop', 1, 5 * MINUTE],
    ]);
    expect(windows[1]!.endMs).toBe(recordMs);
    expect(windows[1]!.seconds).toBeCloseTo(150, 1);
    // The collector: with the switch off one window of 450 s is found after Stop.
    expect(
      off.journey.engines.calls
        .filter((call) => call.kind === 'diarize')
        .map((call) => call.seconds),
    ).toEqual([450]);

    // The burst across 5:00 sits in both windows' joint and is said once, by the same speaker as without the head start.
    expect(on.row).toMatchObject({ stage: 'uploaded', speakers: { state: 'done', count: 3 } });
    expect(on.heard.size).toBeGreaterThan(25);
    expectEveryBurstHeardOnce(off, on, FRAME_MS);
    expectSameLines(off, on);
  });

  it.each([300, -300])(
    'HandOver_WhenTheCopyIs300msOff_LosesAndRepeatsNothing (lead %i)',
    async (lead) => {
      // A recording with pauses: the switch falls in a pause, so the copy being 300 ms off, either way, loses and repeats
      // nothing. The copy's clock is `lead` ms ahead of the m4a's, so every line the head start made is that much later (C1
      // allows 300 ms), and every line after the switch is as without it.
      const off = await baseline();
      const on = await run({ switchOn: true, lead });

      expect(on.before!.windows).toHaveLength(2);
      expect(on.switchMs).toBeGreaterThan(500_000);
      expect(gapAround(on.journey, on.id, on.switchMs)).toBe(true);
      expect(on.journey.engines.secondsOf('decode', { phase: 'afterStop' })).toBeLessThan(200);
      expectEveryBurstHeardOnce(off, on, FRAME_MS);
      expectEveryBurstHeardOnce(off, on, FRAME_MS);
      expect(on.lines).toHaveLength(off.lines.length);
      expect(shape(on.lines)).toEqual(shape(off.lines));
      for (const [i, line] of on.lines.entries()) {
        const expected = off.lines[i]!;
        const shift = line.endMs < on.switchMs ? lead : 0;
        expect(Math.abs(line.startMs - expected.startMs - shift)).toBeLessThanOrEqual(
          TIME_SLACK_MS,
        );
        expect(Math.abs(line.endMs - expected.endMs - shift)).toBeLessThanOrEqual(TIME_SLACK_MS);
      }
      // The shifted part is real and the collector sees it: the first line moved by the lead.
      expect(on.lines[0]!.startMs - off.lines[0]!.startMs).toBeGreaterThanOrEqual(
        lead - TIME_SLACK_MS,
      );
      expect(on.lines[0]!.startMs - off.lines[0]!.startMs).toBeLessThanOrEqual(
        lead + TIME_SLACK_MS,
      );
    },
  );

  it('HandOver_WithDenseSpeechAnd300msOff', async () => {
    // Speech with pauses of 0.4 to 0.9 s and bursts of 9 to 19 s, which the phrase finder cuts at its 15 s cap: no gap of
    // 600 ms in the last 2 minutes, so the switch is 150 ms before coveredToMs, in the middle of speech (C7, D18).
    // A copy that is `lead` ms ahead of the m4a holds the speech of the m4a `lead` ms later in its clock.
    const off = await denseBaseline();
    const early = await run({ switchOn: true, layout: 'dense', variant: 1, lead: 300 });
    const late = await run({ switchOn: true, layout: 'dense', variant: 1, lead: -300 });

    for (const on of [early, late]) {
      expect(on.reads).toHaveLength(1);
      expect(on.switchMs).toBe(on.before!.coveredToMs - 150);
      const held = burstsAtSwitch(on.journey, on.id, on.switchMs);
      // The switch falls in a burst: the check is not run on a cut that is in silence.
      expect(held.some((burst) => burst.startMs < on.switchMs && burst.endMs > on.switchMs)).toBe(
        true,
      );
      // Everywhere else every burst is heard as often and as long as without a head start, to a frame of the scripted
      // decoder or two (a phrase edge that falls on the next frame), with its speaker.
      expect([...on.heard.keys()].sort()).toEqual([...off.heard.keys()].sort());
      const heldTags = new Set(held.map((burst) => burst.tag));
      for (const tag of off.heard.keys()) {
        expect(
          on.heard
            .get(tag)!
            .speakers.every((speaker) => off.heard.get(tag)!.speakers.includes(speaker)),
        ).toBe(true);
        if (heldTags.has(tag)) continue;
        expect(Math.abs(deltaOf(off, on, tag))).toBeLessThanOrEqual(2 * FRAME_MS);
        expect(on.heard.get(tag)!.lines).toBe(off.heard.get(tag)!.lines);
      }
      // After the switch the lines are the m4a's own: those that start after it match the run without a head start, counted
      // from the end because a line the switch splits or repeats can make one more before it.
      const after = on.lines.filter((line) => line.startMs > on.switchMs + FRAME_MS).length;
      expect(after).toBeGreaterThan(5);
      const tail = (lines: Line[]) => lines.slice(-after);
      expect(shape(tail(on.lines))).toEqual(shape(tail(off.lines)));
      for (const [i, line] of tail(on.lines).entries()) {
        expect(Math.abs(line.startMs - tail(off.lines)[i]!.startMs)).toBeLessThanOrEqual(
          TIME_SLACK_MS,
        );
        expect(Math.abs(line.endMs - tail(off.lines)[i]!.endMs)).toBeLessThanOrEqual(TIME_SLACK_MS);
      }
    }

    // The m4a 300 ms ahead of the copy: the copy ends at coveredToMs, which holds the m4a's speech of 300 ms before. The
    // switch is 150 ms before coveredToMs: of the 300 ms, 150 are decoded twice or lost, so at most about 160 ms of speech
    // is missing, and the speech is not said twice.
    const lost = (burst: { tag: string }) => -deltaOf(off, early, burst.tag);
    const heldEarly = burstsAtSwitch(early.journey, early.id, early.switchMs);
    const worst = Math.max(...heldEarly.map(lost));
    expect(worst).toBeGreaterThanOrEqual(2 * FRAME_MS);
    expect(worst).toBeLessThanOrEqual(160);
    for (const burst of heldEarly)
      expect(deltaOf(off, early, burst.tag)).toBeLessThanOrEqual(FRAME_MS);

    // The m4a 300 ms behind the copy (the copy's speech is 300 ms ahead): up to 300 ms and the 150 ms margin are in both,
    // one word at most comes twice, and nothing is lost.
    const heldLate = burstsAtSwitch(late.journey, late.id, late.switchMs);
    const repeated = Math.max(...heldLate.map((burst) => deltaOf(off, late, burst.tag)));
    expect(repeated).toBeGreaterThanOrEqual(2 * FRAME_MS);
    expect(repeated).toBeLessThanOrEqual(300 + 150 + 2 * FRAME_MS);
    for (const burst of heldLate)
      expect(deltaOf(off, late, burst.tag)).toBeGreaterThanOrEqual(-FRAME_MS);
    // Said twice means in two phrases: no more than one burst has an extra line.
    const extraLines = late.lines.length - off.lines.length;
    expect(extraLines).toBeGreaterThanOrEqual(0);
    expect(extraLines).toBeLessThanOrEqual(1);
  });

  it('HandOver_StoppedBehindAnOlderRecording_StillWorks', async () => {
    const off = await baseline();
    const journey = await createJourney({ switchOn: true });
    // Android with While the phone is locked on: the head start works in the background, the pipeline does not.
    await journey.lockedSync.set({ transcribeWhileLocked: true });
    journey.setAppState('background');
    const older = await journey.startRecording();
    await journey.record(MINUTE);
    await journey.stopInApp();
    const id = await journey.startRecording();
    await journey.record(JOURNEY_MS);
    const before = await journey.headStartStore.load(id);
    await journey.stopInApp();
    await journey.settle();

    // Stopped, and waiting behind the older recording that nothing has worked on: the copy is gone, the record is kept.
    expect(before!.windows).toHaveLength(2);
    expect((await journey.rowOf(older))!.stage).toBe('queued');
    expect((await journey.rowOf(id))!.stage).toBe('queued');
    expect(await journey.card.liveCopies()).toEqual([]);
    expect(() =>
      new File(journey.card.getLiveAudio()?.uri ?? `file:///documents/live/${id}.wav`).open(
        FileMode.ReadOnly,
      ),
    ).toThrow();
    expect((await journey.headStartStore.load(id))!.coveredToMs).toBe(before!.coveredToMs);
    expect(journey.engines.calls.filter((call) => call.who === 'pipeline')).toEqual([]);

    // The app comes to the front: the older recording first, then this one, from its record.
    reads.length = 0;
    journey.setAppState('active');
    await journey.settle();
    expect((await journey.rowOf(older))!.stage).toBe('uploaded');
    expect((await journey.rowOf(id))!.stage).toBe('uploaded');
    const [first] = journey.engines.calls.filter((call) => call.who === 'pipeline');
    expect(first).toMatchObject({ kind: 'diarize', seconds: 60 });
    // Two reads: the older recording's from 0, this one's from the switch (and the older one has its own head start: none).
    expect(reads.map((read) => read.fromMs)[0]).toBe(0);
    expect(reads[1]!.fromMs).toBeGreaterThan(500_000);
    expect(journey.engines.secondsOf('decode', { who: 'pipeline' })).toBeLessThan(250);
    const lines = await journey.transcriptOf(id);
    const heard = await journey.heardOf(id);
    expectSameLines(off, { ...off, lines, heard } as Run);
    expectEveryBurstHeardOnce(off, { ...off, heard } as Run, FRAME_MS);
    expect(await journey.headStartStore.ids()).toEqual([]);
  });

  it('HandOver_StoppedFromTheLockCard_IsTheSame', async () => {
    const app = await spaced();
    const card = await run({ switchOn: true, stop: 'card' });

    expect(card.switchMs).toBe(app.switchMs);
    expect(card.before).toEqual(app.before);
    const plain = (lines: Line[]) =>
      lines.map(({ startMs, endMs, text, speaker }) => ({ startMs, endMs, text, speaker }));
    expect(plain(card.lines)).toEqual(plain(app.lines));
    const calls = (run: Run) =>
      run.journey.engines.calls.map(({ kind, who, phase, seconds, index, text }) => ({
        kind,
        who,
        phase,
        seconds,
        index,
        text,
      }));
    expect(calls(card)).toEqual(calls(app));
    expect(card.row).toMatchObject({ stage: 'uploaded', speakers: { state: 'done', count: 3 } });
    expect(await card.journey.headStartStore.ids()).toEqual([]);
    expect(await card.journey.card.liveCopies()).toEqual([]);
  });

  it('HandOver_StartedOnTheLockScreen_CatchesUpWhenOpened', async () => {
    const off = await baseline();
    const journey = await createJourney({ switchOn: true });
    // Nobody is running the app: the recording starts from the lock screen and native, which was told the switch is on,
    // writes the copy; 11 minutes pass with nothing to hear its events.
    journey.killJs();
    const id = await journey.startRecording({ fromLockScreen: true });
    journey.advance(11 * MINUTE);
    expect(journey.card.getLiveAudio()).toMatchObject({ id, readyMs: 11 * MINUTE });
    expect(journey.engines.calls).toEqual([]);
    expect(await journey.headStartStore.load(id)).toBeNull();

    // The app opens: the runner finds the copy that is being written and does what it missed, while the recording goes on.
    await journey.restart();
    await journey.app.headStarts.finish(id, new AbortController().signal);
    const caught = await journey.headStartStore.load(id);
    expect(caught!.windows.map((window) => window.index)).toEqual([0, 1]);
    expect(caught!.coveredToMs).toBeGreaterThan(500_000);
    const live = journey.engines.calls.filter((call) => call.who === 'live');
    expect(live.filter((call) => call.kind === 'diarize').map((call) => call.phase)).toEqual([
      'recording',
      'recording',
    ]);
    expect(
      journey.engines.secondsOf('decode', { who: 'live', phase: 'recording' }),
    ).toBeGreaterThan(300);

    await journey.record(JOURNEY_MS - 11 * MINUTE);
    const on = await finish(journey, id, 'app');
    expect(on.row.startedFrom).toBe('lockScreen');
    expect(on.switchMs).toBeGreaterThan(500_000);
    expect(journey.engines.secondsOf('decode', { phase: 'afterStop' })).toBeLessThan(200);
    expectEveryBurstHeardOnce(off, on, FRAME_MS);
    expectSameLines(off, on);
  });

  it('HandOver_WhenNoPieceIsLeft_StartsAt0', async () => {
    const recordMs = 6 * MINUTE;
    const off = await run({ switchOn: false, recordMs });
    const firstTag = off.journey.audioOf(off.id).bursts[0]!.tag;
    expect(off.heard.has(firstTag)).toBe(true);

    // Windows and no pieces: every phrase so far gave no text, so the record says the first 4 minutes are covered. A cover
    // without pieces switches at 0, which a head start trusting that 240000 would not: the first minutes would be lost.
    const bare = await createJourney({ audio: { layout: 'spaced' } });
    const bareId = await bare.startRecording();
    await bare.record(recordMs);
    const audio = bare.audioOf(bareId);
    const window = await bare.engines.diarizer.diarizeWindow(
      {
        index: 0,
        startMs: 0,
        endMs: 5 * MINUTE,
        chunks: (async function* () {
          yield { startMs: 0, samples: audioSlice(audio, 0, 5 * MINUTE, 0) };
        })(),
      },
      { models: { id: 'm', files: {} }, threshold: 0.5, threads: 1 },
      () => undefined,
      new AbortController().signal,
    );
    await bare.seedHeadStart({
      recordingId: bareId,
      windows: [window],
      pieces: [],
      coveredToMs: 4 * MINUTE,
    });
    const withWindows = await finish(bare, bareId, 'app');
    expect(withWindows.before).toMatchObject({ pieces: [], coveredToMs: 4 * MINUTE });
    expect(withWindows.reads).toHaveLength(1);
    expect(withWindows.reads[0]!.fromMs).toBe(0);
    expect(withWindows.reads[0]!.chunks[0]!.startMs).toBe(0);
    expect(withWindows.switchMs).toBe(0);
    expect(withWindows.heard.has(firstTag)).toBe(true);
    expectEveryBurstHeardOnce(off, withWindows, FRAME_MS);
    expectSameLines(off, withWindows);

    // Pieces, all decoded in another language than the row has now: all are dropped, and so is the cover.
    const changed = await createJourney({ switchOn: true, audio: { layout: 'spaced' } });
    const changedId = await changed.startRecording();
    await changed.record(recordMs);
    const made = (await changed.headStartStore.load(changedId))!;
    expect(made.pieces.length).toBeGreaterThan(20);
    expect(made.coveredToMs).toBeGreaterThan(250_000);
    await changed.headStartStore.save({
      ...made,
      pieces: made.pieces.map((piece) => ({ ...piece, codes: ['th'] })),
    });
    const afterLanguages = await finish(changed, changedId, 'app');
    expect(afterLanguages.reads).toHaveLength(1);
    expect(afterLanguages.reads[0]!.fromMs).toBe(0);
    expect(afterLanguages.switchMs).toBe(0);
    // Everything was decoded again after Stop, nothing twice.
    expect(changed.engines.secondsOf('decode', { phase: 'afterStop' })).toBeGreaterThan(
      0.8 * off.journey.engines.secondsOf('decode', { phase: 'afterStop' }),
    );
    expectEveryBurstHeardOnce(off, afterLanguages, FRAME_MS);
    expectSameLines(off, afterLanguages);
  });
});
