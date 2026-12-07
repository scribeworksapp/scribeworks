import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { webhooksApi } from '../api/webhooks';
import type { DeliveryDetail, Header, TryRow } from '../api/webhooksTypes';
import { ChevronIcon } from '../components/icons';
import { httpTone, isSuccess } from './webhook/httpTone';
import { StatusPill } from './webhook/StatusPill';

type Load =
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'failed'; message: string }
  | { state: 'ready'; view: DeliveryDetail };

const CODE =
  'overflow-x-auto rounded-panel border border-edge bg-ground p-3 font-mono text-sm text-ink-dim';
const HEADING = 'text-xs font-bold tracking-wider text-ink-muted uppercase';

function HeaderList({ headers }: { headers: Header[] }) {
  return (
    <ul data-testid="request-headers" className={`${CODE} grid list-none gap-0.5`}>
      {headers.map((h) => (
        <li
          key={h.name}
          data-testid="request-header"
          data-highlight={h.highlight ? 'true' : 'false'}
          className={h.highlight ? 'rounded-sm bg-signal-soft' : undefined}
        >
          <span className="text-info">{h.name}:</span> {h.value}
        </li>
      ))}
    </ul>
  );
}

function TryResponse({ row }: { row: TryRow }) {
  return (
    <section data-testid="try-response" className="panel grid gap-2 p-5">
      <h2 className={HEADING}>Response · try {row.number}</h2>
      <p className="font-mono text-sm text-ink">
        <span className={httpTone(row.httpLabel)}>{row.httpLabel}</span> · {row.durationLabel}
      </p>
      {row.responseHeaders !== null && (
        <pre className={`${CODE} m-0 whitespace-pre-wrap`}>
          {row.responseHeaders.split('\n').map((line, i) => {
            const colon = line.indexOf(':');
            return colon < 0 ? (
              <span key={i} data-testid="response-header" className="block">
                {line}
              </span>
            ) : (
              <span key={i} data-testid="response-header" className="block">
                <span className="text-info">{line.slice(0, colon + 1)}</span>
                {line.slice(colon + 1)}
              </span>
            );
          })}
        </pre>
      )}
      {row.responseBody !== null && (
        <pre className={`${CODE} m-0 whitespace-pre-wrap`}>{row.responseBody}</pre>
      )}
      {row.responseHeaders === null && row.responseBody === null && (
        <p className="text-meta text-ink-muted">{row.note}</p>
      )}
    </section>
  );
}

// W11: one delivery. Its request and body, every try with its response, and Redeliver.
export function DeliveryPage() {
  const { id, deliveryId } = useParams();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [busy, setBusy] = useState(false);
  const [redeliverError, setRedeliverError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // "Copied" goes back to "Copy" after a couple of seconds.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (id === undefined || deliveryId === undefined) return;
    let current = true;
    webhooksApi
      .delivery(id, deliveryId)
      .then((view) => current && setLoad({ state: 'ready', view }))
      .catch((e: unknown) => {
        if (!current) return;
        if (e instanceof ApiError && e.status === 404) setLoad({ state: 'missing' });
        else
          setLoad({ state: 'failed', message: e instanceof Error ? e.message : 'Request failed' });
      });
    return () => {
      current = false;
    };
  }, [id, deliveryId]);

  const logPath = `/settings/webhooks/${encodeURIComponent(id ?? '')}/deliveries`;

  if (load.state === 'loading') return <p className="text-meta text-ink-muted">Loading…</p>;
  if (load.state === 'missing') {
    return (
      <div className="grid gap-2">
        <h1 className="page-title">Delivery not found.</h1>
        <Link to={logPath} className="text-signal-text font-semibold">
          Back to the delivery log
        </Link>
      </div>
    );
  }
  if (load.state === 'failed') {
    return (
      <p role="alert" className="text-danger">
        {load.message}
      </p>
    );
  }

  const { view } = load;
  const sent = view.status.kind !== 'skipped';
  const newestFirst = [...view.tries].reverse();

  const redeliver = () => {
    if (id === undefined || deliveryId === undefined) return;
    setBusy(true);
    setRedeliverError(null);
    webhooksApi.redeliver(id, deliveryId).then(
      (next) => {
        setLoad({ state: 'ready', view: next });
        setBusy(false);
      },
      () => {
        setRedeliverError("Couldn't redeliver. Try again.");
        setBusy(false);
      },
    );
  };

  const copy = () => {
    if (view.body === null) return;
    navigator.clipboard.writeText(view.body).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };

  return (
    <div className="grid gap-4">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1 text-sm text-ink-muted"
      >
        <Link
          to={view.webhook.isServer ? '/settings/server-webhooks' : '/settings/webhooks'}
          className="font-bold text-signal-text"
        >
          {view.webhook.isServer ? 'Server webhooks' : 'Webhooks'}
        </Link>
        <ChevronIcon size={14} />
        <Link
          to={`/settings/webhooks/${encodeURIComponent(view.webhook.id)}`}
          className="font-bold text-signal-text"
        >
          {view.webhook.name}
        </Link>
        <ChevronIcon size={14} />
        <Link to={logPath} className="font-bold text-signal-text">
          Deliveries
        </Link>
        <ChevronIcon size={14} />
        <span className="font-mono">{view.id}</span>
      </nav>

      <div className="flex flex-wrap items-center gap-3">
        <code className="rounded-panel border border-edge bg-panel px-2.5 py-1 font-mono text-sm">
          {view.event}
        </code>
        <h1 className="page-title">{view.recordingTitle}</h1>
        <StatusPill status={view.status} />
        {view.canRedeliver && (
          <button type="button" className="btn-ghost ml-auto" disabled={busy} onClick={redeliver}>
            Redeliver
          </button>
        )}
      </div>
      {redeliverError !== null && (
        <p role="alert" data-testid="redeliver-error" className="text-meta text-danger">
          {redeliverError}
        </p>
      )}

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-muted">
        <span>Event raised {view.raisedLabel}</span>
        <span>{view.triesLabel}</span>
        <span>Recording by {view.ownerName}</span>
        {view.recordingUrl !== null && (
          <a href={view.recordingUrl} className="font-bold text-signal-text">
            Open the recording
          </a>
        )}
      </p>

      {!sent ? (
        <p data-testid="nothing-sent" className="panel p-6 text-ink">
          Nothing was sent: this recording is kept out of webhooks.
        </p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[1fr_1fr]">
          <section className="panel grid gap-3 p-5">
            <h2 className={HEADING}>Request</h2>
            <p className="font-mono text-sm break-all text-ink">
              <span className="font-bold text-ok">{view.method}</span> {view.url}
            </p>
            <HeaderList headers={view.requestHeaders} />
            {view.body !== null && (
              <>
                <div className="flex items-center justify-between">
                  <h3 className={HEADING}>Body</h3>
                  <button
                    type="button"
                    className="text-sm font-bold text-signal-text"
                    onClick={copy}
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre
                  data-testid="request-body"
                  className={`${CODE} m-0 max-h-[32rem] overflow-y-auto`}
                >
                  {view.body}
                </pre>
              </>
            )}
          </section>

          <div className="grid gap-4">
            <section className="panel grid gap-2 p-5">
              <h2 className={HEADING}>Tries</h2>
              <ol className="m-0 grid list-none gap-2 p-0">
                {view.tries.map((t) => (
                  <li
                    key={t.number}
                    data-testid="try"
                    className="grid gap-0.5 border-t border-edge pt-2 first:border-t-0 first:pt-0"
                  >
                    <div className="flex justify-between gap-3">
                      <span className="text-ink">
                        <span
                          className={`mr-2 inline-flex size-6 items-center justify-center rounded-full border text-xs font-bold ${isSuccess(t.httpLabel) ? 'border-ok bg-ok text-panel' : 'border-danger text-danger'}`}
                        >
                          {t.number}
                        </span>
                        {t.timeLabel}
                      </span>
                      <span className="font-mono text-sm text-ink">
                        <span className={httpTone(t.httpLabel)}>{t.httpLabel}</span>{' '}
                        {t.durationLabel}
                      </span>
                    </div>
                    <span className="text-meta text-ink-muted">{t.note}</span>
                  </li>
                ))}
              </ol>
            </section>
            {newestFirst.map((t) => (
              <TryResponse key={t.number} row={t} />
            ))}
            {view.tries.length > 0 && (
              <p className="text-meta text-ink-muted">
                The first 4 KB of each response body is kept.
              </p>
            )}
            {view.canRedeliver && (
              <p className="rounded-panel bg-info-soft p-4 text-meta text-info">
                Redeliver sends the same body with the same webhook-id, and a new timestamp and
                signature. A receiver that already handled that id can safely ignore it.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
