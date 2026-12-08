import type { SpeakerRow, TimelineBlock } from '../../../api/recordingsTypes';

// The least a block is drawn, in pixels, so a very short turn can still be seen and clicked.
export const minBlockPx = 2;

export type LaidOutBlock = {
  startMs: number;
  endMs: number;
  startLabel: string;
  leftPx: number;
  widthPx: number;
};
export type Lane = { row: SpeakerRow; blocks: LaidOutBlock[] };

// One lane per speaker in the order of rows. A block's left and width are its share of durationMs of the track.
export function layoutTimeline(
  rows: SpeakerRow[],
  timeline: TimelineBlock[],
  durationMs: number,
  trackPx: number,
): Lane[] {
  const pxPerMs = durationMs > 0 ? trackPx / durationMs : 0;
  return rows.map((row) => ({
    row,
    blocks: timeline
      .filter((block) => block.speakerId === row.id)
      .map((block) => ({
        startMs: block.startMs,
        endMs: block.endMs,
        startLabel: block.startLabel,
        leftPx: block.startMs * pxPerMs,
        widthPx: Math.max(minBlockPx, (block.endMs - block.startMs) * pxPerMs),
      })),
  }));
}

// Where the playhead sits on the track, clamped to it.
export function playheadPx(currentMs: number, durationMs: number, trackPx: number): number {
  if (durationMs <= 0) return 0;
  return Math.min(trackPx, Math.max(0, (currentMs / durationMs) * trackPx));
}
