import type { LocalRecording, PipelineStage } from '../core/recordings/types';

const FIRST_IDLE_MS = 60_000;
const MAX_IDLE_MS = 60 * 60 * 1000;

const runningStages: readonly PipelineStage[] = [
  'diarizing',
  'transcribing',
  'paused_battery',
  'paused_hot',
];
const transcribedStages: readonly PipelineStage[] = [
  'transcribed',
  'uploading',
  'waiting_network',
  'waiting_approval',
  'uploaded',
];

// How far a row has got: one for each step that is finished, plus the running step's progress. Trying an upload again
// doesn't raise it; only a send that went through does.
function workDone(row: LocalRecording): number {
  const uploadFailed = row.stage === 'failed' && row.error?.stage === 'upload';
  const steps = [
    ['done', 'skipped', 'failed'].includes(row.speakers?.state ?? ''),
    uploadFailed || transcribedStages.includes(row.stage),
    row.serverId !== undefined,
    row.audioUploaded,
    row.stage === 'uploaded',
  ];
  const running = runningStages.includes(row.stage) ? Math.min(1, Math.max(0, row.progress)) : 0;
  return steps.filter(Boolean).length + running;
}

export interface WindowWork {
  // A window starts on these rows.
  opened(rows: readonly LocalRecording[]): void;
  // The window is closing on these rows and asks for another after `delayMs`: how long that one has to wait.
  delayAfter(rows: readonly LocalRecording[], delayMs: number): number;
  // The person asked for another try: the next idle window waits the shortest time again.
  retryNow(): void;
  // The app came to the front, where rows can also go back to the start (Transcribe again).
  reset(): void;
}

// A window that did no work never leads straight to another one, whatever it was waiting for: what WorkManager checks
// (a network, a charger) can hold while the work still can't go on. Idle windows in a row wait 1, 2, 4 … 60 minutes.
// Work only counts when a row gets further than it ever was, so windows that undo and redo the same work are idle too.
export function createWindowWork(): WindowWork {
  const furthest = new Map<string, number>();
  let started = false;
  let idle = 0;
  const remember = (rows: readonly LocalRecording[]) => {
    for (const row of rows)
      furthest.set(row.id, Math.max(furthest.get(row.id) ?? 0, workDone(row)));
  };
  return {
    opened(rows) {
      remember(rows);
      started = true;
    },
    delayAfter(rows, delayMs) {
      const worked = started && rows.some((row) => workDone(row) > (furthest.get(row.id) ?? 0));
      remember(rows);
      started = false;
      idle = worked ? 0 : idle + 1;
      if (worked) return delayMs;
      return Math.max(delayMs, Math.min(MAX_IDLE_MS, FIRST_IDLE_MS * 2 ** (idle - 1)));
    },
    retryNow() {
      idle = 0;
    },
    reset() {
      furthest.clear();
      started = false;
      idle = 0;
    },
  };
}
