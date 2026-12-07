import type { SpeakerTurn } from './Diarizer';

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

// TODO: real turn cuts replace this
export function cutAtTurns(phrase: Phrase, turns: SpeakerTurnOf[]): Phrase[] {
  void turns;
  return [phrase];
}
