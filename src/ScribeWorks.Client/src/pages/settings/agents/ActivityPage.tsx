import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { agentsApi } from '../../../api/agents';
import type { ActivityPage as ActivityData, ActivityResult } from '../../../api/agentsTypes';
import { ChevronIcon } from '../../../components/icons';

const TONES: Record<ActivityResult, string> = {
  ok: 'bg-ok-soft text-ok',
  notAllowed: 'bg-danger-soft text-danger',
  notFound: 'bg-wait-soft text-wait',
  failed: 'bg-danger-soft text-danger',
};
const TH =
  'bg-ground px-3 py-2 text-left text-xs font-semibold uppercase tracking-[0.04em] text-ink-faint';
const TD = 'border-t border-edge px-3 py-2 text-ink-dim whitespace-nowrap';

function chipClass(active: boolean): string {
  return `inline-flex items-center whitespace-nowrap border-r border-edge px-[11px] py-1.5 text-[12.5px] font-semibold last:border-r-0 ${
    active ? 'bg-ink text-ground' : 'text-ink-muted hover:text-ink'
  }`;
}

// W9: the calls agents made as the person, newest first. The chosen agent lives in the address (?agent=<id>), so
// the Activity link on a connected agent opens it filtered. Load more reads the next page by its cursor and appends.
export function ActivityPage() {
  const [params, setParams] = useSearchParams();
  const agent = params.get('agent') ?? '';
  const [data, setData] = useState<ActivityData | null>(null);
  // The agent filter the rows in `data` were read for. Rows are shown only while it matches the chosen one.
  const [loadedFor, setLoadedFor] = useState('');
  const chosen = useRef(agent);
  const [failed, setFailed] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // A new filter starts clean: the old filter's "Couldn't load more" and its load in flight don't carry over.
  const [seenAgent, setSeenAgent] = useState(agent);
  if (seenAgent !== agent) {
    setSeenAgent(agent);
    setMoreFailed(false);
    setLoadingMore(false);
  }

  // Latest wins: a late answer for an agent no longer chosen is dropped.
  useEffect(() => {
    let current = true;
    chosen.current = agent;
    agentsApi.activity(agent || undefined).then(
      (page) => {
        if (!current) return;
        setData(page);
        setLoadedFor(agent);
        setFailed(false);
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [agent]);

  const loadMore = () => {
    if (!data?.nextCursor) return;
    const asked = agent;
    setLoadingMore(true);
    setMoreFailed(false);
    agentsApi.activity(agent || undefined, data.nextCursor).then(
      (page) => {
        // The filter changed while this was in flight: the rows belong to another list.
        if (chosen.current !== asked) return;
        setData((prev) =>
          prev
            ? { ...prev, rows: [...prev.rows, ...page.rows], nextCursor: page.nextCursor }
            : page,
        );
        setLoadingMore(false);
      },
      () => {
        if (chosen.current !== asked) return;
        setMoreFailed(true);
        setLoadingMore(false);
      },
    );
  };

  const choose = (id: string) => setParams(id ? { agent: id } : {}, { replace: true });

  return (
    <div className="grid gap-4">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm text-ink-muted">
        <Link to="/settings/agents" className="font-bold text-signal-text">
          Agents
        </Link>
        <ChevronIcon size={14} />
        <span>Activity</span>
      </nav>
      <h1 className="page-title">Agent activity</h1>
      {failed && (
        <p role="alert" className="text-meta text-danger">
          Couldn't load activity. Try again.
        </p>
      )}
      {data && (
        <>
          <div
            role="group"
            aria-label="Agent"
            className="inline-flex w-fit overflow-hidden rounded-[9px] border border-edge-strong bg-panel"
          >
            <button
              type="button"
              aria-pressed={agent === ''}
              className={chipClass(agent === '')}
              onClick={() => choose('')}
            >
              All
            </button>
            {data.agents.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-pressed={agent === a.id}
                className={chipClass(agent === a.id)}
                onClick={() => choose(a.id)}
              >
                {a.name}
              </button>
            ))}
          </div>
          {loadedFor !== agent ? (
            <p role="status" className="text-meta text-ink-muted">
              Loading…
            </p>
          ) : data.rows.length === 0 ? (
            <p data-testid="no-activity" className="text-meta text-ink-muted">
              No activity yet.
            </p>
          ) : (
            <div className="overflow-hidden rounded-[10px] border border-edge bg-panel">
              <table className="w-full border-collapse text-meta">
                <thead>
                  <tr>
                    <th className={TH}>When</th>
                    <th className={TH}>Agent</th>
                    <th className={TH}>Tool</th>
                    <th className={TH}>On</th>
                    <th className={TH}>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.id} data-testid="activity-row">
                      <td className={`${TD} font-mono`}>{row.whenLabel}</td>
                      <td className={TD}>{row.agentName}</td>
                      <td className={`${TD} font-mono`}>{row.tool}</td>
                      <td className={`${TD} max-w-[420px] truncate`}>
                        {row.recordingUrl ? (
                          <Link
                            to={row.recordingUrl}
                            className="font-semibold text-ink hover:underline"
                          >
                            {row.onLabel}
                          </Link>
                        ) : (
                          row.onLabel
                        )}
                      </td>
                      <td className={TD}>
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[0.8125rem] font-bold ${TONES[row.result]}`}
                        >
                          {row.resultLabel}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex items-center justify-between text-meta text-ink-muted">
            <span>Kept for 30 days</span>
            {loadedFor === agent && data.nextCursor !== null && (
              <span className="inline-flex items-center gap-3">
                {moreFailed && (
                  <span role="alert" className="text-danger">
                    Couldn't load more.
                  </span>
                )}
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={loadingMore}
                  onClick={loadMore}
                >
                  Load more
                </button>
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
