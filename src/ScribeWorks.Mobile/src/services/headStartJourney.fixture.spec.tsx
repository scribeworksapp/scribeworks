import {
  audioSlice,
  createJourney,
  heardBursts,
  journeyAudio,
  JOURNEY_MS,
  type Journey,
} from './headStartJourney.fixture';
import { File, FileMode } from 'expo-file-system';

const MINUTE = 60_000;

// A full pass over 12 minutes 40 of audio costs the real phrase finder about 8 s under Jest.
jest.setTimeout(180_000);

// Every burst once, with its own speaker: its length heard in one line, within a frame or two of a phrase's edge.
async function expectEveryBurstOnce(journey: Journey, nativeId: string) {
  const audio = journey.audioOf(nativeId);
  const heard = await journey.heardOf(nativeId);
  expect([...heard.keys()].sort()).toEqual(audio.bursts.map((burst) => burst.tag).sort());
  for (const burst of audio.bursts) {
    const entry = heard.get(burst.tag)!;
    expect(Math.abs(entry.heardMs - (burst.endMs - burst.startMs))).toBeLessThanOrEqual(96);
    expect(entry.lines).toBe(1);
    expect(entry.speakers).toEqual([burst.speaker + 1]);
  }
}

async function fullRun(switchOn: boolean) {
  const journey = await createJourney({ switchOn });
  await journey.record(JOURNEY_MS);
  const row = await journey.stopInApp();
  await journey.settle();
  return { journey, nativeId: row.externalId };
}

describe('the audio', () => {
  it('Kit_Audio_HasThreeSpeakersAndBurstsAcrossTheWindowEdges', () => {
    for (const layout of ['spaced', 'dense'] as const) {
      const audio = journeyAudio({ layout });
      expect(audio.totalMs).toBe(12 * MINUTE + 40_000);
      expect(audio.samples.length).toBe(JOURNEY_MS * 16);
      for (const edge of [5 * MINUTE, 10 * MINUTE]) {
        const across = audio.bursts.filter(
          (burst) => burst.startMs <= edge - 1500 && burst.endMs >= edge + 1500,
        );
        expect(across).toHaveLength(1);
      }
      const speech = [0, 0, 0];
      for (const burst of audio.bursts) speech[burst.speaker] += burst.endMs - burst.startMs;
      for (const ms of speech) expect(ms / speech.reduce((a, b) => a + b)).toBeGreaterThan(0.15);
      const gaps = audio.bursts.slice(1).map((burst, i) => burst.startMs - audio.bursts[i]!.endMs);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(layout === 'spaced' ? 1800 : 400);
      expect(Math.max(...gaps)).toBeLessThan(layout === 'spaced' ? 4000 : 1000);
    }
  });

  it('Kit_Audio_MovesItsLevelInsideABurst', () => {
    const [burst] = journeyAudio().bursts;
    const levels: number[] = [];
    for (let at = burst!.startMs; at + 400 <= burst!.endMs; at += 400) {
      const frame = audioSlice(journeyAudio(), at, at + 400, 0);
      levels.push(Math.sqrt(frame.reduce((sum, x) => sum + x * x, 0) / frame.length));
    }
    expect(Math.max(...levels) / Math.min(...levels)).toBeGreaterThan(2);
  });
});

describe('the copy and the m4a', () => {
  it.each([0, 300, -300])('Kit_Copy_RunsAheadOfTheM4aBy%ims', async (lead) => {
    const journey = await createJourney({ switchOn: true, copyLeadMs: lead });
    const id = await journey.startRecording();
    journey.advance(40_000);
    const audio = journey.audioOf(id);
    const live = journey.card.getLiveAudio()!;
    const handle = new File(live.uri).open(FileMode.ReadOnly);
    handle.offset = live.dataOffset;
    const bytes = await handle.readBytes(41_000 * 32);
    const copy = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
    const burst = audio.bursts[0]!;
    const inCopy = copy.subarray((burst.startMs + lead) * 16, (burst.startMs + lead) * 16 + 1600);
    expect(Array.from(inCopy)).toEqual(
      Array.from(audio.samples.subarray(burst.startMs * 16, burst.startMs * 16 + 1600)),
    );
    expect(bytes.length).toBe((40_000 + lead) * 32);
    handle.close();
  });
});

describe('the scripted engines', () => {
  it('Kit_CutElsewhere_GivesOtherText', async () => {
    const journey = await createJourney();
    const audio = journeyAudio();
    const burst = audio.bursts[4]!;
    const decode = (from: number, to: number) =>
      journey.engines.decoder.decode(audioSlice(audio, from, to, 0), []);
    const whole = await decode(burst.startMs - 300, burst.endMs + 300);
    const again = await decode(burst.startMs - 300, burst.endMs + 300);
    const shorter = await decode(burst.startMs - 300, burst.endMs - 1000);
    const middle = (burst.startMs + burst.endMs) / 2;
    const first = await decode(burst.startMs - 300, middle);
    const second = await decode(middle, burst.endMs + 300);

    expect(whole.text).toMatch(new RegExp(`^${burst.tag}:\\d+ms$`));
    expect(again.text).toBe(whole.text);
    expect(shorter.text).not.toBe(whole.text);
    expect(first.text).not.toBe(whole.text);
    const ms = (text: string) => Number(text.split(':')[1]!.replace(/ms$/, ''));
    expect(ms(whole.text)).toBeGreaterThanOrEqual(burst.endMs - burst.startMs - 32);
    expect(ms(whole.text) - ms(shorter.text)).toBeGreaterThanOrEqual(1000 - 32);
    expect(Math.abs(ms(first.text) + ms(second.text) - ms(whole.text))).toBeLessThanOrEqual(32);
    expect((await decode(burst.endMs + 200, burst.endMs + 1500)).text).toBe('');
    expect(heardBursts([{ text: first.text }, { text: second.text }]).get(burst.tag)).toMatchObject(
      {
        lines: 2,
      },
    );
  });

  it('Kit_NoticesOverlappingEngines', async () => {
    const audio = journeyAudio();
    const burst = audio.bursts[2]!;
    const slice = audioSlice(audio, burst.startMs, burst.endMs, 0);
    const window = (from: number, to: number) => ({
      index: 0,
      startMs: from,
      endMs: to,
      chunks: (async function* () {
        yield { startMs: from, samples: audioSlice(audio, from, to, 0) };
      })(),
    });

    // The collector first sees calls that do not overlap.
    const alone = await createJourney();
    await alone.engines.decoder.decode(slice, []);
    await alone.engines.diarizer.diarizeWindow(
      window(0, 60_000),
      { models: { id: 'm', files: {} }, threshold: 0.5, threads: 1 },
      () => undefined,
      new AbortController().signal,
    );
    expect(alone.engines.calls.map((call) => call.kind)).toEqual(['decode', 'diarize']);
    expect(alone.engines.maxConcurrent).toBe(1);
    expect(alone.engines.overlaps()).toEqual([]);

    // Then two jobs forced to overlap: the decode is held while the speaker window runs.
    const journey = await createJourney();
    const held = journey.engines.hold('decode');
    const decoding = journey.engines.decoder.decode(slice, []);
    await held.entered;
    const found = await journey.engines.diarizer.diarizeWindow(
      window(0, 60_000),
      { models: { id: 'm', files: {} }, threshold: 0.5, threads: 1 },
      () => undefined,
      new AbortController().signal,
    );
    held.release();
    await decoding;
    expect(found.turns.length).toBeGreaterThan(0);
    expect(journey.engines.maxConcurrent).toBe(2);
    const [pair] = journey.engines.overlaps();
    expect(journey.engines.overlaps()).toHaveLength(1);
    expect(pair?.map((call) => call.kind).sort()).toEqual(['decode', 'diarize']);
    expect(journey.engines.calls[0]?.seconds).toBeCloseTo((burst.endMs - burst.startMs) / 1000, 1);
    expect(journey.engines.calls[1]?.seconds).toBeCloseTo(60, 3);
  });
});

describe('the app', () => {
  it('Kit_WithTheSwitchOff_TranscribesTheRecordingAsToday', async () => {
    const { journey, nativeId } = await fullRun(false);

    expect(await journey.rowOf(nativeId)).toMatchObject({
      stage: 'uploaded',
      speakers: { state: 'done', count: 3 },
    });
    await expectEveryBurstOnce(journey, nativeId);
    // As today: speakers in 10 minute windows after Stop, one transcription from 0, nothing while recording.
    const calls = journey.engines.calls;
    expect(calls.filter((call) => call.kind === 'diarize').map((call) => call.index)).toEqual([
      0, 1,
    ]);
    expect(calls.every((call) => call.who === 'pipeline' && call.phase === 'afterStop')).toBe(true);
    expect(journey.engines.secondsOf('diarize')).toBeCloseTo(JOURNEY_MS / 1000, 0);
    expect(journey.engines.maxConcurrent).toBe(1);
    expect(await journey.headStartStore.ids()).toEqual([]);
    expect(await journey.card.liveCopies()).toEqual([]);
  });

  it('Kit_KillAndRestart_KeepsTheStores', async () => {
    const journey = await createJourney({ switchOn: true });
    const id = await journey.startRecording();
    await journey.record(11 * MINUTE);
    const before = await journey.headStartStore.load(id);
    expect(before?.windows.length).toBe(2);
    expect(before?.pieces.length).toBeGreaterThan(0);
    const callsBefore = journey.engines.calls.length;
    expect(callsBefore).toBeGreaterThan(0);

    journey.kill();

    // Nothing of the dead app answers, and nothing it had stored is lost.
    expect(await journey.headStartStore.load(id)).toEqual(before);
    expect(await journey.card.liveCopies()).toEqual([{ id, durationMs: 11 * MINUTE }]);
    expect(await journey.repo.list()).toEqual([]);
    expect(journey.card.getStatus().phase).toBe('idle');

    const dead = journey.app;
    const app = await journey.restart({ drain: false });
    expect(app).not.toBe(dead);
    expect(await journey.headStartStore.load(id)).toEqual(before);
    expect(await journey.repo.list()).toEqual([]);
    expect(journey.engines.calls.length).toBe(callsBefore);

    await app.mic.drain();
    const rows = await journey.repo.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ externalId: id, audioUri: journey.audioUri(id, 'wav') });
    expect(journey.engines.calls.length).toBe(callsBefore);
  });

  it('Kit_KillAfterStoredLines_ResumesWithoutRepeating', async () => {
    const journey = await createJourney();
    const id = await journey.startRecording();
    await journey.record(JOURNEY_MS);
    const killed = new Promise<void>((resolve) =>
      journey.afterStoredLines(3, () => {
        journey.kill();
        resolve();
      }),
    );
    void journey.stopInApp().catch(() => undefined);
    await killed;
    const callsAtKill = journey.engines.calls.length;
    const row = (await journey.repo.list())[0]!;
    const stored = (await journey.repo.segments(row.id)).length;
    expect(stored).toBeGreaterThanOrEqual(3);

    await journey.restart();
    await journey.settle();

    expect(journey.engines.calls.length).toBeGreaterThan(callsAtKill);
    expect((await journey.repo.segments(row.id)).length).toBeGreaterThan(stored);
    await expectEveryBurstOnce(journey, id);
  });

  it('Kit_SeededHeadStart_IsWhatTheStoreHolds', async () => {
    const journey = await createJourney({ switchOn: true });
    await journey.seedHeadStart({ recordingId: 'seeded' });
    expect(await journey.headStartStore.load('seeded')).toMatchObject({
      pieces: [],
      windows: [],
      coveredToMs: 0,
    });
  });

  it('Kit_SameRunTwice_GivesTheSameResult_AndCarriesAFullRunWithTheSwitchOn', async () => {
    const first = await fullRun(true);
    const second = await fullRun(true);
    const seen = async ({ journey, nativeId }: typeof first) => ({
      lines: (await journey.transcriptOf(nativeId)).map(({ startMs, endMs, text, speaker }) => ({
        startMs,
        endMs,
        text,
        speaker,
      })),
      calls: journey.engines.calls.map(({ kind, who, phase, seconds, index, text }) => ({
        kind,
        who,
        phase,
        seconds,
        index,
        text,
      })),
    });
    const one = await seen(first);
    expect(one.lines.length).toBeGreaterThan(0);
    expect(await seen(second)).toEqual(one);

    // The head start did its share: two speaker windows and most of the transcription while recording, the rest after Stop.
    const { engines } = first.journey;
    const windows = engines.calls.filter((call) => call.kind === 'diarize');
    expect(windows.map((call) => [call.who, call.phase, call.index, call.startMs])).toEqual([
      ['live', 'recording', 0, 0],
      ['live', 'recording', 1, 5 * MINUTE],
      ['pipeline', 'afterStop', 2, 10 * MINUTE],
    ]);
    expect(engines.secondsOf('diarize', { phase: 'afterStop' })).toBeCloseTo(160, 0);
    expect(engines.secondsOf('decode', { who: 'live' })).toBeGreaterThan(400);
    expect(engines.secondsOf('decode', { phase: 'afterStop' })).toBeLessThan(200);
    expect(engines.maxConcurrent).toBe(1);
    await expectEveryBurstOnce(first.journey, first.nativeId);
  });
});
