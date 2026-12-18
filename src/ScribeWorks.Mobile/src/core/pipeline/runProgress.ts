import { SPEAKERS_SHARE } from '../speakers/speakerTuning';
import type { LocalRecording, ServerRun } from '../recordings/types';

export interface RunProgress {
  stage: 'speakers' | 'transcribe' | 'upload' | 'server' | null;
  // The current stage's own progress, 0..100.
  stagePct: number;
  // The whole run's progress over one bar, 0..1.
  overall: number;
}

function clamp(n: number): number {
  return Math.min(1, Math.max(0, n));
}

// The share of the bar the speakers stage takes: a row that finds speakers on the phone (still to do or done), else none.
function speakersShare(rec: LocalRecording): number {
  const state = rec.speakers?.state;
  return state === 'pending' || state === 'running' || state === 'done' ? SPEAKERS_SHARE : 0;
}

// The server's whole percent, 1..100, while it runs. Null when it gives none worth showing: a bar or a number at zero looks
// stuck.
export function serverPercent(server: ServerRun | undefined | null): number | null {
  if (server?.state !== 'running' || typeof server.progressPct !== 'number') return null;
  const pct = Math.round(Math.min(100, server.progressPct));
  return pct > 0 ? pct : null;
}

export function runProgress(rec: LocalRecording): RunProgress {
  const share = speakersShare(rec);
  const p = clamp(rec.progress);
  const stagePct = Math.round(p * 100);
  switch (rec.stage) {
    case 'diarizing':
      return { stage: 'speakers', stagePct, overall: share * p };
    case 'transcribing':
    case 'paused_battery':
    case 'paused_hot':
      return {
        stage: rec.stage === 'transcribing' ? 'transcribe' : null,
        stagePct,
        overall: share + (1 - share) * p,
      };
    case 'uploading':
      return { stage: 'upload', stagePct, overall: 1 };
    case 'on_server': {
      const pct = serverPercent(rec.server) ?? 0;
      return { stage: 'server', stagePct: pct, overall: pct / 100 };
    }
    case 'transcribed':
    case 'waiting_network':
    case 'waiting_approval':
    case 'uploaded':
      return { stage: null, stagePct: 0, overall: 1 };
    case 'queued':
      return { stage: null, stagePct: 0, overall: rec.speakers?.state === 'done' ? share : 0 };
    default:
      return { stage: null, stagePct: 0, overall: 0 };
  }
}
