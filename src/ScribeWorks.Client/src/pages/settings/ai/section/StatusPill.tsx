import type { AiProviderStatus } from '../../../../api/aiTypes';

const PILL = 'inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap';
const tone: Record<AiProviderStatus, string> = {
  working: `${PILL} border-transparent bg-ok-soft text-ok`,
  not_in_use: `${PILL} border-edge-strong text-ink-muted`,
  unreachable: `${PILL} border-transparent bg-danger-soft text-danger`,
  key_refused: `${PILL} border-transparent bg-danger-soft text-danger`,
  no_credit: `${PILL} border-transparent bg-wait-soft text-wait`,
};

export function StatusPill({ status, label }: { status: AiProviderStatus; label: string }) {
  return <span className={tone[status]}>{label}</span>;
}
