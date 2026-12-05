import type { SpeakerRow, TranscriptSegment } from '../../../api/recordingsTypes';

// position is the place of the segment in the segments list.
export type Turn = {
  speaker: SpeakerRow | null;
  lines: { segment: TranscriptSegment; position: number }[];
};

// TODO: group consecutive lines by the same speaker into turns. For now every line is one turn, as before speakers.
export function groupTurns(segments: TranscriptSegment[], rows: SpeakerRow[]): Turn[] {
  void rows;
  if (segments.length === 0) return [];
  return [{ speaker: null, lines: segments.map((segment, position) => ({ segment, position })) }];
}
