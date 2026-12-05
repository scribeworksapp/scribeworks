import type { Status } from '../../api/webhooksTypes';

const TONES: Record<string, string> = {
  active: 'border-ok bg-ok-soft text-ok',
  delivered: 'border-ok bg-ok-soft text-ok',
  failing: 'border-wait bg-wait-soft text-wait',
  retrying: 'border-wait bg-wait-soft text-wait',
  turnedOff: 'border-danger bg-danger-soft text-danger',
  failed: 'border-danger bg-danger-soft text-danger',
  test: 'border-info bg-info-soft text-info',
  sending: 'border-info bg-info-soft text-info',
};
const QUIET = 'border-edge-strong bg-ground text-ink-muted';

// A status in words, as the server labels it; colour only backs the words up.
// `filled` drops the coloured outline, as the delivery screens draw it.
export function StatusPill({ status, filled = false }: { status: Status; filled?: boolean }) {
  const tone = TONES[status.kind];
  const look =
    tone === undefined ? QUIET : filled ? tone.replace(/^border-\w+/, 'border-transparent') : tone;
  return (
    <span
      data-testid="status-pill"
      className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ${look}`}
    >
      {status.label}
    </span>
  );
}
