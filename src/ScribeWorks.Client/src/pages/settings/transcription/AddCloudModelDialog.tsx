import { useEffect, useState } from 'react';
import { transcriptionApi } from '../../../api/transcription';
import type {
  AvailableCloudModelView,
  CloudModelRowView,
  SpeechProviderView,
} from '../../../api/transcriptionTypes';
import { Dialog } from '../../../components/Dialog';
import { SearchIcon } from '../../../components/icons';
import { WherePill } from '../ai/section/WherePill';
import { transcriptionErrorText } from './transcriptionErrors';

type Props = {
  providers: SpeechProviderView[];
  // The models the page already has.
  added: CloudModelRowView[];
  busy: boolean;
  error: string | null;
  onAdd: (providerId: string, modelId: string) => void;
  onCancel: () => void;
};

// What one request answered. `ask` names the request, so an answer never shows under another provider.
type Answer = { ask: string } & (
  { state: 'failed'; text: string } | { state: 'ready'; models: AvailableCloudModelView[] }
);

// Adds one hosted speech model from a provider's own list. The providers come with the page view; the list of one
// provider is the only request the dialog makes. Both can change under the open dialog, when another admin works on the
// same page: a provider that goes gives way to the first one left, and a model that was added can't be picked. The write belongs to the card, so there is one write at a time.
export function AddCloudModelDialog({ providers, added, busy, error, onAdd, onCancel }: Props) {
  const [wanted, setWanted] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<{ providerId: string; modelId: string } | null>(null);
  const provider = providers.find((p) => p.id === wanted) ?? providers[0];
  const providerId = provider?.id ?? '';
  const ask = `${providerId} ${reload}`;
  const listing = answer?.ask === ask ? answer : null;

  useEffect(() => {
    if (providerId === '') return;
    let current = true;
    transcriptionApi.availableCloud(providerId).then(
      (models) => {
        if (current) setAnswer({ ask, state: 'ready', models });
      },
      (e: unknown) => {
        if (current) setAnswer({ ask, state: 'failed', text: transcriptionErrorText(e) });
      },
    );
    return () => {
      current = false;
    };
  }, [providerId, ask]);

  const isAdded = (m: AvailableCloudModelView) =>
    m.added || added.some((a) => a.providerId === providerId && a.modelId === m.modelId);

  const needle = query.trim().toLowerCase();
  const shown =
    listing?.state === 'ready'
      ? listing.models.filter((m) =>
          `${m.label} ${m.modelId} ${m.detailLabel}`.toLowerCase().includes(needle),
        )
      : [];
  // A choice the search has hidden doesn't count, so nobody adds a model they can't see.
  const picked =
    shown.find(
      (m) => chosen?.providerId === providerId && chosen.modelId === m.modelId && !isAdded(m),
    )?.modelId ?? null;

  return (
    <Dialog
      title="Add a cloud speech model"
      className="!max-w-xl"
      onClose={() => {
        if (!busy) onCancel();
      }}
    >
      {providers.length === 0 ? (
        <p className="text-ink" data-testid="no-speech-providers">
          There is no provider to add a model from. Add OpenRouter or another provider in Settings ›
          AI first.
        </p>
      ) : (
        <>
          <label className="grid gap-1 text-sm font-bold text-ink-muted">
            Provider
            <select
              className="field w-full min-w-0"
              value={providerId}
              disabled={busy}
              onChange={(e) => {
                setWanted(e.target.value);
                setChosen(null);
              }}
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.host}
                </option>
              ))}
            </select>
          </label>
          {provider && (
            <p className="flex items-center gap-2 text-meta text-ink-muted">
              <WherePill where="cloud" /> {provider.kindLabel} · {provider.host}
            </p>
          )}
          <label className="grid gap-1 text-sm font-bold text-ink-muted">
            Model
            <span className="relative block">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" />
              <input
                type="search"
                className="field w-full pl-9"
                placeholder="Search this provider's speech models"
                value={query}
                disabled={busy}
                onChange={(e) => setQuery(e.target.value)}
              />
            </span>
          </label>
          {listing === null && <p className="text-ink-muted">Loading models…</p>}
          {listing?.state === 'failed' && (
            <div className="flex flex-wrap items-center gap-3">
              <p role="alert" className="text-meta text-danger">
                {listing.text}
              </p>
              <button type="button" className="btn-ghost" onClick={() => setReload((n) => n + 1)}>
                Try again
              </button>
            </div>
          )}
          {listing?.state === 'ready' && (
            <div
              role="radiogroup"
              aria-label="Speech models"
              data-testid="available-cloud-models"
              className="max-h-72 overflow-y-auto rounded-panel border border-edge"
            >
              {shown.length === 0 && (
                <p className="p-3 text-meta text-ink-muted">
                  {listing.models.length === 0
                    ? 'This provider lists no speech models.'
                    : 'No model matches that search.'}
                </p>
              )}
              {shown.map((m) => (
                <label
                  key={m.modelId}
                  className={`flex items-start gap-3 border-t border-edge p-3 first:border-t-0 ${
                    isAdded(m) ? 'text-ink-muted' : 'cursor-pointer'
                  } ${picked === m.modelId ? 'bg-signal-soft' : ''}`}
                >
                  <input
                    type="radio"
                    name="available-cloud-model"
                    className="mt-1 size-4 shrink-0 accent-signal"
                    value={m.modelId}
                    aria-label={m.modelId}
                    checked={picked === m.modelId}
                    disabled={isAdded(m) || busy}
                    onChange={() => setChosen({ providerId, modelId: m.modelId })}
                  />
                  <span className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
                    <span className="flex flex-wrap justify-between gap-x-3">
                      <b className="min-w-0 text-ink">{m.modelId}</b>
                      <span className="font-mono text-meta whitespace-nowrap">{m.priceLabel}</span>
                    </span>
                    <span className="text-meta text-ink-muted">
                      {m.label !== m.modelId && `${m.label} · `}
                      {m.detailLabel}
                      {isAdded(m) && ' · Already added'}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          )}
          <p className="rounded-panel bg-info-soft p-3 text-meta text-info">
            Only models that take one phrase at a time are listed. The meeting audio is sent to this
            provider, and its own data settings apply to speech too.
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        {providers.length > 0 && (
          <button
            type="button"
            className="btn-signal"
            disabled={busy || picked === null}
            onClick={() => picked !== null && onAdd(providerId, picked)}
          >
            {busy ? 'Adding…' : 'Add model'}
          </button>
        )}
      </div>
    </Dialog>
  );
}
