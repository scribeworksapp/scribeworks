import type { CleanupView } from '../../../api/cleanupTypes';
import { cleanupTestIds } from './testIds';

export type CleanupPillProps = { cleanup: CleanupView };

// The status pill in the transcript header. While queued or running it adds the part progress, which the page
// refreshes on the live recordingChanged event. Nothing shows when no model is set up.
export function CleanupPill({ cleanup }: CleanupPillProps) {
  if (cleanup.state === 'notSetUp' || cleanup.pillLabel === '') return null;
  const working = cleanup.state === 'queued' || cleanup.state === 'running';
  const failed = cleanup.state === 'failed';
  return (
    <span
      data-testid={cleanupTestIds.pill}
      data-state={cleanup.state}
      role={working ? 'status' : undefined}
      className={`mr-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-meta font-medium ${
        failed
          ? 'border-danger text-danger'
          : working
            ? 'border-signal text-signal-text'
            : 'border-edge-strong text-ink-muted'
      }`}
    >
      {cleanup.pillLabel}
      {working && cleanup.progress !== null && <span>· {cleanup.progress.label}</span>}
    </span>
  );
}
