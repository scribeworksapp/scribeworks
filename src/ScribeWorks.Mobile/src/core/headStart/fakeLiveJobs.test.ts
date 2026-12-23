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
});
