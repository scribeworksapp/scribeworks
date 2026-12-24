import { createJourney, type EngineCall, type Journey } from './headStartJourney.fixture';
import { discardRecordingData } from '../screens/recording/discardRecordingData';

const SECOND = 1000;
const MINUTE = 60_000;

// A pass over 12 minutes 40 costs the real phrase finder about 8 s under Jest; most runs here are shorter.
jest.setTimeout(180_000);

const tick = async (rounds = 6) => {
  for (let i = 0; i < rounds; i++) await new Promise<void>((resolve) => setImmediate(resolve));
};

// Everything the fixture keeps for recordings, in every store and folder it has, so a leftover has nowhere to hide.
async function inventory(journey: Journey, rowIds: readonly string[] = []) {
  const rows = await journey.repo.list();
  const ids = [...new Set([...rows.map((row) => row.id), ...rowIds])];
  return {
    rows: rows.map((row) => row.externalId).sort(),
    headStarts: (await journey.headStartStore.ids()).sort(),
    liveCopies: (await journey.card.liveCopies()).map((copy) => copy.id).sort(),
    pendingStops: (await journey.card.pendingStops()).map((stop) => stop.id).sort(),
    windows: Object.fromEntries(
      await Promise.all(ids.map(async (id) => [id, (await journey.windows.load(id)).length])),
    ) as Record<string, number>,
    audioFiles: [...journey.files].sort(),
    movedCopies: [...journey.card.movedFiles].sort(),
  };
}

type Inventory = Awaited<ReturnType<typeof inventory>>;

// Nothing of the head start is left: no record, no copy still on the phone, no pending stop. The audio files and the
// windows are those of the rows that are kept.
function expectNothingLeftBehind(found: Inventory) {
  expect(found.headStarts).toEqual([]);
  expect(found.liveCopies).toEqual([]);
  expect(found.pendingStops).toEqual([]);
}

async function expectOneRowWithItsFile(
  journey: Journey,
  nativeId: string,
  extension: 'm4a' | 'wav',
) {
  const rows = await journey.repo.list();
  expect(rows).toHaveLength(1);
  const [row] = rows;
  expect(row).toMatchObject({
    externalId: nativeId,
    audioUri: journey.audioUri(nativeId, extension),
  });
  const exists =
    extension === 'wav'
      ? journey.card.movedFiles.has(row!.audioUri!)
      : journey.files.has(row!.audioUri!);
  expect(exists).toBe(true);
  return row!;
}

// Every burst the recording holds, once, with its own speaker. A burst the recording ends in the middle of may be missing
// or short, but is never in two lines.
async function expectEveryBurstOnce(journey: Journey, nativeId: string, durationMs: number) {
  const audio = journey.audioOf(nativeId);
  const heard = await journey.heardOf(nativeId);
  const whole = audio.bursts.filter((burst) => burst.endMs <= durationMs);
  const cut = audio.bursts.filter(
    (burst) => burst.startMs < durationMs && burst.endMs > durationMs,
  );
  expect(whole.length).toBeGreaterThan(10);
  for (const burst of whole) {
    const entry = heard.get(burst.tag);
    expect({ tag: burst.tag, lines: entry?.lines }).toEqual({ tag: burst.tag, lines: 1 });
    expect(Math.abs(entry!.heardMs - (burst.endMs - burst.startMs))).toBeLessThanOrEqual(96);
    expect(entry!.speakers).toEqual([burst.speaker + 1]);
  }
  const allowed = new Set([...whole, ...cut].map((burst) => burst.tag));
  expect([...heard.keys()].filter((tag) => !allowed.has(tag))).toEqual([]);
  for (const burst of cut) expect(heard.get(burst.tag)?.lines ?? 1).toBe(1);
}

const decodedTags = (calls: readonly EngineCall[]) =>
  new Set(
    calls.flatMap((call) => [...(call.text ?? '').matchAll(/([ab]\d+):/g)].map((m) => m[1]!)),
  );

const speechSeconds = (journey: Journey, nativeId: string, durationMs: number) =>
  journey
    .audioOf(nativeId)
    .bursts.filter((burst) => burst.endMs <= durationMs)
    .reduce((sum, burst) => sum + (burst.endMs - burst.startMs) / SECOND, 0);

// Processed as today: speakers in windows of 10 minutes from 0 after Stop, one transcription of everything after Stop, and
// nothing from the head start after the point it ended.
function expectProcessedAsToday(journey: Journey, nativeId: string, durationMs: number) {
  const { calls } = journey.engines;
  const afterStop = calls.filter((call) => call.phase === 'afterStop');
  expect(afterStop.length).toBeGreaterThan(0);
  expect(afterStop.every((call) => call.who === 'pipeline')).toBe(true);
  expect(
    afterStop
      .filter((call) => call.kind === 'diarize')
      .map((call) => [call.index, call.startMs, call.endMs]),
  ).toEqual([[0, 0, durationMs]]);
  const decoded = journey.engines.secondsOf('decode', { phase: 'afterStop' });
  expect(decoded).toBeGreaterThanOrEqual(speechSeconds(journey, nativeId, durationMs) * 0.97);
  expect(decoded).toBeLessThanOrEqual(durationMs / SECOND);
  expect(journey.engines.overlaps()).toEqual([]);
}

describe('a recording that is killed', () => {
  it('Interrupted_KilledAt11Minutes_ComesBackWithItsHeadStart', async () => {
    const journey = await createJourney({ switchOn: true });
    const id = await journey.startRecording();
    await journey.record(11 * MINUTE);
    const before = (await journey.headStartStore.load(id))!;
    expect(before.windows).toHaveLength(2);
    expect(before.pieces.length).toBeGreaterThan(40);
    expect(before.coveredToMs).toBeGreaterThan(9 * MINUTE);
    expect(await inventory(journey)).toMatchObject({
      rows: [],
      headStarts: [id],
      liveCopies: [],
      pendingStops: [],
    });
    const liveCalls = journey.engines.calls.length;

    journey.kill();
    await journey.restart({ drain: false });
    expect(await inventory(journey)).toMatchObject({
      rows: [],
      headStarts: [id],
      liveCopies: [id],
      pendingStops: [],
    });
    await journey.app.mic.drain();
    await journey.settle();

    const row = await expectOneRowWithItsFile(journey, id, 'wav');
    expect(row.durationMs).toBe(11 * MINUTE);
    expect(await journey.rowOf(id)).toMatchObject({ stage: 'uploaded' });
    await expectEveryBurstOnce(journey, id, row.durationMs);
    const found = await inventory(journey);
    expectNothingLeftBehind(found);
    expect(found.rows).toEqual([id]);
    expect(found.audioFiles).toEqual([]);
    expect(found.movedCopies).toEqual([journey.audioUri(id, 'wav')]);

    // The early lines were kept: nothing the head start had decoded before the switch-over (at most 2 minutes before
    // where it stopped) was decoded again, and the windows it had found were not found again.
    const after = journey.engines.calls.slice(liveCalls);
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((call) => call.who === 'pipeline' && call.phase === 'afterStop')).toBe(true);
    expect(after.filter((call) => call.kind === 'diarize').map((call) => call.index)).toEqual([2]);
    const keptUntil = before.coveredToMs - 2 * MINUTE;
    const again = decodedTags(after.filter((call) => call.kind === 'decode'));
    const early = journey.audioOf(id).bursts.filter((burst) => burst.endMs <= keptUntil);
    expect(early.length).toBeGreaterThan(20);
    expect(early.filter((burst) => again.has(burst.tag))).toEqual([]);
    expect(
      journey.engines.secondsOf('decode', { phase: 'afterStop' }) * SECOND,
    ).toBeLessThanOrEqual(11 * MINUTE - keptUntil);
    expect(journey.engines.maxConcurrent).toBe(1);
  });

  it('Interrupted_KilledBetweenStopAndTheLengthCheck_UsesNoHeadStart', async () => {
    const journey = await createJourney({ switchOn: true });
    const id = await journey.startRecording();
    await journey.record(6 * MINUTE);
    const before = (await journey.headStartStore.load(id))!;
    expect(before.windows).toHaveLength(1);
    expect(before.pieces.length).toBeGreaterThan(10);
    const liveCalls = journey.engines.calls.length;
    expect(liveCalls).toBeGreaterThan(0);

    // Stop reaches native, the app dies before it has seen the stop, so before native's length check could end the copy.
    const pending = await journey.stopBehindTheAppsBack();
    expect(pending.fileUri).toBe(journey.audioUri(id, 'm4a'));
    expect(await inventory(journey)).toMatchObject({
      rows: [],
      headStarts: [id],
      pendingStops: [id],
    });
    await journey.restart();
    await journey.settle();

    const row = await expectOneRowWithItsFile(journey, id, 'm4a');
    expect(row.durationMs).toBe(6 * MINUTE);
    expect(await journey.rowOf(id)).toMatchObject({ stage: 'uploaded' });
    await expectEveryBurstOnce(journey, id, row.durationMs);
    const found = await inventory(journey);
    expectNothingLeftBehind(found);
    expect(found.audioFiles).toEqual([journey.audioUri(id, 'm4a')]);

    // The record was not trusted: the m4a was transcribed in full after Stop, as today, with nothing from before.
    const after = journey.engines.calls.slice(liveCalls);
    expect(after.every((call) => call.who === 'pipeline' && call.phase === 'afterStop')).toBe(true);
    expect(
      after.filter((call) => call.kind === 'diarize').map((call) => [call.index, call.startMs]),
    ).toEqual([[0, 0]]);
    const speech = speechSeconds(journey, id, row.durationMs);
    expect(journey.engines.secondsOf('decode', { phase: 'afterStop' })).toBeGreaterThanOrEqual(
      speech * 0.97,
    );
    expect(journey.engines.overlaps()).toEqual([]);
  });

  it('Interrupted_KilledAfterSomeLines_ThenTranscribeAgain_StartsFromNothing', async () => {
    const journey = await createJourney({ switchOn: true });
    const id = await journey.startRecording();
    await journey.record(7 * MINUTE);
    expect((await journey.headStartStore.load(id))?.pieces.length).toBeGreaterThan(10);
    const killed = new Promise<void>((resolve) =>
      journey.afterStoredLines(3, () => {
        journey.kill();
        resolve();
      }),
    );
    void journey.stopInApp().catch(() => undefined);
    await killed;
    const row = (await journey.repo.list())[0]!;
    const stored = (await journey.repo.segments(row.id)).length;
    expect(stored).toBeGreaterThanOrEqual(3);
    // The record is used once: it was cleared before the first line of this recording was stored, so the kill after the
    // third line finds none.
    expect(await journey.headStartStore.ids()).toEqual([]);
    // The dead app's stage may start one more call before it is frozen for good.
    await tick();
    const callsAtKill = journey.engines.calls.length;

    // The resume finishes the recording with every word once.
    await journey.restart();
    await journey.settle();
    await expectOneRowWithItsFile(journey, id, 'm4a');
    expect(await journey.rowOf(id)).toMatchObject({ stage: 'uploaded' });
    expect((await journey.repo.segments(row.id)).length).toBeGreaterThan(stored);
    await expectEveryBurstOnce(journey, id, 7 * MINUTE);
    expectNothingLeftBehind(await inventory(journey));
    expect(journey.engines.calls.slice(callsAtKill).every((call) => call.who === 'pipeline')).toBe(
      true,
    );

    // Transcribe again, as the page does it: the lines and the run go and the row is queued.
    const callsBeforeAgain = journey.engines.calls.length;
    await journey.repo.clearSegments(row.id);
    await journey.repo.update(row.id, { stage: 'queued', progress: 0, transcription: undefined });
    journey.app.pipeline.kick();
    await journey.settle();

    const again = journey.engines.calls.slice(callsBeforeAgain);
    const decodes = again.filter((call) => call.kind === 'decode');
    expect(again.every((call) => call.who === 'pipeline' && call.phase === 'afterStop')).toBe(true);
    expect(decodes.reduce((sum, call) => sum + call.seconds, 0)).toBeGreaterThanOrEqual(
      speechSeconds(journey, id, 7 * MINUTE) * 0.97,
    );
    // Every burst is decoded again, the first ones included.
    const first = journey.audioOf(id).bursts.filter((burst) => burst.endMs <= 7 * MINUTE);
    expect(first.filter((burst) => !decodedTags(decodes).has(burst.tag))).toEqual([]);
    await expectOneRowWithItsFile(journey, id, 'm4a');
    await expectEveryBurstOnce(journey, id, 7 * MINUTE);
    expectNothingLeftBehind(await inventory(journey));
    // The call the killed app was in the middle of never answers, so it is the one call that never ends.
    const unfinished = journey.engines.calls.filter((call) => call.endedAt === null);
    expect(unfinished.map((call) => call.n)).toEqual([unfinished[0]!.n]);
    expect(unfinished[0]!.n).toBeLessThanOrEqual(callsAtKill);
    expect(
      journey.engines.overlaps().filter((pair) => pair.every((call) => call.endedAt !== null)),
    ).toEqual([]);
  });
});

describe('a recording whose head start is cut short', () => {
  it('Interrupted_BatteryDropsWhileRecording_FinishesAfterACharge', async () => {
    const journey = await createJourney({ switchOn: true });
    const id = await journey.startRecording();
    await journey.record(9.5 * MINUTE);
    const first = (await journey.headStartStore.load(id))!;
    expect(first.windows).toHaveLength(1);
    expect(first.pieces.length).toBeGreaterThan(10);
    const before = journey.engines.calls.length;
    expect(before).toBeGreaterThan(0);

    // The battery runs low while recording, just before the second window is ready: it passes and the head start does nothing.
    journey.power.set({ level: 0.1, charging: false });
    await journey.record(1.5 * MINUTE);
    expect(journey.engines.calls).toHaveLength(before);
    expect(await journey.headStartStore.load(id)).toEqual(first);

    // After a charge it goes on at the next event, finds the second window and transcribes it.
    journey.power.set({ level: 0.5, charging: true });
    await journey.record(MINUTE);
    const resumed = journey.engines.calls.slice(before);
    expect(resumed.some((call) => call.kind === 'diarize' && call.index === 1)).toBe(true);
    expect(resumed.every((call) => call.who === 'live' && call.phase === 'recording')).toBe(true);
    const second = (await journey.headStartStore.load(id))!;
    expect(second.windows).toHaveLength(2);
    expect(second.coveredToMs).toBeGreaterThan(first.coveredToMs + 4 * MINUTE);

    const row = await journey.stopInApp();
    await journey.settle();
    await expectOneRowWithItsFile(journey, id, 'm4a');
    expect(row.durationMs).toBe(12 * MINUTE);
    expect(await journey.rowOf(id)).toMatchObject({ stage: 'uploaded' });
    await expectEveryBurstOnce(journey, id, 12 * MINUTE);
    expectNothingLeftBehind(await inventory(journey));
    // Only the last part is left for after Stop: the third window and the end of the speech.
    expect(
      journey.engines.calls
        .filter((call) => call.kind === 'diarize' && call.phase === 'afterStop')
        .map((call) => call.index),
    ).toEqual([2]);
    expect(journey.engines.secondsOf('decode', { phase: 'afterStop' })).toBeLessThan(150);
    expect(journey.engines.maxConcurrent).toBe(1);
  });

  it('Interrupted_CopyGoesSilent_IsProcessedAsToday', async () => {
    const journey = await createJourney({ switchOn: true });
    const id = await journey.startRecording();
    await journey.record(6 * MINUTE);
    expect(await journey.headStartStore.ids()).toEqual([id]);
    const liveCalls = journey.engines.calls.length;
    expect(liveCalls).toBeGreaterThan(0);

    journey.card.endLiveCopy('silent');
    await tick();
    expect(await inventory(journey)).toMatchObject({ headStarts: [], liveCopies: [] });
    await journey.record(2 * MINUTE);
    expect(journey.engines.calls).toHaveLength(liveCalls);
    const row = await journey.stopInApp();
    await journey.settle();

    await expectOneRowWithItsFile(journey, id, 'm4a');
    expect(row.durationMs).toBe(8 * MINUTE);
    expect(await journey.rowOf(id)).toMatchObject({ stage: 'uploaded' });
    await expectEveryBurstOnce(journey, id, 8 * MINUTE);
    expectNothingLeftBehind(await inventory(journey));
    expect(journey.engines.calls.slice(0, liveCalls).every((call) => call.who === 'live')).toBe(
      true,
    );
    expectProcessedAsToday(journey, id, 8 * MINUTE);
  });

  it('Interrupted_CopyDrifted_IsProcessedAsToday', async () => {
    const journey = await createJourney({ switchOn: true });
    const id = await journey.startRecording();
    await journey.record(6 * MINUTE);
    expect(await journey.headStartStore.ids()).toEqual([id]);
    const liveCalls = journey.engines.calls.length;
    expect(liveCalls).toBeGreaterThan(0);

    // Native's order at Stop: the stop saved and hidden, the copy's end told as 'drifted' with the recorder idle, then
    // onStopped. The runner must clear the record on that, after the recorder has gone idle.
    const row = await journey.stopLikeNative({ drifted: true });
    await journey.settle();

    await expectOneRowWithItsFile(journey, id, 'm4a');
    expect(row.durationMs).toBe(6 * MINUTE);
    expect(await journey.rowOf(id)).toMatchObject({ stage: 'uploaded' });
    await expectEveryBurstOnce(journey, id, 6 * MINUTE);
    expectNothingLeftBehind(await inventory(journey));
    expect(journey.engines.calls).toHaveLength(
      liveCalls + journey.engines.calls.filter((call) => call.phase === 'afterStop').length,
    );
    expectProcessedAsToday(journey, id, 6 * MINUTE);
  });
});

describe('a recording that is deleted', () => {
  it('Interrupted_DeletedWhileFinishing_LeavesNothing', async () => {
    const journey = await createJourney({ switchOn: true });
    const id = await journey.startRecording();
    // The head start is mid-job when Stop comes: window 0 is found and the transcription of it is held.
    const held = journey.engines.hold('decode');
    journey.advance(5 * MINUTE + 30 * SECOND);
    await held.entered;
    expect(journey.engines.calls.map((call) => [call.kind, call.who])).toContainEqual([
      'diarize',
      'live',
    ]);

    const stopped = await journey.stopInApp();
    await tick();
    // The row waits for the head start, which waits for the held job.
    expect(await journey.rowOf(id)).toMatchObject({
      stage: expect.not.stringMatching(/uploaded|transcribed/),
    });
    const found = await inventory(journey, [stopped.id]);
    expect(found).toMatchObject({ rows: [id], pendingStops: [], liveCopies: [], headStarts: [id] });

    // Deleted as the page does it: the row, then what it leaves of its audio, windows and head start.
    await journey.repo.softDelete(stopped.id);
    await discardRecordingData(
      {
        deleteFile: (uri) => void journey.files.delete(uri),
        speakerWindows: journey.windows,
        headStarts: journey.app.headStarts,
      },
      stopped,
    );
    held.release();
    await journey.settle();
    await tick();

    const left = await inventory(journey, [stopped.id]);
    expect(left).toEqual({
      rows: [],
      headStarts: [],
      liveCopies: [],
      pendingStops: [],
      windows: { [stopped.id]: 0 },
      audioFiles: [],
      movedCopies: [],
    });
    expect(await journey.repo.segments(stopped.id)).toEqual([]);
    expect(journey.engines.overlaps()).toEqual([]);
    // The collector sees what a job does: the held decode did run and end.
    expect(
      journey.engines.calls.filter((call) => call.kind === 'decode' && call.who === 'live'),
    ).not.toHaveLength(0);
  });
});

describe('a recording that waits for the engines', () => {
  it('Interrupted_LockedOnIphoneWhileWaitingForTheTurn_StartsNoWindow', async () => {
    const journey = await createJourney({ switchOn: true, platform: 'ios' });
    const id = await journey.startRecording();

    // Another job holds the turn when the first 5 minutes are ready, so the window must wait for it.
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const older = journey.app.turn.run('pipeline', null, () => gate);
    journey.advance(5 * MINUTE);
    await tick();
    expect(journey.engines.calls).toEqual([]);

    // The phone is locked while it waits: iOS says inactive, then background.
    journey.setAppState('inactive');
    journey.setAppState('background');
    release();
    await older;
    await journey.app.headStarts.finish(id, new AbortController().signal);
    await tick();
    expect(journey.engines.calls).toEqual([]);
    expect((await journey.headStartStore.load(id))?.windows ?? []).toEqual([]);

    // Still locked at the next events: still nothing.
    journey.advance(MINUTE);
    await journey.app.headStarts.finish(id, new AbortController().signal);
    expect(journey.engines.calls).toEqual([]);

    // Unlocked: the next event starts the window, so the collector does see a window when one starts.
    journey.setAppState('inactive');
    journey.setAppState('active');
    await journey.record(30 * SECOND);
    expect(
      journey.engines.calls
        .filter((call) => call.kind === 'diarize')
        .map((call) => [call.who, call.index, call.startMs]),
    ).toEqual([['live', 0, 0]]);

    await journey.record(30 * SECOND);
    const row = await journey.stopInApp();
    await journey.settle();
    expect(row.durationMs).toBe(7 * MINUTE);
    await expectOneRowWithItsFile(journey, id, 'm4a');
    await expectEveryBurstOnce(journey, id, 7 * MINUTE);
    expectNothingLeftBehind(await inventory(journey));
    expect(journey.engines.maxConcurrent).toBe(1);
  });

  it('Interrupted_AnOlderRecordingIsRunning_EnginesNeverOverlap', async () => {
    const journey = await createJourney({ switchOn: true });
    const older = await journey.startRecording();
    await journey.record(3 * MINUTE);
    // The older recording's speaker finding is held while it runs after Stop.
    const held = journey.engines.hold('diarize');
    await journey.stopInApp();
    await held.entered;

    journey.useAudio({ variant: 1 });
    const newer = await journey.startRecording();
    expect(newer).not.toBe(older);
    journey.advance(5 * MINUTE + 30 * SECOND);
    await tick();
    // The newer recording's window waits for the turn: nothing of it runs.
    expect(journey.engines.calls.map((call) => [call.kind, call.who])).toEqual([
      ['diarize', 'pipeline'],
    ]);

    held.release();
    await journey.record(30 * SECOND);
    const newerRow = await journey.stopInApp();
    await journey.settle();

    const calls = journey.engines.calls;
    expect(
      calls.some((call) => call.who === 'live' && call.kind === 'diarize' && call.index === 0),
    ).toBe(true);
    expect(calls.some((call) => call.who === 'pipeline' && call.kind === 'decode')).toBe(true);
    expect(journey.engines.maxConcurrent).toBe(1);
    expect(journey.engines.overlaps()).toEqual([]);
    expect(newerRow.durationMs).toBe(6 * MINUTE);
    const rows = await journey.repo.list();
    expect(rows.map((row) => row.externalId).sort()).toEqual([older, newer].sort());
    expect(rows.every((row) => row.stage === 'uploaded')).toBe(true);
    await expectEveryBurstOnce(journey, older, 3 * MINUTE);
    await expectEveryBurstOnce(journey, newer, 6 * MINUTE);
    expectNothingLeftBehind(await inventory(journey));
  });
});

describe('transcribing again', () => {
  it('Interrupted_TranscribeAgain_DecodesEverything', async () => {
    const journey = await createJourney({ switchOn: true });
    const id = await journey.startRecording();
    await journey.record(7 * MINUTE);
    const row = await journey.stopInApp();
    await journey.settle();
    expect(await journey.rowOf(id)).toMatchObject({ stage: 'uploaded' });
    const live = journey.engines.secondsOf('decode', { who: 'live' });
    expect(live).toBeGreaterThan(200);
    expect(journey.engines.secondsOf('decode', { phase: 'afterStop' })).toBeLessThan(live / 2);
    await expectEveryBurstOnce(journey, id, 7 * MINUTE);
    const callsBefore = journey.engines.calls.length;
    expectNothingLeftBehind(await inventory(journey));

    // As the page does it: the lines and the run go, and the row is queued.
    await journey.repo.clearSegments(row.id);
    await journey.repo.update(row.id, { stage: 'queued', progress: 0, transcription: undefined });
    journey.app.pipeline.kick();
    await journey.settle();

    const again = journey.engines.calls.slice(callsBefore);
    const decodes = again.filter((call) => call.kind === 'decode');
    expect(again.every((call) => call.who === 'pipeline' && call.phase === 'afterStop')).toBe(true);
    expect(decodes.reduce((sum, call) => sum + call.seconds, 0)).toBeGreaterThanOrEqual(
      speechSeconds(journey, id, 7 * MINUTE) * 0.97,
    );
    const everyBurst = journey.audioOf(id).bursts.filter((burst) => burst.endMs <= 7 * MINUTE);
    expect(everyBurst.filter((burst) => !decodedTags(decodes).has(burst.tag))).toEqual([]);
    expect(await journey.rowOf(id)).toMatchObject({ stage: 'uploaded' });
    await expectEveryBurstOnce(journey, id, 7 * MINUTE);
    await expectOneRowWithItsFile(journey, id, 'm4a');
    expectNothingLeftBehind(await inventory(journey));
    expect(journey.engines.overlaps()).toEqual([]);
  });
});

describe('two recordings in a row', () => {
  it('Interrupted_SecondRecordingRightAfter_KeepsTheTwoApart', async () => {
    const journey = await createJourney({ switchOn: true });
    const first = await journey.startRecording();
    await journey.record(6 * MINUTE);
    expect(await journey.headStartStore.ids()).toEqual([first]);

    // Stop, and start the next at once, with other speech, while the first is still being finished.
    journey.useAudio({ variant: 1 });
    await journey.stopInApp();
    const second = await journey.startRecording();
    expect(second).not.toBe(first);
    await journey.record(6 * MINUTE);
    expect((await journey.headStartStore.ids()).sort()).toEqual(expect.arrayContaining([second]));
    await journey.stopInApp();
    await journey.settle();

    const rows = await journey.repo.list();
    expect(rows.map((row) => row.externalId).sort()).toEqual([first, second].sort());
    expect(rows.every((row) => row.stage === 'uploaded')).toBe(true);
    const heardFirst = await journey.heardOf(first);
    const heardSecond = await journey.heardOf(second);
    expect([...heardFirst.keys()].every((tag) => tag.startsWith('a'))).toBe(true);
    expect([...heardSecond.keys()].every((tag) => tag.startsWith('b'))).toBe(true);
    await expectEveryBurstOnce(journey, first, 6 * MINUTE);
    await expectEveryBurstOnce(journey, second, 6 * MINUTE);
    // Each had its own window found while it recorded, and the engines never overlapped.
    const windows = journey.engines.calls.filter(
      (call) => call.kind === 'diarize' && call.who === 'live',
    );
    expect(windows.map((call) => [call.index, call.startMs])).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(journey.engines.maxConcurrent).toBe(1);
    expect(journey.engines.overlaps()).toEqual([]);
    const found = await inventory(journey);
    expectNothingLeftBehind(found);
    expect(found.audioFiles).toEqual(
      [journey.audioUri(first, 'm4a'), journey.audioUri(second, 'm4a')].sort(),
    );
  });
});
