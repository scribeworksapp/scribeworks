import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { webhooksApi } from '../../api/webhooks';
import type { WebhooksPage } from '../../api/webhooksTypes';
import { PersonIcon, PlusIcon } from '../../components/icons';
import { EventChips } from '../webhook/EventChips';
import { LastDelivery } from '../webhook/LastDelivery';
import { StatusPill } from '../webhook/StatusPill';

const HEAD = 'px-3 py-2.5 text-left font-bold';

// Settings > Webhooks (W6, S12): the caller's own webhooks, and the server webhooks that also get their recordings.
export function WebhooksSection() {
  const [page, setPage] = useState<WebhooksPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  const load = useCallback(() => {
    webhooksApi.list().then(
      (view) => {
        if (mounted.current) setPage(view);
      },
      () => {
        if (mounted.current) setError("Couldn't load webhooks. Try again.");
      },
    );
  }, []);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  if (page === null)
    return error === null ? (
      <p className="text-sm text-ink-muted">Loading webhooks…</p>
    ) : (
      <div className="grid justify-items-start gap-3">
        <p role="alert" data-testid="webhooks-error" className="text-meta text-danger">
          {error}
        </p>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => {
            setError(null);
            load();
          }}
        >
          Retry
        </button>
      </div>
    );

  return (
    <div className="grid gap-4">
      <section className="panel flex items-start gap-4 p-5">
        <span className="grid size-[2.125rem] shrink-0 place-items-center rounded-panel border border-edge-strong bg-ground text-ink-muted">
          <PersonIcon size={18} />
        </span>
        <div className="grid gap-0.5">
          <h2 className="text-xl font-bold text-ink">Your recordings</h2>
          <p className="text-sm text-ink">
            These webhooks get events for recordings you uploaded. Nobody else&apos;s.
          </p>
        </div>
      </section>

      <section aria-labelledby="webhooks-title" className="panel grid gap-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="webhooks-title" className="text-xl font-bold text-ink">
            Webhooks
          </h2>
          <Link to="/settings/webhooks/new" className="btn-signal text-sm">
            <PlusIcon size={16} />
            Add webhook
          </Link>
        </div>
        <p className="text-sm text-ink-muted">
          Send events about your recordings to a URL: Zapier, n8n, Slack, Notion or your own code.
          Every delivery is signed with the webhook&apos;s secret.{' '}
          <Link to="/settings/webhooks/verify" className="font-bold text-signal-text">
            How to check a signature
          </Link>
        </p>
        {page.rows.length === 0 ? (
          <div data-testid="webhooks-empty" className="grid gap-1">
            <p className="font-bold text-ink">No webhooks yet</p>
            <p className="text-sm text-ink-muted">
              Send events about your recordings to Zapier, n8n, Slack or your own code.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-hidden rounded-panel border border-edge">
              <table className="w-full border-collapse text-sm leading-snug">
                <thead>
                  <tr className="bg-ground text-xs tracking-wider text-ink-muted uppercase">
                    <th scope="col" className={HEAD}>
                      Name
                    </th>
                    <th scope="col" className={HEAD}>
                      URL
                    </th>
                    <th scope="col" className={HEAD}>
                      Events
                    </th>
                    <th scope="col" className={HEAD}>
                      Status
                    </th>
                    <th scope="col" className={HEAD}>
                      Last delivery
                    </th>
                    <th scope="col" className="px-3 py-2.5">
                      <span className="sr-only">Deliveries</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((row) => (
                    <tr key={row.id} data-testid="webhook" className="border-t border-edge">
                      <td className="px-3 py-2 align-middle font-bold text-ink">
                        <Link to={`/settings/webhooks/${encodeURIComponent(row.id)}`}>
                          {row.name}
                        </Link>
                      </td>
                      <td
                        title={row.urlLabel}
                        className="max-w-[15rem] truncate px-3 py-2 align-middle font-mono text-ink-muted"
                      >
                        {row.urlLabel}
                      </td>
                      <td className="px-3 py-2 align-middle text-ink">
                        <EventChips label={row.eventsLabel} />
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <StatusPill status={row.status} />
                      </td>
                      <td className="px-3 py-2 align-middle text-ink">
                        {row.lastDeliveryLabel === null ? (
                          'No deliveries yet'
                        ) : (
                          <LastDelivery label={row.lastDeliveryLabel} />
                        )}
                      </td>
                      <td className="px-3 py-2 align-middle text-right">
                        <Link
                          to={`/settings/webhooks/${encodeURIComponent(row.id)}/deliveries`}
                          aria-label={`Deliveries for ${row.name}`}
                          className="font-bold text-ink underline"
                        >
                          Deliveries
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {page.serverWebhooks.length > 0 && (
        <section aria-labelledby="server-webhooks-note" className="panel grid gap-3 p-5">
          <h2 id="server-webhooks-note" className="text-xl font-bold text-ink">
            This server also sends your recordings to
          </h2>
          <p className="text-sm text-ink-muted">
            An admin set these up for every recording on {page.serverName}. To keep one recording
            out of all webhooks, turn off &quot;Send to webhooks&quot; on its page.
          </p>
          <div className="overflow-hidden rounded-panel border border-edge">
            <table className="w-full border-collapse text-sm leading-snug">
              <thead>
                <tr className="bg-ground text-xs tracking-wider text-ink-muted uppercase">
                  <th scope="col" className={HEAD}>
                    Name
                  </th>
                  <th scope="col" className={HEAD}>
                    Goes to
                  </th>
                  <th scope="col" className={HEAD}>
                    Events
                  </th>
                  <th scope="col" className={HEAD}>
                    Content
                  </th>
                  <th scope="col" className={HEAD}>
                    Set up by
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.serverWebhooks.map((note) => (
                  <tr
                    key={`${note.name}/${note.host}`}
                    data-testid="server-webhook"
                    className="border-t border-edge"
                  >
                    <td className="px-3 py-2 align-middle font-bold text-ink">{note.name}</td>
                    <td className="px-3 py-2 align-middle font-mono text-ink-muted">{note.host}</td>
                    <td className="px-3 py-2 align-middle text-ink">
                      <EventChips label={note.eventsLabel} />
                    </td>
                    <td className="px-3 py-2 align-middle text-ink">{note.contentLabel}</td>
                    <td className="px-3 py-2 align-middle text-ink">{note.addedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
