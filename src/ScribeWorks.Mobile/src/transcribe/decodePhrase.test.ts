import { describe, expect, it } from 'vitest';
import type { Decoder, Phrase } from '../speech/types';
import { cutAtTurns } from '../core/speakers/turnCut';
import { phraseLevelDb } from '../speech/phraseLevel';
import { decodePhrase, type DecodedPiece } from './decodePhrase';
import { dropChangedLanguages } from './switchOver';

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
  it('DecodePhrase_WhenCutTurnsHaveOneSpeaker_GivesTheEngineTheWholePhrase', async () => {
    const lengths: number[] = [];
    await decodePhrase({
      engine: {
        ...engine([]),
        decode: async (samples) => {
          lengths.push(samples.length);
          return { text: 'all of it', language: 'en', ms: 1 };
        },
      },
      phrase,
      turns,
      cutTurns: [{ startMs: 1000, endMs: 7000, speaker: 1 }],
      languages: [],
      modelId: 'parakeet-tdt-0.6b-int8',
      keepGoing: () => true,
    });
    expect(lengths).toEqual([6 * 16000]);
  });

  it('DecodePhrase_SplitLines_KeepTheLevelAndCodesOfTheWholePiece', async () => {
    // Loud in its first second only, so each half would measure differently on its own.
    const samples = new Float32Array(6 * 16000).fill(0.001);
    samples.fill(0.5, 0, 16000);
    const given: DecodedPiece[] = [];
    const done = await decodePhrase({
      engine: {
        ...engine([]),
        decode: async () => ({
          text: 'one two',
          language: 'en',
          ms: 1,
          tokenTexts: [' one', ' two'],
          tokenTimes: [0.5, 4],
        }),
      },
      phrase: { ...phrase, samples },
      turns,
      cutTurns: [{ startMs: 1000, endMs: 7000, speaker: 1 }],
      languages: [{ fromMs: 0, codes: ['en'] }],
      modelId: 'parakeet-tdt-0.6b-int8',
      onPiece: (piece) => given.push(piece),
      keepGoing: () => true,
    });
    const level = phraseLevelDb(samples);
    expect(given).toEqual(done.pieces);
    expect(done.pieces).toEqual([
      { startMs: 1000, endMs: 4000, text: 'one', language: 'en', levelDb: level, codes: ['en'] },
      { startMs: 4000, endMs: 7000, text: 'two', language: 'en', levelDb: level, codes: ['en'] },
    ]);
    expect(done.stoppedAtMs).toBe(7000);
  });

  // An engine that hears two words, at 0.5 s and 4 s of what it is given.
  const twoWords: Decoder = {
    ...engine([]),
    decode: async () => ({
      text: 'one two',
      language: 'en',
      ms: 1,
      tokenTexts: [' one', ' two'],
      tokenTimes: [0.5, 4],
    }),
  };

  it('DecodePhrase_SplitLinesAcrossALanguageChange_AreKeptFromAHeadStart', async () => {
    // Thai is turned on inside the phrase, before the second line starts.
    const languages = [
      { fromMs: 0, codes: ['en'] },
      { fromMs: 2000, codes: ['en', 'th'] },
    ];
    const done = await decodePhrase({
      engine: twoWords,
      phrase,
      turns,
      cutTurns: [{ startMs: 1000, endMs: 7000, speaker: 1 }],
      languages,
      modelId: 'parakeet-tdt-0.6b-int8',
      keepGoing: () => true,
    });
    expect(done.pieces).toHaveLength(2);
    const head = { pieces: done.pieces, coveredToMs: done.stoppedAtMs };
    expect(dropChangedLanguages(head, languages)).toEqual(head);
  });

  it('DecodePhrase_WithoutCutTurns_SplitsNoPiece', async () => {
    // Turns that overlap, so that one of the pieces they cut would be cut again if it were split.
    const overlapping = [
      { startMs: 0, endMs: 5500, speaker: 1 },
      { startMs: 500, endMs: 3000, speaker: 3 },
      { startMs: 1000, endMs: 2500, speaker: 3 },
      { startMs: 4500, endMs: 5000, speaker: 2 },
    ];
    const range = { startMs: 0, endMs: 6000 };
    const cuts = cutAtTurns(range, overlapping);
    expect(cuts.some((cut) => cutAtTurns(cut, overlapping).length > 1)).toBe(true);
    const done = await decodePhrase({
      engine: {
        ...twoWords,
        decode: async () => ({
          text: 'one two',
          language: 'en',
          ms: 1,
          tokenTexts: [' one', ' two'],
          tokenTimes: [0.1, 1.5],
        }),
      },
      phrase: { ...phrase, startedAtMs: 0, endedAtMs: 6000 },
      turns: overlapping,
      languages: [],
      modelId: 'parakeet-tdt-0.6b-int8',
      keepGoing: () => true,
    });
    expect(done.pieces.map((p) => p.text)).toEqual(cuts.map(() => 'one two'));
  });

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
