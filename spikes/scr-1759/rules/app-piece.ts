// The piece seam as the app has it today. This is the innermost module, so it ignores `next`.
// decodeWithRetry's result has no tokens or times, so they are collected from the calls it makes to `decode`.
import { decodeWithRetry } from '../../../src/ScribeWorks.Mobile/src/speech/thinRetry';
import type { DecodedPiece, PieceDecoder, PieceInput } from '../seams';

const RATE = 16000;

export function createPiece(_next?: PieceDecoder): PieceDecoder {
  return async ({ raw, gained, modelId, decode }: PieceInput): Promise<DecodedPiece> => {
    const calls: { piece: DecodedPiece; length: number }[] = [];
    const result = await decodeWithRetry(
      async (samples) => {
        const piece = await decode(samples);
        calls.push({ piece, length: samples.length });
        return { text: piece.text, language: piece.language, ms: piece.ms };
      },
      raw,
      gained,
      modelId,
    );
    const first = calls[0].piece;
    const decodedSamples = calls.reduce((sum, call) => sum + call.length, 0);
    const notes = { decodes: calls.length, retryKept: result.text !== first.text };
    if (result.text === first.text) {
      return { ...first, ms: result.ms, decodedSamples, notes };
    }
    // Whisper was cut into parts that follow each other from the start of the samples, so each starts where the
    // one before ended.
    const tokens: string[] = [];
    const times: number[] = [];
    const durations: number[] = [];
    let start = 0;
    for (const { piece, length } of calls.slice(1)) {
      tokens.push(...piece.tokens);
      times.push(...piece.times.map((t) => t + start / RATE));
      durations.push(...piece.durations);
      start += length;
    }
    return { text: result.text, language: result.language, ms: result.ms, tokens, times, durations, decodedSamples, notes };
  };
}
