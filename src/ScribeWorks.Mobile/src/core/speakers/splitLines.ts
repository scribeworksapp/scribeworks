// SCR-1817 contract C3: a piece decoded with today's cuts is split where the rule's turns change the speaker, by the model's
// token times. Token times are seconds from the start of the piece; the piece and the turns are in milliseconds.
import { cutAtTurns, speakerOf, type SpeakerTurnOf } from './turnCut';

export interface TimedPiece {
  startMs: number;
  endMs: number;
  text: string;
  tokens: readonly string[];
  times: readonly number[];
}

export interface SplitLine {
  startMs: number;
  endMs: number;
  text: string;
  speaker: number | null;
}

/** Why a piece could not be split and stayed one line (C3 step 5). */
export type Unsplit = 'no-times' | 'length-mismatch' | 'times-go-back' | 'text-mismatch';

export interface Split {
  lines: SplitLine[];
  unsplit: Unsplit | null;
}

const WORD_START = /^[\s▁]/u;
const THAI_START = /^[\u0E00-\u0E7F]/u;
const COMBINING = /^\p{M}/u;

const textOf = (tokens: readonly string[]) => tokens.join('').replaceAll('▁', ' ').trim();

const startsUnit = (token: string) =>
  WORD_START.test(token) || (THAI_START.test(token) && !COMBINING.test(token));

function whyUnsplit({ text, tokens, times }: TimedPiece): Unsplit | null {
  if (times.length === 0) return 'no-times';
  if (times.length !== tokens.length) return 'length-mismatch';
  // Words would change order across a cut.
  if (times.some((time, i) => time < times[i - 1]!)) return 'times-go-back';
  return textOf(tokens) === text.trim() ? null : 'text-mismatch';
}

export function splitPiece(piece: TimedPiece, turns: SpeakerTurnOf[]): Split {
  const { startMs, endMs, text, tokens, times } = piece;
  const whole = { startMs, endMs, text, speaker: speakerOf(startMs, endMs, turns) };
  const unsplit = whyUnsplit(piece);
  const parts = cutAtTurns({ startMs, endMs }, turns);
  if (unsplit || parts.length < 2) return { lines: [whole], unsplit };

  // Tokens that are never separated: a word, a Thai letter with its marks.
  const units: { at: number; tokens: string[] }[] = [];
  tokens.forEach((token, i) => {
    const last = units.at(-1);
    if (last && !startsUnit(token)) last.tokens.push(token);
    else units.push({ at: startMs + times[i]! * 1000, tokens: [token] });
  });

  const held: string[][] = parts.map(() => []);
  for (const unit of units) {
    // The last part that has begun; a unit before the first part goes to the first.
    const index = parts.findLastIndex((part) => part.startMs <= unit.at);
    held[Math.max(0, index)]!.push(...unit.tokens);
  }
  const lines = parts.flatMap((part, i) => {
    const said = textOf(held[i]!);
    if (!said) return [];
    const speaker = speakerOf(part.startMs, part.endMs, turns);
    // A cut can fall on half a millisecond.
    const range = { startMs: Math.round(part.startMs), endMs: Math.round(part.endMs) };
    return [{ ...range, text: said, speaker }];
  });
  return { lines, unsplit };
}
