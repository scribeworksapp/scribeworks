import { describe, expect, it } from 'vitest';
import type { AudioDecoder } from '../core/audio/AudioDecoder';
import type { HeadStartPiece } from '../core/headStart/HeadStart';
import type { LocalRecording, Segment } from '../core/recordings/types';
import type { ModelFiles } from '../core/transcribe/ModelStore';
import type { Decoder } from '../speech/types';
import { createSherpaTranscriber } from './sherpaTranscriber';

const piece = (over: Partial<HeadStartPiece>): HeadStartPiece => ({
  startMs: 0,
  endMs: 1000,
  text: 'hello there',
  language: 'en',
  levelDb: -20,
  codes: ['en'],
  ...over,
});

const engine: Decoder = {
  modelId: 'm',
  decode: async () => ({ text: 'never', language: 'en', ms: 1 }),
  release: async () => undefined,
};

function run(options: {
  pieces: HeadStartPiece[];
  coveredToMs: number;
  turns?: { startMs: number; endMs: number; speaker: number }[];
  signal?: AbortSignal;
}) {
  const reads: number[] = [];
  const decoder: AudioDecoder = {
    // Nothing to read after the switch-over.
    decode: (_uri, { fromMs }) => {
      reads.push(fromMs);
      return (async function* () {})();
    },
  };
  const segments: Segment[] = [];
  const progress: number[] = [];
  const done = createSherpaTranscriber({ createDecoder: async () => engine }).transcribe(
    { durationMs: 30_000, audioUri: 'file:///a.m4a' } as LocalRecording,
    {
      decoder,
      model: { id: 'm' } as unknown as ModelFiles,
      languages: [],
      fromMs: 777,
      headStart: { pieces: options.pieces, coveredToMs: options.coveredToMs },
      turns: options.turns,
      signal: options.signal ?? new AbortController().signal,
      onSegment: (s) => segments.push(s),
      onProgress: (f) => progress.push(f),
    },
  );
  return { done, reads, segments, progress };
}

describe('sherpaTranscriber with a head start', () => {
  it('GivesEachPieceItsSpeakerAndWholeMilliseconds_AndReadsFromCoveredTo', async () => {
    const turns = [
      { startMs: 0, endMs: 2000, speaker: 1 },
      { startMs: 2000, endMs: 9000, speaker: 2 },
    ];
    const { done, reads, segments, progress } = run({
      pieces: [
        piece({ startMs: 100.5, endMs: 1500.4, text: 'one.' }),
        piece({ startMs: 2500, endMs: 3000.5, text: 'two.', language: undefined }),
      ],
      coveredToMs: 12_000.6,
      turns,
    });
    const result = await done;
    // fromMs is ignored; the read starts 10 s before the rounded switch-over, to warm the phrase finder.
    expect(reads).toEqual([2001]);
    expect(segments).toEqual([
      { startMs: 101, endMs: 1500, text: 'one.', language: 'en', speaker: 1 },
      { startMs: 2500, endMs: 3001, text: 'two.', speaker: 2 },
    ]);
    expect(progress[0]).toBeCloseTo(0.4);
    expect(result).toMatchObject({ words: 2, decodeMs: 0 });
  });

  it('SendsThePiecesThroughTheNoiseFilterAndTheJoiner', async () => {
    const { done, segments } = run({
      pieces: [
        piece({ startMs: 0, endMs: 1000, text: 'and then we' }),
        piece({ startMs: 1200, endMs: 2000, text: '[static]', levelDb: -50 }),
        piece({ startMs: 1900, endMs: 3000, text: 'went home.' }),
      ],
      coveredToMs: 3000,
    });
    await done;
    expect(segments).toEqual([
      { startMs: 0, endMs: 3000, text: 'and then we went home.', language: 'en' },
    ]);
  });

  it('WithAnAbortBeforeThePieces_StoresNothing', async () => {
    const controller = new AbortController();
    controller.abort();
    const { done, segments } = run({
      pieces: [piece({}), piece({ startMs: 5000, endMs: 6000 })],
      coveredToMs: 6000,
      signal: controller.signal,
    });
    await done;
    expect(segments).toEqual([]);
  });

  it('WithASwitchOverInTheFirst10s_ReadsFrom0', async () => {
    const { done, reads } = run({ pieces: [piece({})], coveredToMs: 4000 });
    await done;
    expect(reads).toEqual([0]);
  });

  it('WithASwitchOverAtOrPastTheEnd_ReadsNoAudio', async () => {
    const at = run({ pieces: [piece({})], coveredToMs: 30_000 });
    await at.done;
    expect(at.reads).toEqual([]);
    const past = run({ pieces: [piece({})], coveredToMs: 30_400 });
    await past.done;
    expect(past.reads).toEqual([]);
    expect(past.segments).toHaveLength(1);
    // Just short of the end it still reads.
    const short = run({ pieces: [piece({})], coveredToMs: 29_999 });
    await short.done;
    expect(short.reads).toEqual([19_999]);
  });
});
