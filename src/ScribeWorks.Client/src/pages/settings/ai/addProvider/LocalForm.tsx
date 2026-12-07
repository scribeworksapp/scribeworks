import { useState } from 'react';
import { aiApi } from '../../../../api/ai';
import type { DiscoveredModelView } from '../../../../api/aiTypes';
import { Field, Footer, type FormProps } from './shared';
import { errorText, messageOf } from './text';

// W7: a name and an address, then Find models reads the server's own model list.
function fromProvider(props: FormProps): { rows: DiscoveredModelView[]; ticked: string[] } {
  const models = props.initial?.models ?? [];
  return {
    rows: models.map((m) => ({
      modelId: m.modelId,
      sizeLabel: '',
      contextTokens: m.contextTokens ?? 0,
      contextLabel: m.contextLabel,
      canChat: true,
      splits: m.splits,
      note: null,
    })),
    ticked: models.filter((m) => m.enabled).map((m) => m.modelId),
  };
}

export function LocalForm(props: FormProps) {
  const start = fromProvider(props);
  const [name, setName] = useState(props.initial?.name ?? '');
  const [address, setAddress] = useState(props.initial?.address ?? '');
  const [rows, setRows] = useState(start.rows);
  const [ticked, setTicked] = useState(start.ticked);
  const [found, setFound] = useState<{ summary: string; hint: string } | null>(null);
  const [findError, setFindError] = useState<{ title: string; detail: string } | null>(null);
  const [finding, setFinding] = useState(false);

  const find = async () => {
    setFinding(true);
    setFindError(null);
    try {
      const view = await aiApi.discover({ kind: 'local', baseUrl: address.trim() });
      setRows(view.models);
      setTicked(view.models.filter((m) => m.canChat).map((m) => m.modelId));
      setFound({ summary: view.summary, hint: view.hint });
    } catch (e) {
      setFound(null);
      setRows([]);
      setTicked([]);
      const code = messageOf(e);
      setFindError({
        title: errorText(code, address.trim()),
        detail:
          code === 'no_model_list'
            ? 'Check the address, and that the server listens on the network, not only on localhost. Custom endpoint still works for servers with no model list.'
            : '',
      });
    } finally {
      setFinding(false);
    }
  };

  const toggle = (id: string) =>
    setTicked((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]));

  const submit = () =>
    props.save({
      kind: 'local',
      name: name.trim(),
      baseUrl: address.trim(),
      apiKey: null,
      where: 'local',
      models: rows
        .filter((m) => ticked.includes(m.modelId))
        .map((m) => ({
          modelId: m.modelId,
          contextTokens: m.contextTokens > 0 ? m.contextTokens : null,
          priceInPerMillion: null,
          priceOutPerMillion: null,
        })),
    });

  return (
    <div className="grid gap-3" data-testid="add-provider-local">
      <Field label="Name">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Address">
        <div className="flex gap-2">
          <input
            className="field min-w-0 flex-1"
            value={address}
            placeholder="http://10.0.4.12:11434"
            onChange={(e) => setAddress(e.target.value)}
          />
          <button type="button" className="btn-ghost" disabled={finding} onClick={find}>
            Find models
          </button>
        </div>
      </Field>
      <p className="text-meta text-ink-muted">
        As the ScribeWorks server reaches it, not your browser.
      </p>
      {findError && (
        <div role="alert" data-testid="find-error" className="text-meta text-danger">
          <p className="font-semibold">{findError.title}</p>
          {findError.detail && <p>{findError.detail}</p>}
        </div>
      )}
      {found && (
        <div>
          <p className="font-semibold text-ink">{found.summary}</p>
          <p className="text-meta text-ink-muted">{found.hint}</p>
        </div>
      )}
      {rows.length > 0 && (
        <table className="w-full text-left text-meta" data-testid="found-models">
          <thead className="text-ink-muted">
            <tr>
              <th className="w-8" />
              <th>Model</th>
              <th>Size</th>
              <th>Context</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.modelId} className={m.canChat ? '' : 'text-ink-faint'}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={m.modelId}
                    disabled={!m.canChat}
                    checked={ticked.includes(m.modelId)}
                    onChange={() => toggle(m.modelId)}
                  />
                </td>
                <td>{m.modelId}</td>
                <td>{m.sizeLabel}</td>
                <td>{m.contextLabel}</td>
                <td>{m.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-meta text-ink-muted">
        This server is on my network. Every Local server is marked Local. ScribeWorks can't check
        where a URL runs, so use Custom endpoint for anything hosted elsewhere.
      </p>
      <p className="text-meta text-ink-muted">
        New models pulled on the server show up the next time the list is refreshed (every 10 min,
        or press Find models).
      </p>
      <Footer
        editing={!!props.initial}
        busy={props.busy}
        error={props.error}
        onClose={props.onClose}
        onSave={submit}
      />
    </div>
  );
}
