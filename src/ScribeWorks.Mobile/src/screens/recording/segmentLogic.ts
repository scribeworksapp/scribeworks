import type { PipelineStage, Segment } from '../../core/recordings/types';

// Index of the segment being played at `ms`, or -1 before the first line and after the last.
export function activeSegmentIndex(segments: Segment[], ms: number): number {
  return segments.findIndex((s) => ms >= s.startMs && ms < s.endMs);
}

// A failed row goes back to the input state of the stage that failed: upload retries from transcribed, anything
// else (transcribe, copy) from queued.
export function retryStage(failedStage: string | undefined): PipelineStage {
  return failedStage === 'upload' ? 'transcribed' : 'queued';
}

export function transcriptText(title: string, segments: Segment[]): string {
  return [title, '', ...segments.map((s) => s.text)].join('\n');
}
