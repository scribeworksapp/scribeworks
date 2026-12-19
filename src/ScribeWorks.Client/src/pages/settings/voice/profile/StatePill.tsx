import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { CheckIcon } from '../../../../components/icons';

const PILL =
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap';

const WORDS: Record<VoiceProfilePage['state'], { label: string; className: string }> = {
  none: { label: 'Not set up', className: `${PILL} border-edge-strong text-ink-muted` },
  ready: { label: 'On', className: `${PILL} border-transparent bg-ok-soft text-ok` },
  off: { label: 'Off on this server', className: `${PILL} border-edge-strong text-ink-muted` },
  needs_remake: {
    label: 'Make it again',
    className: `${PILL} border-transparent bg-signal-soft text-signal-text`,
  },
  needs_consent: {
    label: 'Sign again',
    className: `${PILL} border-transparent bg-signal-soft text-signal-text`,
  },
};

// The state in words, never in colour alone.
export function StatePill({ state }: { state: VoiceProfilePage['state'] }) {
  const { label, className } = WORDS[state];
  return (
    <span data-testid="state-pill" className={className}>
      {state === 'ready' && <CheckIcon className="size-3.5" />}
      {label}
    </span>
  );
}
