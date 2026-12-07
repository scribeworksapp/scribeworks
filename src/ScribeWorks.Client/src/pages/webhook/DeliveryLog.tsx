import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { webhooksApi } from '../../api/webhooks';
import type { DeliveriesPage, DeliveryFilter, DeliveryRow } from '../../api/webhooksTypes';
import { httpTone } from './httpTone';
import { StatusPill } from './StatusPill';

type Props = { webhookId: string; recordingId: string | null; reloadKey?: number };

const TABS: { filter: DeliveryFilter; label: string }[] = [
  { filter: 'all', label: 'All' },
  { filter: 'failed', label: 'Failed' },
  { filter: 'retrying', label: 'Retrying' },
  { filter: 'skipped', label: 'Skipped' },
];
const HEAD = 'px-3 py-2.5 text-left font-bold whitespace-nowrap';
const CELL = 'px-3 py-2.5 whitespace-nowrap';

// The Deliveries tab of a webhook (W10, S9, S14): banner, filters, the table, Redeliver, Retry now and Load more.
export function DeliveryLog({ webhookId, recordingId, reloadKey = 0 }: Props) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<DeliveryFilter>('all');
  const [event, setEvent] = useState('');
  const [recording, setRecording] = useState(recordingId);
  const [page, setPage] = useState<DeliveriesPage | null>(null);
  const [rows, setRows] = useState<DeliveryRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const latest = useRef(0);
  const sending = useRef(new Set<string>());
  const mounted = useRef(true);
  const retrying = useRef(false);
  const [turningOn, setTurningOn] = useState(false);

  // Loads from the top, or the page after `after`, and drops an answer a newer request has overtaken.
  const load = useCallback(
    (after?: string) => {
      const ticket = ++latest.current;
      return webhooksApi
        .deliveries(webhookId, { filter, event, recording: recording ?? undefined, after })
        .then(
          (view) => {
            if (!mounted.current || ticket !== latest.current) return;
            setError(null);
            setPage(view);
            setRows((shown) => (after ? [...shown, ...view.rows] : view.rows));
          },
          () => {
            if (mounted.current && ticket === latest.current)
              setError("Couldn't load deliveries. Try again.");
          },
        );
    },
    [webhookId, filter, event, recording],
  );

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load, reloadKey]);

  const redeliver = (id: string) => {
    if (sending.current.has(id)) return;
    sending.current.add(id);
    setRowErrors((errors) => ({ ...errors, [id]: '' }));
    webhooksApi
      .redeliver(webhookId, id)
      .then(
        () => load(),
        () => setRowErrors((errors) => ({ ...errors, [id]: "Couldn't redeliver. Try again." })),
      )
      .finally(() => sending.current.delete(id));
  };

  const retryNow = () => {
    if (retrying.current) return;
    retrying.current = true;
    setActionError(null);
    webhooksApi
      .retryNow(webhookId)
      .then(
        () => load(),
        () => setActionError("Couldn't retry now. Try again."),
      )
      .finally(() => {
        retrying.current = false;
      });
  };

  const turnOn = async () => {
    if (turningOn) return;
    setTurningOn(true);
    setActionError(null);
    try {
      await webhooksApi.turnOn(webhookId);
      await load();
    } catch {
      if (mounted.current) setActionError("Couldn't turn it on. Try again.");
    }
    if (mounted.current) setTurningOn(false);
  };

  if (page === null)
    return error === null ? (
      <p className="text-meta text-ink-muted">Loading deliveries…</p>
    ) : (
      <div className="grid justify-items-start gap-3">
        <p role="alert" data-testid="log-error" className="text-meta text-danger">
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

  const idPath = encodeURIComponent(webhookId);
  return (
    <div className="grid gap-4">
      {error !== null && (
        <div className="flex items-center gap-3">
          <p role="alert" data-testid="log-error" className="text-meta text-danger">
            {error}
          </p>
          <button type="button" className="btn-ghost" onClick={() => load()}>
            Retry
          </button>
        </div>
      )}
      {page.banner !== null && (
        <div
          data-testid="log-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-wait bg-wait-soft p-4"
        >
          <div className="grid gap-0.5">
            <p className="font-bold text-wait">{page.banner.title}</p>
            <p className="text-meta text-ink">{page.banner.text}</p>
            {actionError !== null && (
              <p role="alert" className="text-meta text-danger">
                {actionError}
              </p>
            )}
          </div>
          {page.banner.canTurnOn && (
            <button
              type="button"
              className="btn-ghost"
              disabled={turningOn}
              onClick={() => void turnOn()}
            >
              Turn on
            </button>
          )}
          {page.banner.canRetryNow && (
            <button type="button" className="btn-ghost" onClick={retryNow}>
              Retry now
            </button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Show"
            className="flex overflow-hidden rounded-panel border border-edge-strong"
          >
            {TABS.map((tab) => (
              <button
                key={tab.filter}
                type="button"
                aria-pressed={filter === tab.filter}
                className={`px-3 py-1.5 text-meta font-bold ${filter === tab.filter ? 'bg-ink text-panel' : 'text-ink-muted'}`}
                onClick={() => setFilter(tab.filter)}
              >
                {tab.label} <span className="font-normal">{page.counts[tab.filter]}</span>
              </button>
            ))}
          </div>
          <select
            aria-label="Event"
            className="field"
            value={event}
            onChange={(e) => setEvent(e.target.value)}
          >
            <option value="">All events</option>
            {page.events.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>
        <p className="text-meta text-ink-muted">{page.retentionLabel}</p>
      </div>
      {recording !== null && (
        <p data-testid="log-narrowed" className="text-meta text-ink-muted">
          Showing deliveries for one recording.{' '}
          <button
            type="button"
            className="font-bold text-signal-text"
            onClick={() => setRecording(null)}
          >
            Show all deliveries
          </button>
        </p>
      )}
      {rows.length === 0 ? (
        <p data-testid="log-empty" className="text-meta text-ink-muted">
          No deliveries yet. They appear here as events are sent.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-panel border border-edge">
          <table className="w-full border-collapse text-meta">
            <thead>
              <tr className="bg-ground text-xs tracking-wider text-ink-muted uppercase">
                <th scope="col" className={HEAD}>
                  Time
                </th>
                <th scope="col" className={HEAD}>
                  Event
                </th>
                <th scope="col" className={HEAD}>
                  Recording
                </th>
                <th scope="col" className={`${HEAD} text-right`}>
                  HTTP
                </th>
                <th scope="col" className={`${HEAD} text-right`}>
                  Duration
                </th>
                <th scope="col" className={`${HEAD} text-right`}>
                  Tries
                </th>
                <th scope="col" className={HEAD}>
                  Status
                </th>
                <th scope="col" className="px-3 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  data-testid="delivery"
                  className="cursor-pointer border-t border-edge hover:bg-ground"
                  onClick={(e) => {
                    if ((e.target as Element).closest('a, button')) return;
                    navigate(
                      `/settings/webhooks/${idPath}/deliveries/${encodeURIComponent(row.id)}`,
                    );
                  }}
                >
                  <td className={CELL}>
                    <Link
                      to={`/settings/webhooks/${idPath}/deliveries/${encodeURIComponent(row.id)}`}
                      className="text-ink"
                    >
                      {row.timeLabel}
                    </Link>
                  </td>
                  <td className={CELL}>
                    <code className="rounded-md border border-edge bg-ground px-2 py-0.5 font-mono text-xs text-ink">
                      {row.event}
                    </code>
                  </td>
                  <td className={`${CELL} font-bold text-ink`}>{row.recordingTitle}</td>
                  <td className={`${CELL} text-right font-mono ${httpTone(row.httpLabel)}`}>
                    {row.httpLabel}
                  </td>
                  <td className={`${CELL} text-right font-mono text-ink`}>{row.durationLabel}</td>
                  <td className={`${CELL} text-right text-ink`}>{row.triesLabel}</td>
                  <td className={CELL}>
                    <StatusPill status={row.status} />
                  </td>
                  <td className={`${CELL} text-right`}>
                    {row.canRedeliver && (
                      <button
                        type="button"
                        aria-label={`Redeliver ${row.event} at ${row.timeLabel}`}
                        className={
                          row.status.kind === 'failed'
                            ? 'btn-ghost'
                            : 'font-bold text-ink underline underline-offset-2'
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          redeliver(row.id);
                        }}
                      >
                        Redeliver
                      </button>
                    )}
                    {rowErrors[row.id] && (
                      <p role="alert" className="text-xs text-danger">
                        {rowErrors[row.id]}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-meta text-ink-muted">{page.shownLabel}</p>
        {page.next !== null && (
          <button type="button" className="btn-ghost" onClick={() => load(page.next ?? undefined)}>
            Load more
          </button>
        )}
      </div>
    </div>
  );
}
