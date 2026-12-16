import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioDecoder, PcmChunk } from '../core/audio/AudioDecoder';
import type { LocalRecording, Segment } from '../core/recordings/types';
import type { TranscribeOptions } from '../core/transcribe/Transcriber';
import type { ModelFiles } from '../core/transcribe/ModelStore';
import type { Decoder, Phrase } from '../speech/types';
import { concat, hiss, speech } from '../speech/test-support/synthetic';

// Each test says what the noise rule and the joiner do. By default both leave every line alone.
const hooks = vi.hoisted(() => ({
  noise: ((): boolean => false) as (text: string, levelDb: number | null) => boolean,
  joiner: null as null | ((on: (s: Segment) => void) => { push(s: Segment): void; flush(): void }),
  // When set, the segmenter hands over this one phrase instead of listening for speech.
  onePhrase: null as null | Float32Array,
}));
vi.mock('../speech/phraseSegmenter', async (importActual) => {
  const actual = await importActual<typeof import('../speech/phraseSegmenter')>();
  return {
    ...actual,
    createPhraseSegmenter: (fromMs: number, onPhrase: (p: Phrase) => void) => {
      if (!hooks.onePhrase) return actual.createPhraseSegmenter(fromMs, onPhrase);
      const samples = hooks.onePhrase;
      return {
        push: () => undefined,
        flush: () =>
          onPhrase({
            id: 1,
            samples,
            startedAtMs: fromMs,
            endedAtMs: fromMs + samples.length / 16,
          }),
        noiseFloor: 0,
      };
    },
  };
});
vi.mock('../speech/noiseLines', () => ({
  isNoiseLine: (text: string, levelDb: number | null) => hooks.noise(text, levelDb),
}));
vi.mock('./lineJoiner', () => ({
  createLineJoiner: (on: (s: Segment) => void) =>
    hooks.joiner ? hooks.joiner(on) : { push: on, flush: () => undefined },
}));

import { createSherpaTranscriber } from './sherpaTranscriber';

// Holds every line until flush().
const holdingJoiner = (on: (s: Segment) => void) => {
  const held: Segment[] = [];
  return { push: (s: Segment) => void held.push(s), flush: () => held.splice(0).forEach(on) };
};

// Three phrases about three seconds apart, so the 1 s merge keeps them separate.
const three = concat(
  hiss(500, 0.002),
  speech(800),
  hiss(2000, 0.002, 2),
  speech(800),
  hiss(2000, 0.002, 3),
  speech(800),
  hiss(1200, 0.002, 4),
);

const pcm = (samples: Float32Array, afterChunk?: (n: number) => void): AudioDecoder => ({
  decode: async function* (_uri, { fromMs }): AsyncGenerator<PcmChunk> {
    let n = 0;
    for (let at = Math.round((fromMs * 16000) / 1000); at < samples.length; at += 8000) {
      yield { startMs: (at * 1000) / 16000, samples: samples.subarray(at, at + 8000) };
      afterChunk?.(++n);
    }
  },
});

const engineSaying = (text: (n: number) => string, onDecode: (n: number) => void = () => {}) => {
  let n = 0;
  const decoded: number[] = [];
  const engine: Decoder = {
    modelId: 'm',
    decode: async (s) => {
      n++;
      decoded.push(s.length);
      onDecode(n);
      return { text: text(n), language: 'en', ms: 1 };
    },
    release: async () => undefined,
  };
  return { engine, decoded };
};

async function run(
  engine: Decoder,
  decoder: AudioDecoder,
  controller = new AbortController(),
  extra: Partial<TranscribeOptions> = {},
) {
  const segments: Segment[] = [];
  const result = createSherpaTranscriber({ createDecoder: async () => engine }).transcribe(
    { durationMs: 6000, audioUri: 'file:///a.m4a' } as LocalRecording,
    {
      decoder,
      model: { id: 'm' } as unknown as ModelFiles,
      languages: [],
      fromMs: 0,
      signal: controller.signal,
      onSegment: (s) => segments.push(s),
      onProgress: () => undefined,
      ...extra,
    },
  );
  return { segments, result };
}

describe('sherpaTranscriber', () => {
  beforeEach(() => {
    hooks.noise = () => false;
    hooks.joiner = null;
    hooks.onePhrase = null;
  });

  it('EveryDecodedLineReachesStorageThroughAfterDecode', async () => {
    const { engine } = engineSaying((n) => `phrase ${n}.`);
    const { segments, result } = await run(engine, pcm(three));
    const done = await result;
    expect(segments.map((s) => s.text)).toEqual(['phrase 1.', 'phrase 2.', 'phrase 3.']);
    expect(segments.map((s) => s.startMs)).toEqual(
      [...segments.map((s) => s.startMs)].sort((a, b) => a - b),
    );
    segments.forEach((s) => expect(s.endMs).toBeGreaterThan(s.startMs));
    expect(done.words).toBe(6);
  });

  it('HeldLineIsFlushedWhenTranscriptionIsAborted', async () => {
    hooks.joiner = holdingJoiner;
    const controller = new AbortController();
    const { engine } = engineSaying(
      (n) => `phrase ${n}.`,
      (n) => {
        if (n === 2) controller.abort();
      },
    );
    const { segments, result } = await run(engine, pcm(three), controller);
    const done = await result;
    expect(segments.map((s) => s.text)).toEqual(['phrase 1.', 'phrase 2.']);
    expect(done.words).toBe(4);
  });

  it('AbortThrownByThePcmLoopStillFlushes', async () => {
    hooks.joiner = holdingJoiner;
    const controller = new AbortController();
    const { engine } = engineSaying((n) => `phrase ${n}.`);
    const throwing: AudioDecoder = {
      decode: async function* (uri, opts) {
        for await (const chunk of pcm(three).decode(uri, opts)) {
          yield chunk;
          if (chunk.startMs >= 2500) {
            controller.abort();
            throw new Error('The read was cancelled.');
          }
        }
      },
    };
    const { segments, result } = await run(engine, throwing, controller);
    const done = await result;
    expect(segments.length).toBeGreaterThan(0);
    expect(done.words).toBe(segments.length * 2);
  });

  it('OtherErrorsPropagateWithoutFlushing', async () => {
    hooks.joiner = holdingJoiner;
    const { engine } = engineSaying(
      (n) => `phrase ${n}.`,
      (n) => {
        if (n === 2) throw new Error('The model failed.');
      },
    );
    const { segments, result } = await run(engine, pcm(three));
    await expect(result).rejects.toThrow('The model failed.');
    expect(segments).toEqual([]);
  });

  it('AbortBetweenTurnPiecesStopsAfterThePiece', async () => {
    const controller = new AbortController();
    const { engine, decoded } = engineSaying(
      (n) => `piece ${n}.`,
      () => controller.abort(),
    );
    const long = concat(hiss(500, 0.002), speech(3000), hiss(1200, 0.002, 2));
    const { segments, result } = await run(engine, pcm(long), controller, {
      turns: [
        { startMs: 0, endMs: 2000, speaker: 1 },
        { startMs: 2000, endMs: 6000, speaker: 2 },
      ],
    });
    await result;
    expect(decoded).toHaveLength(1);
    expect(segments.map((s) => s.text)).toEqual(['piece 1.']);
  });

  it('WordsCountOnlyEmittedLines', async () => {
    hooks.noise = (text) => text === 'phrase 2.';
    const { engine } = engineSaying((n) => `phrase ${n}.`);
    const { segments, result } = await run(engine, pcm(three));
    const done = await result;
    expect(segments.map((s) => s.text)).toEqual(['phrase 1.', 'phrase 3.']);
    expect(done.words).toBe(4);
  });

  it('EveryLineDroppedLeavesNoWordsAndTheFallbackLanguage', async () => {
    hooks.noise = () => true;
    const { engine } = engineSaying((n) => `phrase ${n}.`);
    const { segments, result } = await run(engine, pcm(three), new AbortController(), {
      languages: [{ fromMs: 0, codes: ['th'] }],
    });
    const done = await result;
    expect(segments).toEqual([]);
    expect(done.words).toBe(0);
    expect(done.language).toBe('th');
  });

  it('LevelIsMeasuredOnThePieceNotThePhrase', async () => {
    const levels: (number | null)[] = [];
    hooks.noise = (_text, level) => {
      levels.push(level);
      return false;
    };
    // One 4 s phrase: loud for the first 2 s, digital silence for the last 2 s, cut by a speaker change at 2 s.
    hooks.onePhrase = concat(speech(2000, 0.3), new Float32Array(32000));
    const mixed = new Float32Array(16000);
    const { engine } = engineSaying((n) => `piece ${n}.`);
    const { result } = await run(engine, pcm(mixed), new AbortController(), {
      turns: [
        { startMs: 0, endMs: 2000, speaker: 1 },
        { startMs: 2000, endMs: 6000, speaker: 2 },
      ],
    });
    await result;
    expect(levels).toHaveLength(2);
    expect(levels[0]).toBeGreaterThan(-40);
    expect(levels[1]).toBe(-120);
  });
});
