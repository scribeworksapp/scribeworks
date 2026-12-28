import { describe, expect, it, vi } from 'vitest';
import type { AudioDecoder } from '../core/audio/AudioDecoder';
import type { LocalRecording, Segment } from '../core/recordings/types';
import type { ModelFiles } from '../core/transcribe/ModelStore';
import type { Decoded, Phrase } from '../speech/types';

// The segmenter hands over one 6 s phrase.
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

import { createSherpaTranscriber } from './sherpaTranscriber';

// The rule finds two speakers, changing at 2 s; the join without it finds one.
const turns = [
  { startMs: 0, endMs: 2000, speaker: 1 },
  { startMs: 2000, endMs: 6000, speaker: 2 },
];
const cutTurns = [{ startMs: 0, endMs: 6000, speaker: 1 }];

const decoder: AudioDecoder = {
  decode: async function* () {
    yield { startMs: 0, samples: new Float32Array(16) };
  },
};

async function transcribe(modelId: string, heard: Omit<Decoded, 'language' | 'ms'>) {
  const lines: Segment[] = [];
  let decodes = 0;
  await createSherpaTranscriber({
    createDecoder: async () => ({
      modelId,
      decode: async () => {
        decodes++;
        return { ...heard, language: 'en', ms: 1 };
      },
      release: async () => undefined,
    }),
  }).transcribe({ durationMs: 6000, audioUri: 'file:///a.m4a' } as LocalRecording, {
    decoder,
    model: { id: modelId } as unknown as ModelFiles,
    languages: [],
    fromMs: 0,
    turns,
    cutTurns,
    signal: new AbortController().signal,
    onSegment: (s) => lines.push(s),
    onProgress: () => undefined,
  });
  return { decodes, lines };
}

describe('a phrase the cut turns leave whole, with two speakers', () => {
  it.each(['gigaspeech2-thai', 'parakeet-tdt-0.6b-int8'])(
    'gives a line for each speaker with split lines (%s)',
    async (model) => {
      const { decodes, lines } = await transcribe(model, {
        text: 'one two',
        tokenTexts: [' one', ' two'],
        tokenTimes: [0.5, 4],
      });
      expect(decodes).toBe(1);
      expect(lines).toEqual([
        { startMs: 0, endMs: 2000, text: 'one', language: 'en', speaker: 1 },
        { startMs: 2000, endMs: 6000, text: 'two', language: 'en', speaker: 2 },
      ]);
    },
  );

  it('keeps the line whole when tokens and times differ in number', async () => {
    const { lines } = await transcribe('parakeet-tdt-0.6b-int8', {
      text: 'one two',
      tokenTexts: [' one', ' two'],
      tokenTimes: [0.5],
    });
    expect(lines.map((l) => [l.text, l.speaker])).toEqual([['one two', 2]]);
  });

  it('gives one line with the speaker who talks most for whole lines', async () => {
    const { decodes, lines } = await transcribe('whisper-small', { text: 'one two' });
    expect(decodes).toBe(1);
    expect(lines).toEqual([
      { startMs: 0, endMs: 6000, text: 'one two', language: 'en', speaker: 2 },
    ]);
  });
});
