import { useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { webhooksApi } from '../../api/webhooks';
import type {
  WebhookEdit,
  WebhookInput,
  WebhookScope,
  WebhookSecret,
} from '../../api/webhooksTypes';
import { PersonIcon, ServerIcon } from '../../components/icons';
import { EventsField } from './EventsField';
import { PayloadChoice } from './PayloadChoice';

type Props = {
  view: WebhookEdit;
  onSaved: (view: WebhookEdit) => void;
  onCreated: (secret: WebhookSecret) => void;
  onDeleted: () => void;
  // Shown between the payload choice and the Active switch: the page puts the signing secret here.
  children?: ReactNode;
  // Where to show "What's sent" when the page keeps it beside the form; with none, it sits in the form.
  previewHost?: HTMLElement | null;
};

// The 400 sentences of H3, by the field each is about. Anything else shows above the buttons.
const NAME_ERRORS = ['Give the webhook a name.'];
const URL_ERRORS = [
  'The URL must start with https.',
  'That address is on a private network. Ask an admin to add it as a server webhook.',
  "That isn't a URL.",
];
const EVENT_ERRORS = ['Pick at least one event.', "That isn't an event ScribeWorks sends."];

type Problem = { field: 'name' | 'url' | 'events' | 'form'; text: string };

function problemFrom(error: unknown): Problem {
  const text = error instanceof Error ? error.message : "Couldn't save. Try again.";
  if (NAME_ERRORS.includes(text)) return { field: 'name', text };
  if (URL_ERRORS.includes(text)) return { field: 'url', text };
  if (EVENT_ERRORS.includes(text)) return { field: 'events', text };
  return { field: 'form', text };
}

const SCOPES: { value: WebhookScope; label: string }[] = [
  { value: 'user', label: 'Your recordings' },
  { value: 'server', label: 'Every recording on this server' },
];

// W8, S13 and S17: adds or edits one webhook. Nothing is sent until Save or the delete confirm.
export function WebhookForm({ view, onSaved, onCreated, onDeleted, children, previewHost }: Props) {
  const [name, setName] = useState(view.name);
  const [url, setUrl] = useState(view.url);
  const [scope, setScope] = useState<WebhookScope>(view.scope);
  const [selected, setSelected] = useState(() =>
    view.events.filter((e) => e.selected).map((e) => e.type),
  );
  const [includeText, setIncludeText] = useState(view.includeText);
  const [active, setActive] = useState(view.active);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  const navigate = useNavigate();
  const isNew = view.id === null;
  const listPath = view.scope === 'server' ? '/settings/server-webhooks' : '/settings/webhooks';
  const sample = view.events
    .filter((e) => e.available && selected.includes(e.type))
    .map((e) => view.samples.find((s) => s.type === e.type))
    .find((s) => s !== undefined);
  const problemFor = (field: Problem['field']) => (problem?.field === field ? problem.text : null);

  const save = async () => {
    const input: WebhookInput = { name, url, scope, events: selected, includeText, active };
    setBusy(true);
    setSaved(false);
    setProblem(null);
    try {
      if (view.id === null) {
        onCreated(await webhooksApi.create(input));
      } else {
        const updated = await webhooksApi.update(view.id, input);
        setSaved(true);
        onSaved(updated);
      }
    } catch (e) {
      setProblem(problemFrom(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (view.id === null) return;
    setBusy(true);
    try {
      await webhooksApi.remove(view.id);
      onDeleted();
    } catch (e) {
      setAsking(false);
      setProblem(problemFrom(e));
    } finally {
      setBusy(false);
    }
  };

  const preview = (
    <section aria-labelledby="payload-preview-title" className="grid gap-2">
      <h3
        id="payload-preview-title"
        className="text-xs font-bold tracking-wider text-ink-muted uppercase"
      >
        What&apos;s sent
      </h3>
      {sample ? (
        <pre
          data-testid="payload-preview"
          className="overflow-x-auto rounded-panel border border-edge bg-ground p-3 font-mono text-xs text-ink"
        >
          {includeText ? sample.withText : sample.withLinks}
        </pre>
      ) : (
        <p className="text-meta text-ink-muted">Pick an event to see what&apos;s sent.</p>
      )}
    </section>
  );

  return (
    <form
      data-testid="webhook-form"
      className="panel grid gap-5 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-1.5">
        <label htmlFor="webhook-name" className="text-sm font-bold text-ink">
          Name
        </label>
        <input
          id="webhook-name"
          className="field w-full text-sm"
          value={name}
          aria-invalid={problemFor('name') !== null}
          onChange={(e) => setName(e.target.value)}
        />
        {problemFor('name') && (
          <p role="alert" className="text-meta text-danger">
            {problemFor('name')}
          </p>
        )}
      </div>

      <div className="grid gap-1.5">
        <label htmlFor="webhook-url" className="text-sm font-bold text-ink">
          Endpoint URL
        </label>
        <input
          id="webhook-url"
          className="field w-full font-mono text-sm"
          value={url}
          aria-invalid={problemFor('url') !== null}
          onChange={(e) => setUrl(e.target.value)}
        />
        {problemFor('url') ? (
          <p role="alert" className="text-meta text-danger">
            {problemFor('url')}
          </p>
        ) : (
          <span className="text-meta text-ink-muted">
            {scope === 'user' && 'Must start with https. '}ScribeWorks sends a POST with a JSON body
            to this address.
          </span>
        )}
      </div>

      <div className="grid gap-1.5">
        <span className="text-sm font-bold text-ink">Sends events for</span>
        {view.canChooseScope && isNew ? (
          <div className="flex flex-wrap gap-4" role="radiogroup" aria-label="Sends events for">
            {SCOPES.map((s) => (
              <label key={s.value} className="flex items-center gap-2 text-ink">
                <input
                  type="radio"
                  name="scope"
                  checked={scope === s.value}
                  onChange={() => setScope(s.value)}
                />
                {s.label}
              </label>
            ))}
          </div>
        ) : (
          <span
            data-testid="scope-text"
            className="flex items-center gap-2 rounded-panel border border-edge bg-ground px-3 py-2 text-sm text-ink-muted"
          >
            {view.scope === 'server' ? <ServerIcon size={16} /> : <PersonIcon size={16} />}
            {SCOPES.find((s) => s.value === view.scope)?.label}
          </span>
        )}
        <span className="text-meta text-ink-muted">
          Admins choose between "Your recordings" and "Every recording on this server" here.
        </span>
      </div>

      <EventsField
        events={view.events}
        selected={selected}
        error={problemFor('events')}
        onChange={setSelected}
      />

      <PayloadChoice includeText={includeText} onChange={setIncludeText} />

      {previewHost ? createPortal(preview, previewHost) : preview}

      {children}

      <label className="flex items-start justify-between gap-4">
        <span className="grid gap-0.5">
          <b className="text-sm text-ink">Active</b>
          <span className="text-meta text-ink-muted">
            Off keeps the settings and stops deliveries. Events while it&apos;s off are not sent
            later.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
        />
        <span
          aria-hidden="true"
          className="relative mt-1 h-6 w-11 shrink-0 rounded-full bg-edge-strong transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-panel after:transition-transform peer-checked:bg-ok peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-signal"
        />
      </label>

      {problemFor('form') && (
        <p role="alert" className="text-meta text-danger">
          {problemFor('form')}
        </p>
      )}

      <div className="flex items-center gap-2 border-t border-edge pt-4">
        <button type="submit" className="btn-signal" disabled={busy}>
          {isNew ? 'Add webhook' : 'Save changes'}
        </button>
        <button type="button" className="btn-ghost" onClick={() => navigate(listPath)}>
          Cancel
        </button>
        {saved && (
          <span role="status" className="text-meta text-ok">
            Saved
          </span>
        )}
        <span className="flex-1" />
        {!isNew && (
          <button type="button" className="font-bold text-danger" onClick={() => setAsking(true)}>
            Delete webhook
          </button>
        )}
      </div>

      {asking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="webhook-delete-ask"
          className="panel grid gap-3 p-4"
        >
          <h3 id="webhook-delete-ask" className="text-base font-bold text-ink">
            Delete {view.name}?
          </h3>
          <p className="text-meta text-ink-muted">
            It stops sending events. Its delivery log goes with it.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-signal"
              disabled={busy}
              onClick={() => void remove()}
            >
              Delete
            </button>
            <button type="button" className="btn-ghost" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
