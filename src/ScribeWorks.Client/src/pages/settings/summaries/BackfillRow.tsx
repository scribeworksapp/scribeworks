import { useState } from 'react';
import { ApiError } from '../../../api/client';
import { summarySettingsApi } from '../../../api/summarySettings';
import type { BackfillStatus } from '../../../api/summarySettingsTypes';

// W12: Summarise all recordings that have no summary, one at a time in the background. It can be stopped.
export function BackfillRow({ initial }: { initial: BackfillStatus }) {
  const [status, setStatus] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  async function run(action: 'start' | 'stop') {
    setError(null);
    try {
      setStatus(await summarySettingsApi.backfill(action));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not do that.');
    }
  }

  return (
    <div className="grid gap-1" data-testid="summary-backfill">
      <span className="font-bold text-ink">Existing recordings</span>
      <div className="flex flex-wrap items-center gap-3">
        <span data-testid="backfill-label" className="text-meta text-ink-muted">
          {status.label}
        </span>
        {status.running ? (
          <button type="button" className="btn-ghost" onClick={() => void run('stop')}>
            Stop
          </button>
        ) : (
          status.withoutSummary > 0 && (
            <button type="button" className="btn-ghost" onClick={() => void run('start')}>
              Summarise all {status.withoutSummary}
            </button>
          )
        )}
      </div>
      <p className="text-meta text-ink-muted">
        Runs one at a time in the background, oldest last. You can stop it.
      </p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
