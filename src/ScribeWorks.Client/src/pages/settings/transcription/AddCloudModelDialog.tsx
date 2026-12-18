import { useEffect, useState } from 'react';
import { transcriptionApi } from '../../../api/transcription';
import type { AvailableCloudModelView, SpeechProviderView } from '../../../api/transcriptionTypes';
import { Dialog } from '../../../components/Dialog';
import { SearchIcon } from '../../../components/icons';
import { WherePill } from '../ai/section/WherePill';
import { transcriptionErrorText } from './transcriptionErrors';

type Props = {
  providers: SpeechProviderView[];
  busy: boolean;
  error: string | null;
  onAdd: (providerId: string, modelId: string) => void;
  onCancel: () => void;
};

type Listing =
  | { state: 'loading' }
  | { state: 'failed'; text: string }
  | { state: 'ready'; models: AvailableCloudModelView[] };

// Adds one hosted speech model from a provider's own list. The providers come with the page view; the list of one
// provider is the only request the dialog makes. The write belongs to the card, so there is one write at a time.
export function AddCloudModelDialog({ providers, busy, error, onAdd, onCancel }: Props) {
  const [providerId, setProviderId] = useState(providers[0]?.id ?? '');
  const [listing, setListing] = useState<Listing>({ state: 'loading' });
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const provider = providers.find((p) => p.id === providerId);

  useEffect(() => {
    if (providerId === '') return;
    let current = true;
    transcriptionApi.availableCloud(providerId).then(
      (models) => {
        if (current) setListing({ state: 'ready', models });
      },
      (e: unknown) => {
        if (current) setListing({ state: 'failed', text: transcriptionErrorText(e) });
      },
    );
    return () => {
      current = false;
    };
  }, [providerId, reload]);

  const pick = (id: string) => {
    setProviderId(id);
    setListing({ state: 'loading' });
    setChosen(null);
  };
  const retry = () => {
    setListing({ state: 'loading' });
    setReload((n) => n + 1);
  };

  const needle = query.trim().toLowerCase();
  const shown =
    listing.state === 'ready'
      ? listing.models.filter((m) =>
          `${m.label} ${m.modelId} ${m.detailLabel}`.toLowerCase().includes(needle),
        )
      : [];
  // A choice the search has hidden doesn't count, so nobody adds a model they can't see.
  const picked = shown.find((m) => m.modelId === chosen)?.modelId ?? null;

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
              className="field"
              value={providerId}
              disabled={busy}
              onChange={(e) => pick(e.target.value)}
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
                onChange={(e) => setQuery(e.target.value)}
              />
            </span>
          </label>
          {listing.state === 'loading' && <p className="text-ink-muted">Loading models…</p>}
          {listing.state === 'failed' && (
            <div className="flex flex-wrap items-center gap-3">
              <p role="alert" className="text-meta text-danger">
                {listing.text}
              </p>
              <button type="button" className="btn-ghost" onClick={retry}>
                Try again
              </button>
            </div>
          )}
          {listing.state === 'ready' && (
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
                    m.added ? 'text-ink-muted' : 'cursor-pointer'
                  } ${chosen === m.modelId ? 'bg-signal-soft' : ''}`}
                >
                  <input
                    type="radio"
                    name="available-cloud-model"
                    className="mt-1 size-4 accent-signal"
                    value={m.modelId}
                    aria-label={m.modelId}
                    checked={chosen === m.modelId}
                    disabled={m.added || busy}
                    onChange={() => setChosen(m.modelId)}
                  />
                  <span className="grid flex-1 gap-0.5">
                    <span className="flex justify-between gap-3">
                      <b className="text-ink">{m.modelId}</b>
                      <span className="font-mono text-meta whitespace-nowrap">{m.priceLabel}</span>
                    </span>
                    <span className="text-meta text-ink-muted">
                      {m.label !== m.modelId && `${m.label} · `}
                      {m.detailLabel}
                      {m.added && ' · Already added'}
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
