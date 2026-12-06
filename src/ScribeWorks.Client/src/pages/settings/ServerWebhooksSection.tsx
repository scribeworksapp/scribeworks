import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { webhooksApi } from '../../api/webhooks';
import type { ServerWebhooksPage } from '../../api/webhooksTypes';
import { PlusIcon, ServerIcon, WarnIcon } from '../../components/icons';
import { EventChips } from '../webhook/EventChips';
import { LastDelivery } from '../webhook/LastDelivery';
import { StatusPill } from '../webhook/StatusPill';

// Settings > Server webhooks (W7): every server webhook, a banner with Turn on for each one that was turned off, and the
// link to add another. Admins only; anyone else is told so.
export function ServerWebhooksSection() {
  const [page, setPage] = useState<ServerWebhooksPage | null>(null);
  const [failure, setFailure] = useState<'forbidden' | 'other' | null>(null);
  const [turningOn, setTurningOn] = useState<string | null>(null);
  const [turnOnError, setTurnOnError] = useState<{ id: string; text: string } | null>(null);

  const mounted = useRef(true);
  const load = useCallback(
    () =>
      webhooksApi.serverList().then(
        (view) => {
          if (mounted.current) setPage(view);
        },
        (error: unknown) => {
          if (mounted.current)
            setFailure(error instanceof ApiError && error.status === 403 ? 'forbidden' : 'other');
        },
      ),
    [],
  );

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const turnOn = async (id: string) => {
    setTurningOn(id);
    setTurnOnError(null);
    try {
      await webhooksApi.turnOn(id);
      await load();
    } catch {
      if (mounted.current) setTurnOnError({ id, text: "Couldn't turn it on. Try again." });
    }
    if (mounted.current) setTurningOn(null);
  };

  if (failure === 'forbidden')
    return (
      <p role="alert" data-testid="server-webhooks-forbidden" className="text-meta text-ink-muted">
        Only admins can see server webhooks.
      </p>
    );
  if (failure === 'other')
    return (
      <p role="alert" data-testid="server-webhooks-error" className="text-meta text-danger">
        Couldn&apos;t load server webhooks. Try again.
      </p>
    );
  if (page === null) return <p className="text-meta text-ink-muted">Loading server webhooks…</p>;

  return (
    <div className="grid gap-4">
      <div className="flex items-start gap-4 rounded-panel border-2 border-ink bg-panel p-5">
        <span className="grid size-[2.125rem] shrink-0 place-items-center rounded-panel bg-ink text-panel">
          <ServerIcon size={18} />
        </span>
        <div className="grid gap-0.5">
          <p className="text-xl font-bold text-ink">Every recording on this server</p>
          <p className="text-sm text-ink">
            These webhooks get events for all {page.peopleLabel}&apos;s recordings, not only yours.
            Everyone sees their names and where they go in their own Settings › Webhooks.
          </p>
        </div>
      </div>
      {page.turnedOff.map((note) => (
        <div
          key={note.webhookId}
          data-testid="turned-off-banner"
          className="grid gap-2 rounded-panel bg-danger-soft p-4"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="mt-1 text-danger">
                <WarnIcon size={18} />
              </span>
              <div>
                <h3 className="text-base font-bold text-danger">{note.title}</h3>
                <p className="text-sm text-danger">{note.text}</p>
              </div>
            </div>
            <button
              type="button"
              className="btn-ghost border-danger bg-panel text-danger hover:border-danger hover:text-danger"
              disabled={turningOn === note.webhookId}
              onClick={() => void turnOn(note.webhookId)}
            >
              Turn on
            </button>
          </div>
          {turnOnError?.id === note.webhookId && (
            <p role="alert" className="text-meta text-danger">
              {turnOnError.text}
            </p>
          )}
        </div>
      ))}
      <section aria-labelledby="server-webhooks-title" className="panel grid gap-3 p-5">
        <div className="flex items-center justify-between gap-4">
          <h2 id="server-webhooks-title" className="text-xl font-bold text-ink">
            Server webhooks
          </h2>
          <Link to="/settings/webhooks/new?scope=server" className="btn-signal text-sm">
            <PlusIcon size={16} />
            Add server webhook
          </Link>
        </div>
        <div className="overflow-hidden rounded-panel border border-edge">
          <table className="w-full border-collapse text-sm leading-snug">
            <thead>
              <tr className="bg-ground text-left text-xs font-bold tracking-wider text-ink-muted uppercase">
                {['Name', 'URL', 'Events', 'Content', 'Status', 'Last delivery'].map((name) => (
                  <th key={name} scope="col" className="px-3 py-2.5 font-bold">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => (
                <tr key={row.id} data-testid="server-webhook" className="border-t border-edge">
                  <td className="px-3 py-2 align-middle font-bold text-ink">
                    <Link to={`/settings/webhooks/${encodeURIComponent(row.id)}`}>{row.name}</Link>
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
                  <td className="px-3 py-2 align-middle text-ink">{row.contentLabel}</td>
                  <td className="px-3 py-2 align-middle">
                    <StatusPill status={row.status} />
                  </td>
                  <td className="px-3 py-2 align-middle text-ink">
                    {row.lastDeliveryLabel === null ? (
                      '—'
                    ) : (
                      <LastDelivery label={row.lastDeliveryLabel} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-ink-muted">
          Only admins can add server webhooks. A server webhook may point at an address on your own
          network, such as <code className="font-mono">10.0.4.12</code>; a personal one can&apos;t.
        </p>
      </section>
    </div>
  );
}
