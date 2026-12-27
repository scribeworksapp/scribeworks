import { describe, expect, it, vi } from 'vitest';
import { phraseGain } from './phraseGain';
import { decodeWithRetry } from './thinRetry';
import type { Decoded } from './types';

const RATE = 16000;

// Loud and quiet stretches so that the piece has voice; `seconds` long.
function speech(seconds: number, amplitude = 0.3): Float32Array {
  const out = new Float32Array(seconds * RATE);
  for (let i = 0; i < out.length; i++)
    out[i] = amplitude * Math.sin(i / 7) * (i % 3200 < 800 ? 0.02 : 1);
  return out;
}

const silent = (seconds: number) => new Float32Array(seconds * RATE);

function engine(texts: string[]) {
  const calls: number[] = [];
  const decode = vi.fn(async (samples: Float32Array): Promise<Decoded> => {
    calls.push(samples.length);
    const text = texts[calls.length - 1] ?? '';
    return { text, language: calls.length === 1 ? 'en' : 'fr', ms: 100 };
  });
  return { decode, calls };
}

describe('decodeWithRetry', () => {
  it('ThinWhisperPieceIsDecodedAgain', async () => {
    const x = speech(6);
    const { decode, calls } = engine(['Hello.', 'one two', 'three four five', 'six seven']);
    await decodeWithRetry(decode, x, x, 'whisper-small');
    expect(calls).toHaveLength(4);
    expect(calls[0]).toBe(x.length);
    expect(calls.slice(1).reduce((a, b) => a + b, 0)).toBe(x.length);
  });

  it('FullerResultWins', async () => {
    const x = speech(6);
    const { decode } = engine(['Hello.', 'one two', 'three four five', 'six seven']);
    const result = await decodeWithRetry(decode, x, x, 'whisper-small');
    expect(result.text).toBe('one two three four five six seven');
    expect(result.language).toBe('en');
  });

  it('NoisierSecondResultLoses', async () => {
    const x = speech(6);
    const { decode } = engine(['Hello.', '[Music', 'playing', 'now']);
    expect((await decodeWithRetry(decode, x, x, 'whisper-small')).text).toBe('Hello.');
    const again = engine(['Hello.', 'thank', 'you', 'very much']);
    expect((await decodeWithRetry(again.decode, x, x, 'whisper-small')).text).toBe('Hello.');
  });

  it('FewerWordsSecondResultLoses', async () => {
    const x = speech(6);
    const { decode } = engine(['one two three', '', 'four', '']);
    expect((await decodeWithRetry(decode, x, x, 'whisper-small')).text).toBe('one two three');
  });

  it('UnspacedTextCountsWordsByCharacters', async () => {
    const x = speech(4);
    const { decode, calls } = engine(['วันนี้เราจะคุยเรื่องแผนงาน.', 'a', 'b', 'c']);
    expect((await decodeWithRetry(decode, x, x, 'whisper-small')).text).toBe(
      'วันนี้เราจะคุยเรื่องแผนงาน.',
    );
    expect(calls).toHaveLength(1);
  });

  it('OtherModelsNeverRetry', async () => {
    const x = speech(6);
    const { decode, calls } = engine(['Hello.']);
    const result = await decodeWithRetry(decode, x, x, 'sense-voice');
    expect(calls).toHaveLength(1);
    expect(result.text).toBe('Hello.');
  });

  it('SilentPieceIsNotThin', async () => {
    const x = silent(6);
    const { decode, calls } = engine(['']);
    await decodeWithRetry(decode, x, x, 'whisper-small');
    expect(calls).toHaveLength(1);
  });

  it('AFullPieceIsNotThin', async () => {
    const x = speech(3);
    const { decode, calls } = engine(['one two three four five six']);
    await decodeWithRetry(decode, x, x, 'whisper-small');
    expect(calls).toHaveLength(1);
  });

  it('DecodesTheGainedSamplesButMeasuresTheRaw', async () => {
    const raw = silent(6);
    const gained = speech(6);
    const { decode, calls } = engine(['']);
    await decodeWithRetry(decode, raw, gained, 'whisper-small');
    expect(calls).toHaveLength(1);
    expect(decode).toHaveBeenCalledWith(gained);
  });

  it('TimeAddsBothDecodes', async () => {
    const x = speech(6);
    const { decode } = engine(['Hello.', 'one two', 'three four five', 'six seven']);
    expect((await decodeWithRetry(decode, x, x, 'whisper-small')).ms).toBe(400);
    const kept = engine(['one two three', '', '', '']);
    expect((await decodeWithRetry(kept.decode, x, x, 'whisper-small')).ms).toBe(400);
  });

  it('AFailingSecondDecodePropagates', async () => {
    const x = speech(6);
    let n = 0;
    const decode = async (): Promise<Decoded> => {
      if (++n === 2) throw new Error('boom');
      return { text: 'Hello.', language: 'en', ms: 5 };
    };
    await expect(decodeWithRetry(decode, x, x, 'whisper-small')).rejects.toThrow('boom');
    const failing = async (): Promise<Decoded> => {
      throw new Error('first');
    };
    await expect(decodeWithRetry(failing, x, x, 'whisper-small')).rejects.toThrow('first');
  });

  const PARAKEET = 'parakeet-tdt-0.6b-int8';

  // Keeps what each call was given, not only how long it was.
  function recorder(texts: string[]) {
    const calls: Float32Array[] = [];
    const decode = async (samples: Float32Array): Promise<Decoded> => {
      calls.push(samples.slice());
      return {
        text: texts[calls.length - 1] ?? '',
        language: calls.length === 1 ? 'en' : 'fr',
        ms: 100,
      };
    };
    return { decode, calls };
  }

  it('EmptyParakeetPieceIsDecodedAgainWithSilence', async () => {
    const raw = speech(3);
    const gained = speech(3, 0.6);
    const { decode, calls } = recorder(['', 'we agreed']);
    const result = await decodeWithRetry(decode, raw, gained, PARAKEET);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(gained);
    const second = calls[1]!;
    const side = (second.length - gained.length) / 2;
    expect(side).toBeGreaterThanOrEqual(2 * RATE);
    expect(second.length).toBe(8 * RATE);
    expect(second.subarray(0, side).every((v) => v === 0)).toBe(true);
    expect(second.subarray(side + gained.length).every((v) => v === 0)).toBe(true);
    expect(second.subarray(side, side + gained.length)).toEqual(gained);
    expect(result).toMatchObject({ text: 'we agreed', language: 'fr' });
  });

  it('AnOddNumberOfMissingSamplesPutsTheExtraOneBehind', async () => {
    const x = speech(3).subarray(0, 3 * RATE - 1);
    const { decode, calls } = recorder(['', 'we agreed']);
    await decodeWithRetry(decode, x, x, PARAKEET);
    const second = calls[1]!;
    const front = Math.floor((8 * RATE - x.length) / 2);
    expect(second.length).toBe(8 * RATE);
    expect(second.subarray(front, front + x.length)).toEqual(x);
  });

  it('AStillEmptyPieceIsTriedOnlyOnce', async () => {
    const x = speech(3);
    const { decode, calls } = engine(['', '', 'a third try']);
    expect(await decodeWithRetry(decode, x, x, PARAKEET)).toMatchObject({
      text: '',
      language: 'en',
    });
    expect(calls).toHaveLength(2);
  });

  it('EmptyRetryTimeAddsBothDecodes', async () => {
    const x = speech(3);
    const kept = engine(['', 'we agreed']);
    expect((await decodeWithRetry(kept.decode, x, x, PARAKEET)).ms).toBe(200);
    const dropped = engine(['', '[static]']);
    expect(await decodeWithRetry(dropped.decode, x, x, PARAKEET)).toEqual({
      text: '',
      language: 'en',
      ms: 200,
    });
  });

  it('AFailingEmptyRetryPropagates', async () => {
    const x = speech(3);
    let n = 0;
    const decode = async (): Promise<Decoded> => {
      if (++n === 2) throw new Error('boom');
      return { text: '', language: 'en', ms: 5 };
    };
    await expect(decodeWithRetry(decode, x, x, PARAKEET)).rejects.toThrow('boom');
  });

  // `loudFrames` frames of 20 ms of voice at the start of 3 s of room noise.
  function voiced(loudFrames: number): Float32Array {
    return new Float32Array(3 * RATE).map((_, i) => (i < loudFrames * 320 ? 0.1 : 0.001));
  }

  async function callsFor(first: string, x: Float32Array = speech(3), modelId = PARAKEET) {
    const { decode, calls } = engine([first, 'we agreed']);
    await decodeWithRetry(decode, x, x, modelId);
    return calls.length;
  }

  it('EmptyRetryCountsLettersNotCharacters', async () => {
    expect(await callsFor('a.')).toBe(2);
    expect(await callsFor('no')).toBe(1);
  });

  it('EmptyRetryCountsLettersOfAnyScript', async () => {
    expect(await callsFor('я.')).toBe(2);
    expect(await callsFor('да')).toBe(1);
  });

  it('EmptyRetryNeedsOneSecondOfVoice', async () => {
    expect(await callsFor('', voiced(49))).toBe(1);
    expect(await callsFor('', voiced(50))).toBe(2);
  });

  it('TheServersParakeetIdIsRetriedToo', async () => {
    expect(await callsFor('', speech(3), 'parakeet-tdt-0.6b-v3-int8')).toBe(2);
  });

  it('APieceOverFourSecondsGetsTwoSecondsOfSilenceEachSide', async () => {
    const x = speech(5);
    const { decode, calls } = recorder(['', 'we agreed']);
    await decodeWithRetry(decode, x, x, PARAKEET);
    const second = calls[1]!;
    expect(second.length).toBe(x.length + 4 * RATE);
    expect(second.subarray(2 * RATE, 2 * RATE + x.length)).toEqual(x);
  });

  it('AQuietPiecesThankYouIsDroppedAtItsOwnLevel', async () => {
    const raw = speech(3, 0.01);
    const gained = phraseGain(raw);
    expect(gained).not.toBe(raw);
    const { decode, calls } = engine(['', 'Thank you.']);
    expect((await decodeWithRetry(decode, raw, gained, PARAKEET)).text).toBe('');
    expect(calls).toHaveLength(2);
  });

  it('ALoudPiecesThankYouIsKept', async () => {
    const x = speech(3);
    const { decode } = engine(['', 'Thank you.']);
    expect((await decodeWithRetry(decode, x, x, PARAKEET)).text).toBe('Thank you.');
  });
});
