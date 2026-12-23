import { describe, expect, it, vi } from 'vitest';
import type { AudioDecoder } from '../core/audio/AudioDecoder';
import type { LocalRecording, Segment } from '../core/recordings/types';
import type { ModelFiles } from '../core/transcribe/ModelStore';
import type { Decoder, Phrase } from '../speech/types';

// The segmenter hands over one 6 s phrase, so the transcriber cuts it at the speaker turns.
vi.mock('../speech/phraseSegmenter', async (importActual) => {
  const actual = await importActual<typeof import('../speech/phraseSegmenter')>();
  return {
    ...actual,
    createPhraseSegmenter: (fromMs: number, onPhrase: (p: Phrase) => void) => ({
      push: () => undefined,
      flush: () =>
        onPhrase({
          id: 1,
          samples: new Float32Array(6 * 16000).fill(0.1),
          startedAtMs: fromMs,
          endedAtMs: fromMs + 6000,
        }),
      noiseFloor: 0,
    }),
  };
});
vi.mock('./lineJoiner', () => ({
  createLineJoiner: (on: (s: Segment) => void) => ({ push: on, flush: () => undefined }),
}));

import { createSherpaTranscriber } from './sherpaTranscriber';

const turns = [
  { startMs: 0, endMs: 2000, speaker: 1 },
  { startMs: 2000, endMs: 4000, speaker: 2 },
  { startMs: 4000, endMs: 6000, speaker: 3 },
];

const decoder: AudioDecoder = {
  decode: async function* () {
    yield { startMs: 0, samples: new Float32Array(16) };
  },
};

function transcribe(engine: Decoder, controller: AbortController, onSegment: (s: Segment) => void) {
  return createSherpaTranscriber({ createDecoder: async () => engine }).transcribe(
    { durationMs: 6000, audioUri: 'file:///a.m4a' } as LocalRecording,
    {
      decoder,
      model: { id: 'm' } as unknown as ModelFiles,
      languages: [],
      fromMs: 0,
      turns,
      signal: controller.signal,
      onSegment,
      onProgress: () => undefined,
    },
  );
}

function engineSaying(onDecode: (n: number) => void) {
  let n = 0;
  const engine: Decoder = {
    modelId: 'm',
    decode: async () => {
      n++;
      onDecode(n);
      return { text: `piece ${n}.`, language: 'en', ms: 1 };
    },
    release: async () => undefined,
  };
  return { engine, decodes: () => n };
}

describe('sherpaTranscriber pieces of one phrase', () => {
  it('OnSegmentAbortsInTheMiddleOfAPhrase_StopsAfterThatPiece', async () => {
    const controller = new AbortController();
    const lines: string[] = [];
    const { engine, decodes } = engineSaying(() => undefined);
    await transcribe(engine, controller, (s) => {
      lines.push(s.text);
      controller.abort();
    });
    expect(decodes()).toBe(1);
    expect(lines).toEqual(['piece 1.']);
  });

  it('DecodeThrowsAfterAnEarlierPiece_KeepsThatPiecesLine', async () => {
    const controller = new AbortController();
    const lines: string[] = [];
    const { engine } = engineSaying((n) => {
      if (n === 3) throw new Error('The model failed.');
    });
    await expect(transcribe(engine, controller, (s) => lines.push(s.text))).rejects.toThrow(
      'The model failed.',
    );
    expect(lines).toEqual(['piece 1.', 'piece 2.']);
  });
});
