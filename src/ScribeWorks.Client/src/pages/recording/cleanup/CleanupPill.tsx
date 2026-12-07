import type { CleanupView } from '../../../api/cleanupTypes';
import { CheckIcon } from '../../../components/icons';
import { cleanupTestIds } from './testIds';

export type CleanupPillProps = { cleanup: CleanupView };

// The status pill in the meta line under the title. While queued or running it adds the part progress, which the page
// refreshes on the live recordingChanged event. Nothing shows when no model is set up.
export function CleanupPill({ cleanup }: CleanupPillProps) {
  if (cleanup.state === 'notSetUp' || cleanup.pillLabel === '') return null;
  const working = cleanup.state === 'queued' || cleanup.state === 'running';
  const failed = cleanup.state === 'failed';
  // Green with a check only once there is clean text; "Not cleaned up" stays neutral.
  const cleaned = cleanup.state === 'ready' || cleanup.state === 'partial';
  return (
    <span
      data-testid={cleanupTestIds.pill}
      data-state={cleanup.state}
      role={working ? 'status' : undefined}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-meta font-medium ${
        failed
          ? 'border-danger text-danger'
          : working
            ? 'border-signal text-signal-text'
            : cleaned
              ? 'border-transparent bg-ok-soft text-ok'
              : 'border-edge-strong text-ink-muted'
      }`}
    >
      {cleaned && <CheckIcon size={14} />}
      {cleanup.pillLabel}
      {working && cleanup.progress !== null && <span>· {cleanup.progress.label}</span>}
    </span>
  );
}
