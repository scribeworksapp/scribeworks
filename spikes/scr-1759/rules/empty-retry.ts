// SCR-1752 (piece seam): when Parakeet returns next to nothing for a piece that holds voice, add silence before and after
// and decode once more. The second result is kept only when it has letters and the app's noise check lets it through.
// Parakeet only: every other model passes straight through.
import { isNoiseLine } from '../../../src/ScribeWorks.Mobile/src/speech/noiseLines';
import { phraseLevelDb } from '../../../src/ScribeWorks.Mobile/src/speech/phraseLevel';
import type { DecodedPiece, PieceDecoder, PieceInput } from '../seams';
import { voiceSeconds } from './voice';

const RATE = 16000;
const MODEL = 'parakeet-tdt-0.6b-int8';
const MIN_LETTERS = 2;
const MIN_VOICE_S = 1;

let sideS = 0; // silence added on each side
let minTotalS = 0; // and more, split over both sides, until the whole is at least this long

export function configure(options: Record<string, unknown>): void {
  const { sideS: side = 0, minTotalS: total = 0 } = options;
  if (typeof side !== 'number' || typeof total !== 'number' || side < 0 || total < 0 || side + total === 0) {
    throw new Error('empty-retry needs sideS or minTotalS as seconds of silence');
  }
  sideS = side;
  minTotalS = total;
}

const enoughLetters = (text: string) => (text.match(/\p{L}/gu)?.length ?? 0) >= MIN_LETTERS;

// Samples of silence in front and behind.
function padding(length: number): [number, number] {
  const each = Math.round(sideS * RATE);
  const short = Math.max(0, Math.round(minTotalS * RATE) - length - 2 * each);
  return [each + Math.floor(short / 2), each + Math.ceil(short / 2)];
}

function padded(samples: Float32Array, front: number, back: number): Float32Array {
  const out = new Float32Array(front + samples.length + back);
  out.set(samples, front);
  return out;
}

export function createPiece(next: PieceDecoder): PieceDecoder {
  return async (input: PieceInput): Promise<DecodedPiece> => {
    const first = await next(input);
    if (input.modelId !== MODEL || enoughLetters(first.text) || voiceSeconds(input.raw) < MIN_VOICE_S) return first;
    const [front, back] = padding(input.raw.length);
    // Nothing to add (a long piece under a rule that only fills up to a length): the same audio gives the same text.
    if (front + back === 0) return first;
    const second = await next({ ...input, raw: padded(input.raw, front, back), gained: padded(input.gained, front, back) });
    const cost = { ms: first.ms + second.ms, decodedSamples: first.decodedSamples + second.decodedSamples };
    const kept = enoughLetters(second.text) && !isNoiseLine(second.text, phraseLevelDb(input.raw));
    const notes = { ...(kept ? second : first).notes, emptyRetry: kept ? 'kept' : 'dropped' };
    if (!kept) return { ...first, ...cost, notes };
    const times = second.times.map((time) => Math.max(0, time - front / RATE));
    return { ...second, times, ...cost, notes };
  };
}
