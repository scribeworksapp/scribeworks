import { useState } from 'react';
import { ApiError } from '../../../api/client';
import { vocabularyApi } from '../../../api/vocabulary';
import type { Affected } from '../../../api/vocabularyTypes';

// After an import: offers to clean up the recordings whose raw text has one of the imported forms.
// The import never does it on its own.
export function ReCleanBanner({
  affected,
  onDismiss,
}: {
  affected: Affected;
  onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (affected.count === 0) return null;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await vocabularyApi.reclean(affected.recordingIds);
      setQueued(result.queued);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not start the clean-up. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (queued !== null) {
    return (
      <p role="status" data-testid="reclean-banner" className="panel p-3 text-sm text-ink">
        Cleaning up {queued} {queued === 1 ? 'recording' : 'recordings'} now.
      </p>
    );
  }

  return (
    <div
      role="region"
      aria-label="Clean up past recordings"
      data-testid="reclean-banner"
      className="panel grid gap-2 p-3"
    >
      <p className="text-sm text-ink">{affected.label}. Clean them up again with the new words?</p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" className="btn-signal text-sm" disabled={busy} onClick={run}>
          Clean up {affected.count} {affected.count === 1 ? 'recording' : 'recordings'}
        </button>
        <button type="button" className="btn-ghost text-sm" disabled={busy} onClick={onDismiss}>
          Not now
        </button>
      </div>
    </div>
  );
}
