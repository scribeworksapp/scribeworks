import { describe, expect, it } from 'vitest';
import { createFakeLiveJobs } from './fakeLiveJobs';

const window = { index: 0, startMs: 0, endMs: 300_000 };
const audio = { uri: 'file:///live/a.wav', dataOffset: 44 };

describe('fake live jobs', () => {
  it('holds a job before it asks mayStart, then runs it', async () => {
    const jobs = createFakeLiveJobs();
    const release = jobs.hold();
    let asked = 0;
    const job = jobs.findSpeakers(audio, window, () => (asked++, true));
    await Promise.resolve();
    expect(asked).toBe(0);
    release();
    expect((await job)?.index).toBe(0);
    expect(asked).toBe(1);
    expect(jobs.calls).toEqual([{ kind: 'findSpeakers', window, ran: true }]);
  });

  it('gives null and records that nothing ran when mayStart says no', async () => {
    const jobs = createFakeLiveJobs();
    expect(await jobs.findSpeakers(audio, window, () => false)).toBeNull();
    expect(jobs.calls).toEqual([{ kind: 'findSpeakers', window, ran: false }]);
  });

  it('stops after the piece that made keepGoing say no', async () => {
    const piece = (startMs: number) => ({
      startMs,
      endMs: startMs + 1000,
      text: 'x',
      levelDb: null,
      codes: [],
    });
    const jobs = createFakeLiveJobs({ advances: [[piece(0), piece(1000), piece(2000)]] });
    let left = 2;
    const result = await jobs
      .transcription('parakeet', 0)
      .advance({ audio, toMs: 300_000, languages: [], keepGoing: () => --left > 0 });
    expect(result.pieces).toHaveLength(1);
    expect(result.coveredToMs).toBe(1000);
  });

  const piece = (startMs: number, endMs: number) => ({
    startMs,
    endMs,
    text: 'x',
    levelDb: null,
    codes: [],
  });

  it('covers up to the end of the last piece, not toMs', async () => {
    const jobs = createFakeLiveJobs({ advances: [[piece(0, 1000)]] });
    const result = await jobs
      .transcription('parakeet', 0)
      .advance({ audio, toMs: 300_000, languages: [], keepGoing: () => true });
    expect(result.coveredToMs).toBe(1000);
  });

  it('stays where it was when no piece is found', async () => {
    const jobs = createFakeLiveJobs({ advances: [[piece(0, 1000)], []] });
    const transcription = jobs.transcription('parakeet', 0);
    const input = { audio, toMs: 300_000, languages: [], keepGoing: () => true };
    await transcription.advance(input);
    expect((await transcription.advance(input)).coveredToMs).toBe(1000);
    expect((await jobs.transcription('parakeet', 250).advance(input)).coveredToMs).toBe(250);
  });

  it('stops where decoding stopped after keepGoing says no, and a refused advance uses no script entry', async () => {
    const jobs = createFakeLiveJobs({ advances: [[piece(0, 1000), piece(1000, 2000)]] });
    const transcription = jobs.transcription('parakeet', 0);
    const refused = await transcription.advance({
      audio,
      toMs: 300_000,
      languages: [],
      keepGoing: () => false,
    });
    expect(refused).toMatchObject({ pieces: [], coveredToMs: 0 });
    let asked = 0;
    const result = await transcription.advance({
      audio,
      toMs: 300_000,
      languages: [],
      keepGoing: () => ++asked < 2,
    });
    expect(result.pieces).toHaveLength(1);
    expect(result.coveredToMs).toBe(1000);
  });

  it('records an advance when it starts, with what it was given', async () => {
    const jobs = createFakeLiveJobs();
    const release = jobs.hold('running');
    const languages = [{ fromMs: 0, codes: ['en'] }];
    const turns = [{ startMs: 0, endMs: 10, speaker: 1 }];
    const running = jobs
      .transcription('parakeet', 500)
      .advance({ audio, toMs: 1000, turns, languages, keepGoing: () => true });
    await new Promise((r) => setTimeout(r, 0));
    expect(jobs.calls).toEqual([
      {
        kind: 'advance',
        modelId: 'parakeet',
        fromMs: 500,
        audio,
        toMs: 1000,
        turns,
        languages,
        pieces: 0,
      },
    ]);
    release();
    await running;
  });
});
