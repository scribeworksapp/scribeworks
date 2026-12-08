import type { SpeakerTurn } from './Diarizer';
import { MIN_PIECE_MS } from './speakerTuning';

export interface Phrase {
  startMs: number;
  endMs: number;
  text: string;
}

export interface SpeakerTurnOf extends SpeakerTurn {
  speaker: number;
}

/**
 * The speaker whose turns overlap [startMs, endMs] the most; a tie goes to the earlier turn; with no overlap, the
 * nearest turn; null with no turns.
 */
export function speakerOf(startMs: number, endMs: number, turns: SpeakerTurnOf[]): number | null {
  const ordered = [...turns].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const overlap = new Map<number, number>();
  const order: number[] = [];
  for (const turn of ordered) {
    const ms = Math.min(endMs, turn.endMs) - Math.max(startMs, turn.startMs);
    if (ms <= 0) continue;
    if (!overlap.has(turn.speaker)) order.push(turn.speaker);
    overlap.set(turn.speaker, (overlap.get(turn.speaker) ?? 0) + ms);
  }
  if (order.length > 0) {
    // Most overlap in total; a tie goes to the speaker whose overlapping turn came first.
    let best = order[0] ?? null;
    for (const speaker of order)
      if ((overlap.get(speaker) ?? 0) > (overlap.get(best ?? speaker) ?? 0)) best = speaker;
    return best;
  }
  let nearest: number | null = null;
  let gap = Infinity;
  for (const turn of ordered) {
    const g = turn.startMs >= endMs ? turn.startMs - endMs : startMs - turn.endMs;
    if (g < gap) {
      gap = g;
      nearest = turn.speaker;
    }
  }
  return nearest;
}

export interface TimeRange {
  startMs: number;
  endMs: number;
}

interface Piece extends TimeRange {
  speaker: number;
}

/**
 * Cuts a phrase where the speaker changes, at the midpoint of the gap between two turns of different speakers.
 * A piece shorter than MIN_PIECE_MS joins its neighbour: when both neighbours are one speaker, they and the piece
 * become one; otherwise the longer neighbour takes it. The pieces cover the phrase end to end; one speaker (or no
 * turns) gives the phrase back as one piece.
 */
export function cutAtTurns(phrase: TimeRange, turns: SpeakerTurnOf[]): TimeRange[] {
  const whole = [{ startMs: phrase.startMs, endMs: phrase.endMs }];
  const inside = turns
    .filter((t) => t.endMs > phrase.startMs && t.startMs < phrase.endMs)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  // Runs of one speaker, split at the midpoint between the last turn of one and the first of the next.
  const pieces: Piece[] = [];
  let runEnd = 0;
  for (const turn of inside) {
    const last = pieces.at(-1);
    if (last?.speaker === turn.speaker) {
      runEnd = Math.max(runEnd, turn.endMs);
      continue;
    }
    if (last) {
      const cut = Math.min(phrase.endMs, Math.max(phrase.startMs, (runEnd + turn.startMs) / 2));
      last.endMs = cut;
      pieces.push({ startMs: cut, endMs: phrase.endMs, speaker: turn.speaker });
    } else {
      pieces.push({ startMs: phrase.startMs, endMs: phrase.endMs, speaker: turn.speaker });
    }
    runEnd = turn.endMs;
  }

  const length = (p: Piece) => p.endMs - p.startMs;
  for (;;) {
    let shortest = -1;
    pieces.forEach((p, i) => {
      if (length(p) < MIN_PIECE_MS && (shortest < 0 || length(p) < length(pieces[shortest]!)))
        shortest = i;
    });
    if (shortest < 0 || pieces.length < 2) break;
    const before = pieces[shortest - 1];
    const after = pieces[shortest + 1];
    const piece = pieces[shortest]!;
    if (before && after && before.speaker === after.speaker) {
      before.endMs = after.endMs;
      pieces.splice(shortest, 2);
    } else {
      const target = !before || (after && length(after) > length(before)) ? after! : before;
      target.startMs = Math.min(target.startMs, piece.startMs);
      target.endMs = Math.max(target.endMs, piece.endMs);
      pieces.splice(shortest, 1);
    }
  }
  if (pieces.length < 2) return whole;
  return pieces.map(({ startMs, endMs }) => ({ startMs, endMs }));
}
