import { describe, expect, it } from 'vitest';
import type { Decoder, Phrase } from '../speech/types';
import { decodePhrase } from './decodePhrase';

const engine = (texts: string[]): Decoder => {
  let n = 0;
  return {
    modelId: 'parakeet-tdt-0.6b-int8',
    decode: async () => ({ text: texts[n++] ?? '', language: 'en', ms: 2 }),
    release: async () => undefined,
  };
};

// A 6 s phrase from 1000 ms with two speakers, changing at 4000 ms.
const phrase: Phrase = {
  id: 1,
  samples: new Float32Array(6 * 16000).fill(0.1),
  startedAtMs: 1000,
  endedAtMs: 7000,
};
const turns = [
  { startMs: 1000, endMs: 3900, speaker: 0 },
  { startMs: 4100, endMs: 7000, speaker: 1 },
];

describe('decodePhrase', () => {
  it('DecodePhrase_WhenKeepGoingSaysNo_StopsAfterThePiece', async () => {
    const asked: number[] = [];
    const done = await decodePhrase({
      engine: engine(['one', 'two']),
      phrase,
      turns,
      languages: [],
      modelId: 'parakeet-tdt-0.6b-int8',
      keepGoing: () => {
        asked.push(1);
        return false;
      },
    });
    expect(asked).toHaveLength(1);
    expect(done.pieces.map((p) => p.text)).toEqual(['one']);
    expect(done.stoppedAtMs).toBe(done.pieces[0]!.endMs);
    expect(done.stoppedAtMs).toBeLessThan(7000);
    expect(done.decodeMs).toBe(2);
  });

  it('DecodePhrase_WhenKeepGoing_DecodesEveryPieceAndSkipsEmptyOnes', async () => {
    const done = await decodePhrase({
      engine: engine(['one', '']),
      phrase,
      turns,
      languages: [{ fromMs: 0, codes: ['en'] }],
      modelId: 'parakeet-tdt-0.6b-int8',
      keepGoing: () => true,
    });
    expect(done.pieces).toHaveLength(1);
    expect(done.pieces[0]).toMatchObject({ text: 'one', language: 'en', codes: ['en'] });
    expect(done.stoppedAtMs).toBe(7000);
    expect(done.decodeMs).toBe(4);
  });

  it('DecodePhrase_WithoutTurns_DecodesTheWholePhrase', async () => {
    const done = await decodePhrase({
      engine: engine(['all of it']),
      phrase,
      turns: undefined,
      languages: [],
      modelId: 'parakeet-tdt-0.6b-int8',
      keepGoing: () => true,
    });
    expect(done.pieces.map((p) => [p.startMs, p.endMs])).toEqual([[1000, 7000]]);
  });

  it('DecodePhrase_WhenParakeetIsEmptyThenHasText_KeepsThePieceTimes', async () => {
    // 2 s of voice and 1 s of quiet, so the retry's 1 s of voice is there.
    const samples = new Float32Array(3 * 16000).fill(0.001);
    samples.fill(0.1, 0, 2 * 16000);
    const done = await decodePhrase({
      engine: engine(['', 'we agreed']),
      phrase: { id: 1, samples, startedAtMs: 1000, endedAtMs: 4000 },
      turns: undefined,
      languages: [],
      modelId: 'parakeet-tdt-0.6b-int8',
      keepGoing: () => true,
    });
    expect(done.pieces).toHaveLength(1);
    expect(done.pieces[0]).toMatchObject({ text: 'we agreed', startMs: 1000, endMs: 4000 });
    expect(done.decodeMs).toBe(4);
  });
});
