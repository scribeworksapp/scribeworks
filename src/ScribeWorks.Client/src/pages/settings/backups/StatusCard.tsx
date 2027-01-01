import { useState } from 'react';
import { backupsApi } from '../../../api/backups';
import type { BackupStatusKind, BackupStatusView, BackupsView } from '../../../api/backupsTypes';
import { ApiError } from '../../../api/client';

const RUN_FAILED = "Couldn't start the backup. Try again.";
const QUIET = 'border border-edge bg-ground text-ink-muted';
const TONES: Record<BackupStatusKind, string> = {
  notSetUp: QUIET,
  unreadable: 'bg-danger-soft text-danger',
  running: 'bg-info-soft text-info',
  ok: 'bg-ok-soft text-ok',
  neverRun: QUIET,
  failing: 'bg-danger-soft text-danger',
  overdue: 'bg-wait-soft text-wait',
};

type Props = {
  status: BackupStatusView;
  // True while something else on the page means a backup must not start yet.
  blocked: boolean;
  onUpdated: (view: BackupsView) => void;
  // The server knows something the page doesn't, so it is to be read again.
  onStale: () => void;
};

// Where backups stand, in the server's words, and Back up now.
export function StatusCard({ status, blocked, onUpdated, onStale }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // "A backup is already running." is no longer true once that run is over.
  const running = status.kind === 'running';
  const [wasRunning, setWasRunning] = useState(running);
  if (running !== wasRunning) {
    setWasRunning(running);
    if (!running) setError(null);
  }

  const backUpNow = () => {
    setBusy(true);
    setError(null);
    backupsApi.run().then(
      (view) => {
        setBusy(false);
        onUpdated(view);
      },
      (e: unknown) => {
        setBusy(false);
        setError(e instanceof ApiError ? e.message : RUN_FAILED);
        if (e instanceof ApiError && e.status === 409) onStale();
      },
    );
  };

  return (
    <div className="panel grid gap-3 p-4" data-testid="backups-status">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid min-w-0 justify-items-start gap-1.5 text-meta">
          <span
            data-testid="backups-pill"
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TONES[status.kind]}`}
          >
            {status.label}
          </span>
          <p role="status" className="break-words text-ink">
            {status.text}
          </p>
        </div>
        <button
          type="button"
          className="btn-signal shrink-0"
          disabled={!status.canRun || blocked || busy}
          onClick={backUpNow}
        >
          Back up now
        </button>
      </div>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      {status.notice && (
        <p className="rounded-panel bg-wait-soft px-3 py-2.5 text-meta text-wait">
          {status.notice}
        </p>
      )}
    </div>
  );
}
