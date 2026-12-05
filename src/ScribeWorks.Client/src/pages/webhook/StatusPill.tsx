import type { Status } from '../../api/webhooksTypes';

const TONES: Record<string, string> = {
  active: 'border-transparent bg-ok-soft text-ok',
  delivered: 'border-transparent bg-ok-soft text-ok',
  failing: 'border-transparent bg-wait-soft text-wait',
  retrying: 'border-transparent bg-wait-soft text-wait',
  turnedOff: 'border-transparent bg-danger-soft text-danger',
  failed: 'border-transparent bg-danger-soft text-danger',
  test: 'border-transparent bg-info-soft text-info',
  sending: 'border-transparent bg-info-soft text-info',
};
const QUIET = 'border-edge-strong bg-ground text-ink-muted';

// A status in words, as the server labels it; colour only backs the words up.
export function StatusPill({ status }: { status: Status }) {
  return (
    <span
      data-testid="status-pill"
      className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ${TONES[status.kind] ?? QUIET}`}
    >
      {status.label}
    </span>
  );
}
