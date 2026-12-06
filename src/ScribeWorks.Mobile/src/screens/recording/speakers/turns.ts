import type { SpeakerSegment } from '../../../core/speakers/SpeakersApi';

export interface Turn {
  speakerId: string | null;
  startMs: number;
  lines: SpeakerSegment[];
  // False when there is one speaker or none: the lines then read as one plain list.
  showHeader: boolean;
}

// Consecutive lines of one speaker make a turn.
export function buildTurns(segments: SpeakerSegment[]): Turn[] {
  const turns: Turn[] = [];
  for (const line of segments) {
    const last = turns[turns.length - 1];
    if (last && last.speakerId === line.speakerId) last.lines.push(line);
    else
      turns.push({
        speakerId: line.speakerId,
        startMs: line.startMs,
        lines: [line],
        showHeader: false,
      });
  }
  const speakers = new Set(segments.map((s) => s.speakerId).filter((id) => id !== null));
  const showHeader = speakers.size > 1;
  return turns.map((t) => ({ ...t, showHeader: showHeader && t.speakerId !== null }));
}

// Position of the speaker's first turn that starts after the playhead, wrapping to their first turn; -1 if they have none.
export function nextTurnOf(turns: Turn[], speakerId: string, playheadMs: number): number {
  const mine = turns.map((t, i) => ({ t, i })).filter(({ t }) => t.speakerId === speakerId);
  const next = mine.find(({ t }) => t.startMs > playheadMs) ?? mine[0];
  return next ? next.i : -1;
}
