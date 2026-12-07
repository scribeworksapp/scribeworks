import type { AiProviderStatus, ProviderView } from '../../../../api/aiTypes';

const HEADINGS: Partial<Record<AiProviderStatus, (p: ProviderView) => string>> = {
  unreachable: (p) => `${p.name} is unreachable`,
  key_refused: (p) => `${p.name} refused the server's key`,
  no_credit: (p) => `${p.name} has no credit left`,
};
const ADVICE: Partial<Record<AiProviderStatus, string>> = {
  unreachable:
    'Tasks on this provider wait and retry every 5 minutes. A fallback runs if one is set. A local task never falls back to the cloud.',
  key_refused:
    'Tasks on this provider wait instead of failing. Replace the key with Edit. A fallback on another provider runs if one is set.',
  no_credit: 'Tasks on this provider wait. Top up on the provider; they run once the check passes.',
};

// S9 to S11: a provider that is unreachable, refused the key or is out of credit, as the view reports it.
export function ProviderNotices({ providers }: { providers: ProviderView[] }) {
  const broken = providers.filter((p) => HEADINGS[p.status] !== undefined);
  if (broken.length === 0) return null;
  return (
    <div className="mb-3 flex flex-col gap-2" data-testid="ai-provider-notices">
      {broken.map((p) => (
        <div key={p.id} role="alert" className="rounded border border-edge-strong p-3 text-sm">
          <p className="font-bold">
            {HEADINGS[p.status]?.(p)}
            {p.statusSince ? ` · ${p.statusSince}` : ''}
          </p>
          <p className="text-ink-muted">{ADVICE[p.status]}</p>
        </div>
      ))}
    </div>
  );
}
