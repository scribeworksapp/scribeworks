import type { SpeakerRow, TranscriptSegment } from '../../../api/recordingsTypes';

// position is the place of the segment in the segments list.
export type Turn<T extends { speakerId: string | null } = TranscriptSegment> = {
  speaker: SpeakerRow | null;
  lines: { segment: T; position: number }[];
};

// Groups consecutive lines by the same speaker into turns. A line with no speaker (or one this view doesn't list) makes
// a turn with no speaker, and so no header. With no speakers, or just one, the whole transcript is one turn with no
// header, as before speakers (nothing to tell apart).
export function groupTurns<T extends { speakerId: string | null }>(
  segments: T[],
  rows: SpeakerRow[],
): Turn<T>[] {
  const turns: Turn<T>[] = [];
  const single = rows.length <= 1;
  const byId = new Map(rows.map((row) => [row.id, row]));
  segments.forEach((segment, position) => {
    const speaker = single ? null : (byId.get(segment.speakerId ?? '') ?? null);
    const last = turns[turns.length - 1];
    if (last !== undefined && last.speaker?.id === speaker?.id)
      last.lines.push({ segment, position });
    else turns.push({ speaker, lines: [{ segment, position }] });
  });
  return turns;
}
