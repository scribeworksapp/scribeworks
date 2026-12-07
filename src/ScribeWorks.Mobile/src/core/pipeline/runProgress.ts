import type { LocalRecording } from '../recordings/types';

export interface RunProgress {
  stage: 'speakers' | 'transcribe' | 'upload' | null;
  stagePct: number;
  overall: number;
}

// TODO: real stage shares replace this
export function runProgress(rec: LocalRecording): RunProgress {
  const stage =
    rec.stage === 'diarizing'
      ? 'speakers'
      : rec.stage === 'transcribing'
        ? 'transcribe'
        : rec.stage === 'uploading'
          ? 'upload'
          : null;
  const pct = Math.round(rec.progress * 100);
  return { stage, stagePct: pct, overall: pct };
}
