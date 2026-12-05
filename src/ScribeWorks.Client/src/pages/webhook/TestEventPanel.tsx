import { useState } from 'react';
import { Link } from 'react-router-dom';
import { webhooksApi } from '../../api/webhooks';
import { SendIcon } from '../../components/icons';
import type { TestResult, WebhookEdit } from '../../api/webhooksTypes';

type Props = { view: WebhookEdit };

// W8's right column and S16: pick an event, send a made-up one, and read the answer in place.
export function TestEventPanel({ view }: Props) {
  const choices = view.events.filter((e) => e.available);
  const [event, setEvent] = useState(choices[0]?.type ?? '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unsaved = view.id === null;

  const send = async () => {
    if (view.id === null) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await webhooksApi.test(view.id, event));
    } catch {
      setResult(null);
      setError("Couldn't send the test event. Try again.");
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby="test-title" className="panel grid gap-3 p-4">
      <h3 id="test-title" className="text-xs font-bold tracking-wider text-ink-muted uppercase">
        Send a test
      </h3>
      <div className="flex gap-2">
        <select
          aria-label="Test event"
          className="min-w-0 flex-1 rounded-panel border border-edge-strong bg-panel px-2 py-1.5 font-mono text-sm text-ink"
          value={event}
          disabled={unsaved}
          onChange={(e) => setEvent(e.target.value)}
        >
          {choices.map((e) => (
            <option key={e.type} value={e.type}>
              {e.type}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn-ghost gap-1.5"
          disabled={unsaved || busy || event === ''}
          onClick={() => void send()}
        >
          <SendIcon size={15} />
          Send test event
        </button>
      </div>
      {unsaved && <p className="text-meta text-ink-muted">Save the webhook first.</p>}
      {error !== null && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      {result !== null && view.id !== null && (
        <div
          data-testid="test-result"
          className={`grid gap-1 rounded-panel border p-3 ${
            result.delivered
              ? 'border-ok bg-ok-soft text-ok'
              : 'border-danger bg-danger-soft text-danger'
          }`}
        >
          <p className="font-bold">{result.statusLabel}</p>
          {result.hint !== null && <p className="text-meta text-ink">{result.hint}</p>}
          <Link
            to={`/settings/webhooks/${encodeURIComponent(view.id)}/deliveries/${encodeURIComponent(result.deliveryId)}`}
            className="font-bold text-ink underline"
          >
            See delivery
          </Link>
        </div>
      )}
    </section>
  );
}
