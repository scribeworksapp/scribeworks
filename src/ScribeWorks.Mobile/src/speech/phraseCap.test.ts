import { describe, expect, it } from 'vitest';
import type { AudioDecoder, PcmChunk } from '../core/audio/AudioDecoder';
import type { LocalRecording } from '../core/recordings/types';
import type { ModelFiles } from '../core/transcribe/ModelStore';
import { modelCatalog } from '../models/modelCatalog';
import { createSherpaTranscriber } from '../transcribe/sherpaTranscriber';
import { phraseCapMs } from './phraseCap';
import { createPhraseSegmenter } from './phraseSegmenter';
import { concat, hiss, speech } from './test-support/synthetic';
import type { Decoder, Phrase } from './types';

function run(parts: Float32Array[], capMs?: number) {
  const phrases: Phrase[] = [];
  const segmenter = createPhraseSegmenter(0, (p) => phrases.push(p), capMs);
  const all = concat(...parts);
  for (let at = 0; at < all.length; at += 1000) segmenter.push(all.subarray(at, at + 1000));
  segmenter.flush();
  return phrases;
}

const longest = (phrases: Phrase[]) => Math.max(...phrases.map((p) => p.samples.length));

describe('phrase cap', () => {
  it('PhraseSegmenter_WhenCapGiven_CutsThere', () => {
    const parts = [hiss(500, 0.002), speech(40_000), hiss(1000, 0.002, 3)];
    // A capped phrase ends in the last 2 s before the cap.
    expect(longest(run(parts, 28_000))).toBeLessThanOrEqual(28_000 * 16);
    expect(longest(run(parts, 28_000))).toBeGreaterThanOrEqual(26_000 * 16);
    expect(longest(run(parts))).toBeLessThanOrEqual(15_000 * 16);
  });

  it('PhraseSegmenter_WhenCapGiven_JoinsPhrasesUpToThere', () => {
    // Two 10 s phrases 600 ms apart: 20.6 s together.
    const parts = [
      hiss(500, 0.002),
      speech(10_000),
      hiss(600, 0.002, 4),
      speech(10_000),
      hiss(1500, 0.002, 3),
    ];
    const wide = run(parts, 28_000);
    expect(wide).toHaveLength(1);
    expect(wide[0]!.samples.length).toBeGreaterThan(20_000 * 16);
    expect(wide[0]!.samples.length).toBeLessThanOrEqual(28_000 * 16);
    expect(run(parts)).toHaveLength(2);
  });

  it('PhraseCap_IsFifteenSecondsForTheModelsOtherThanThai', () => {
    for (const id of ['whisper-small', 'sense-voice-small', 'parakeet-tdt-0.6b-int8'])
      expect(phraseCapMs(id)).toBe(15_000);
  });

  it('PhraseCap_ThaiIs28Seconds', () => {
    expect(phraseCapMs('gigaspeech2-thai')).toBe(28_000);
  });

  it('PhraseCap_OthersStayAt15', () => {
    const others = catalogueIds().filter((id) => id !== 'gigaspeech2-thai');
    expect(others.length).toBeGreaterThan(0);
    for (const id of [...others, 'not-in-the-catalogue']) expect(phraseCapMs(id)).toBe(15_000);
  });

  it('Transcriber_WithTheThaiModel_GetsPhrasesUpTo28Seconds', async () => {
    const thai = await decodedLengthsMs('gigaspeech2-thai');
    expect(Math.max(...thai)).toBeLessThanOrEqual(28_000);
    expect(Math.max(...thai)).toBeGreaterThan(15_000);
    const parakeet = await decodedLengthsMs('parakeet-tdt-0.6b-int8');
    expect(parakeet.length).toBeGreaterThan(1);
    expect(Math.max(...parakeet)).toBeLessThanOrEqual(15_000);
  });
});

const catalogueIds = () => modelCatalog.map((m) => m.info.id);

// The length of every piece the engine is asked to decode for 60 s of unbroken speech.
async function decodedLengthsMs(modelId: string): Promise<number[]> {
  const samples = concat(hiss(500, 0.002), speech(60_000), hiss(1500, 0.002, 3));
  const lengths: number[] = [];
  const engine: Decoder = {
    modelId,
    decode: async (s) => {
      lengths.push(s.length / 16);
      return { text: 'word.', language: 'th', ms: 1 };
    },
    release: async () => undefined,
  };
  const decoder: AudioDecoder = {
    decode: async function* (_uri, { fromMs }): AsyncGenerator<PcmChunk> {
      for (let at = Math.round(fromMs * 16); at < samples.length; at += 8000)
        yield { startMs: at / 16, samples: samples.subarray(at, at + 8000) };
    },
  };
  await createSherpaTranscriber({ createDecoder: async () => engine }).transcribe(
    { durationMs: 62_000, audioUri: 'file:///a.m4a' } as LocalRecording,
    {
      decoder,
      model: { id: modelId } as unknown as ModelFiles,
      languages: [],
      fromMs: 0,
      signal: new AbortController().signal,
      onSegment: () => undefined,
      onProgress: () => undefined,
    },
  );
  return lengths;
}
