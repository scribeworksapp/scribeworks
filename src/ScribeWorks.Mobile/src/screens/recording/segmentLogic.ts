import type { PipelineStage, Segment } from '../../core/recordings/types';
import { playerClock } from '../../core/format/playerClock';

// Index of the segment being played at `ms`, or -1 before the first line and after the last.
export function activeSegmentIndex(segments: Segment[], ms: number): number {
  return segments.findIndex((s) => ms >= s.startMs && ms < s.endMs);
}

// A failed row goes back to the input state of the stage that failed: upload retries from transcribed, anything
// else (transcribe, copy) from queued. A row the server transcribes has no lines to be "transcribed", so its upload
// retries from queued too.
export function retryStage(
  failedStage: string | undefined,
  row?: { transcribeOn?: unknown },
): PipelineStage {
  return failedStage === 'upload' && !row?.transcribeOn ? 'transcribed' : 'queued';
}

export function transcriptText(title: string, segments: Segment[]): string {
  return [title, '', ...segments.map((s) => s.text)].join('\n');
}

// Where a tap or drag at `x` on a track `width` wide lands, as a fraction of the recording.
export function seekFraction(x: number, width: number): number {
  return width > 0 ? Math.min(1, Math.max(0, x / width)) : 0;
}

// "-30:26": what is left to play, m:ss under an hour (D5).
export function remainingLabel(playedMs: number, totalMs: number): string {
  return `-${playerClock(totalMs - playedMs)}`;
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// "Today 10:02", or "Tue 12:44" on another day. The day and the clock are read from the ISO string in its own offset.
export function whenLabel(recordedAt: string, now: Date): string {
  const time = /T(\d{2}:\d{2})/.exec(recordedAt)?.[1] ?? '';
  const [y, m, d] = recordedAt.slice(0, 10).split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const day =
    recordedAt.slice(0, 10) === today
      ? 'Today'
      : weekdays[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${day} ${time}`;
}
