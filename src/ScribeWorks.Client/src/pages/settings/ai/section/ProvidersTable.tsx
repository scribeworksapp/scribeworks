import type { ProviderView } from '../../../../api/aiTypes';
import { StatusPill } from './StatusPill';
import { WherePill } from './WherePill';

const TH = 'px-3 py-2 text-left text-xs font-bold uppercase text-ink-muted';
const TD = 'px-3 py-2.5';

export function ProvidersTable({
  providers,
  onEdit,
  onRemove,
}: {
  providers: ProviderView[];
  onEdit: (provider: ProviderView) => void;
  onRemove: (provider: ProviderView) => void;
}) {
  return (
    <>
      <div className="relative overflow-x-auto">
        <table className="w-full" data-testid="ai-providers">
          <thead>
            <tr>
              <th className={TH}>Provider</th>
              <th className={TH}>Type</th>
              <th className={TH}>Where</th>
              <th className={TH}>Address</th>
              <th className={TH}>Models</th>
              <th className={TH}>Status</th>
              <th className={TH}>Credit</th>
              <th className={TH}>Speech</th>
              <th className={TH}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {providers.map((p) => (
              <tr key={p.id} data-testid={`ai-provider-${p.id}`} className="border-t border-edge">
                <td className={`${TD} font-bold`}>{p.name}</td>
                <td className={TD}>{p.kindLabel}</td>
                <td className={TD}>
                  <WherePill where={p.where} />
                </td>
                <td className={`${TD} font-mono text-meta`}>{p.address}</td>
                <td className={TD}>{p.modelCount}</td>
                <td className={TD}>
                  <StatusPill status={p.status} label={p.statusLabel} />
                </td>
                <td className={`${TD} text-meta`}>
                  {p.creditLabel}
                  {p.limitLabel ? (
                    <span className="block text-ink-muted">{p.limitLabel}</span>
                  ) : null}
                </td>
                <td
                  className={`${TD} ${p.speechLabel && p.speechLabel !== 'None' ? '' : 'text-ink-muted'}`}
                >
                  {p.speechLabel ?? 'None'}
                </td>
                <td className={`${TD} whitespace-nowrap text-right`}>
                  {p.locked ? (
                    <span className="text-meta text-ink-muted">From the server settings</span>
                  ) : (
                    <>
                      <button type="button" className="btn-ghost" onClick={() => onEdit(p)}>
                        Edit
                      </button>
                      <button type="button" className="btn-ghost" onClick={() => onRemove(p)}>
                        Remove
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-3 py-2 text-meta text-ink-muted">
        Speech models are chosen in{' '}
        <a href="/settings/transcription" className="font-bold text-signal-text">
          Settings › Transcription
        </a>
        .
      </p>
    </>
  );
}
