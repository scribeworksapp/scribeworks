import type { HeadStartPiece } from '../core/headStart/HeadStart';
import type { LanguageSpan } from '../core/languages/spans';
import { codesAt } from '../core/languages/spans';

// What the transcriber takes from a head start (C7).
export interface HeadStartCover {
  pieces: readonly HeadStartPiece[];
  coveredToMs: number;
}

// A gap between two pieces this long, or longer, is a silence the switch can fall in.
export const MIN_GAP_MS = 600;
// The gap is looked for this far back from coveredToMs.
const LOOK_BACK_MS = 120_000;
// With no gap, the switch is this far before coveredToMs: the copy and the m4a can be 300 ms apart.
const MARGIN_MS = 150;

const sameCodes = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((code) => b.includes(code));

// Pieces decoded with other languages than the row has now are dropped, from the first that differs. coveredToMs then
// is the end of the last piece kept (0 when none is), so phrases without text in between are decoded again.
export function dropChangedLanguages(
  { pieces, coveredToMs }: HeadStartCover,
  languages: readonly LanguageSpan[],
): HeadStartCover {
  const changed = pieces.findIndex(
    (piece) => !sameCodes(piece.codes, codesAt(languages, piece.startMs)),
  );
  if (changed < 0) return { pieces, coveredToMs };
  return { pieces: pieces.slice(0, changed), coveredToMs: pieces[changed - 1]?.endMs ?? 0 };
}

// Where the transcription takes over from the head start. The last piece that starts at least MIN_GAP_MS after the one
// before it ends (the recording's start counts as a piece ending at 0) is dropped with every later piece, and the
// switch is in the middle of that gap; with no piece left, or none to begin with, it is 0. Without such a gap in the
// last 2 minutes every piece is kept and the switch is MARGIN_MS before coveredToMs, never below 0.
export function pickSwitchOver({ pieces, coveredToMs }: HeadStartCover): HeadStartCover {
  if (pieces.length === 0) return { pieces: [], coveredToMs: 0 };
  const lowest = coveredToMs - LOOK_BACK_MS;
  for (let i = pieces.length - 1; i >= 0; i--) {
    const piece = pieces[i]!;
    if (piece.startMs < lowest) break;
    const before = i === 0 ? 0 : pieces[i - 1]!.endMs;
    if (piece.startMs - before < MIN_GAP_MS) continue;
    return i === 0
      ? { pieces: [], coveredToMs: 0 }
      : { pieces: pieces.slice(0, i), coveredToMs: Math.round((before + piece.startMs) / 2) };
  }
  return { pieces, coveredToMs: Math.max(0, Math.round(coveredToMs - MARGIN_MS)) };
}
