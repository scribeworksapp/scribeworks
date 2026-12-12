import { playerClock } from '../../core/format/playerClock';

const column = { short: 44, long: 56 } as const;

export interface TranscriptTime {
  label: string;
  // The time column's width in dp: wide enough for the longest label in the list.
  width: number;
}

function seconds(ms: number): number {
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
}

// D5: m:ss under an hour, h:mm:ss over it. The column is 44 dp, or 56 dp when the recording runs an hour or more.
export function transcriptTime(ms: number, longestMs: number): TranscriptTime {
  return { label: playerClock(ms), width: seconds(longestMs) >= 3600 ? column.long : column.short };
}
