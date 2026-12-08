import { useEffect, useState } from 'react';
import { aiApi } from '../../../api/ai';
import type { AddProviderRequest, AiProviderKind, ProviderView } from '../../../api/aiTypes';
import { Dialog } from '../../../components/Dialog';
import { CustomForm } from './addProvider/CustomForm';
import { LocalForm } from './addProvider/LocalForm';
import { OpenRouterForm } from './addProvider/OpenRouterForm';
import { errorText, messageOf } from './addProvider/text';

// W7-W9: add a provider, or edit one when providerId is given. The key is never shown back.
const TILES: { kind: AiProviderKind; title: string; note: string }[] = [
  { kind: 'openrouter', title: 'OpenRouter', note: 'Hundreds of models, one key, prices shown' },
  { kind: 'local', title: 'Local server', note: 'Ollama, llama.cpp, LM Studio, vLLM' },
  { kind: 'custom', title: 'Custom endpoint', note: 'Any OpenAI-compatible URL' },
];

export function AddProviderDialog({
  providerId,
  onSaved,
  onClose,
}: {
  providerId?: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<AiProviderKind>('local');
  const [initial, setInitial] = useState<ProviderView | undefined>();
  const [loading, setLoading] = useState(providerId !== undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (providerId === undefined) return;
    let live = true;
    aiApi
      .settings()
      .then((s) => {
        if (!live) return;
        const found = s.providers.find((p) => p.id === providerId);
        setInitial(found);
        setLoadFailed(!found);
        if (found) setKind(found.kind);
        setLoading(false);
      })
      .catch(() => {
        if (!live) return;
        setLoadFailed(true);
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [providerId]);

  const save = async (request: AddProviderRequest) => {
    setBusy(true);
    setError(null);
    try {
      if (providerId === undefined) await aiApi.addProvider(request);
      else {
        const { kind: unused, ...update } = request;
        void unused;
        await aiApi.updateProvider(providerId, update);
      }
      onSaved();
    } catch (e) {
      setError(errorText(messageOf(e)));
    } finally {
      setBusy(false);
    }
  };

  const form = { initial, busy, error, save, onClose };

  return (
    <Dialog
      title={providerId ? 'Edit provider' : 'Add a provider'}
      onClose={onClose}
      className="!max-w-2xl"
    >
      <div className="grid gap-3" data-testid="add-provider">
        {providerId === undefined && (
          <>
            <p className="text-meta text-ink-muted">Where ScribeWorks gets models from</p>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Provider type">
              {TILES.map((t) => (
                <button
                  key={t.kind}
                  type="button"
                  aria-pressed={kind === t.kind}
                  data-testid={`tile-${t.kind}`}
                  onClick={() => {
                    setKind(t.kind);
                    setError(null);
                  }}
                  className={`rounded-panel border p-3 text-left ${kind === t.kind ? 'border-signal' : 'border-edge-strong'}`}
                >
                  <span className="block font-semibold text-ink">{t.title}</span>
                  <span className="block text-meta text-ink-muted">{t.note}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {loading && <p className="text-ink-muted">Loading…</p>}
        {loadFailed && (
          <>
            <p role="alert" className="text-danger">
              Could not load this provider.
            </p>
            <button
              type="button"
              className="btn-ghost"
              data-testid="add-provider-cancel"
              onClick={onClose}
            >
              Cancel
            </button>
          </>
        )}
        {!loading && !loadFailed && kind === 'local' && <LocalForm key={initial?.id} {...form} />}
        {!loading && !loadFailed && kind === 'openrouter' && (
          <OpenRouterForm key={initial?.id} {...form} />
        )}
        {!loading && !loadFailed && kind === 'custom' && <CustomForm key={initial?.id} {...form} />}
      </div>
    </Dialog>
  );
}
