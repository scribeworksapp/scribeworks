import type { Status } from '../../api/webhooksTypes';
import { CheckIcon } from '../../components/icons';

const TONES: Record<string, string> = {
  active: 'bg-ok-soft text-ok',
  delivered: 'bg-ok-soft text-ok',
  failing: 'bg-danger-soft text-danger',
  retrying: 'bg-wait-soft text-wait',
  turnedOff: 'bg-danger-soft text-danger',
  failed: 'bg-danger-soft text-danger',
  test: 'bg-info-soft text-info',
  sending: 'bg-info-soft text-info',
};
const QUIET = 'border border-edge-strong bg-panel text-ink-muted';
const TICKED = ['active', 'delivered'];

// A status in words, as the server labels it; colour only backs the words up.
export function StatusPill({ status }: { status: Status }) {
  return (
    <span
      data-testid="status-pill"
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[0.8125rem] font-bold ${TONES[status.kind] ?? QUIET}`}
    >
      {TICKED.includes(status.kind) && <CheckIcon size={14} />}
      {status.label}
    </span>
  );
}
