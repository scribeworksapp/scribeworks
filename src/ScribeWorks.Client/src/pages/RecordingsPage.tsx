import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getRecordings } from '../api/recordings';
import type {
  OwnerFilter,
  RecordingsPage as RecordingsData,
  SummaryFilter,
} from '../api/recordingsTypes';
import { useLiveEvent, useReReadOnLive } from '../realtime/hooks';
import { formatClock } from './recording/formatClock';
import { EmptyRecordings } from './recordings/EmptyRecordings';
import { RecordingsTable } from './recordings/RecordingsTable';
import { RecordingsToolbar } from './recordings/RecordingsToolbar';

const DEBOUNCE_MS = 250;

function toSummaryFilter(value: string | null): SummaryFilter {
  return value === 'has' || value === 'none' || value === 'failed' ? value : '';
}

export function RecordingsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const source = params.get('source') ?? '';
  const summary = toSummaryFilter(params.get('summary'));
  const ownerParam = params.get('owner');
  const owner: OwnerFilter = ownerParam === 'others' || ownerParam === 'all' ? ownerParam : 'mine';
  const [ownerName, setOwnerName] = useState('');
  const [search, setSearch] = useState(q);
  const [data, setData] = useState<RecordingsData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [reRead, setReRead] = useState(0);
  const reReadNow = () => setReRead((n) => n + 1);

  // A recording added, changed or deleted anywhere, or a connection that comes back, re-reads the current query.
  useLiveEvent((e) => {
    if (e.type === 'recordingChanged' || e.type === 'recordingDeleted') reReadNow();
  });
  useReReadOnLive(reReadNow);

  const update = useCallback(
    (next: { q?: string; source?: string; owner?: string; summary?: string }) => {
      setFailed(false);
      setParams(
        (current) => {
          const merged = new URLSearchParams(current);
          for (const [key, value] of Object.entries(next)) {
            if (value) merged.set(key, value);
            else merged.delete(key);
          }
          return merged;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // The search box is debounced into the URL.
  useEffect(() => {
    if (search === q) return;
    const timer = setTimeout(() => update({ q: search }), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search, q, update]);

  // One request per screen, refetched when the URL's q, source, owner or summary changes or a live change arrives.
  // Latest wins: the cleanup marks an older request stale, so its late answer never overwrites a newer one.
  // A failed re-read of the query already shown keeps its rows (the next change or reconnect reads again); a failed
  // read of a new query or a first load says so.
  const shownQuery = useRef<string | null>(null);
  useEffect(() => {
    let current = true;
    const query = `${q}&${source}&${owner}&${summary}`;
    getRecordings(q, source, owner === 'mine' ? undefined : owner, summary).then(
      (page) => {
        if (!current) return;
        shownQuery.current = query;
        setData(page);
        setFailed(false);
      },
      () => current && shownQuery.current !== query && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [q, source, owner, summary, attempt, reRead]);

  // The Owner: anyone choice is dropped when the rows now loaded no longer include that owner.
  const owners = [...new Set((data?.rows ?? []).map((r) => r.ownerName))].sort();
  const ownerGone = ownerName !== '' && data !== null && !owners.includes(ownerName);
  if (ownerGone) setOwnerName('');

  const retry = () => {
    setFailed(false);
    setAttempt(attempt + 1);
  };

  if (failed) {
    return (
      <div role="alert" className="panel p-6">
        <p className="text-ink">Recordings could not be loaded.</p>
        <button type="button" className="btn-ghost mt-3" onClick={retry}>
          Retry
        </button>
      </div>
    );
  }
  if (!data) return <h1 className="page-title">Recordings</h1>;
  // C4: isEmpty means the caller has nothing at all, own or shared.
  if (data.isEmpty) return <EmptyRecordings />;

  const shown =
    owner !== 'mine' && ownerName && !ownerGone
      ? data.rows.filter((r) => r.ownerName === ownerName)
      : data.rows;
  // An empty category (by the counts) is told apart from a search or source that matches nothing.
  const categoryCount = {
    mine: data.counts.mine,
    others: data.counts.sharedWithMe,
    all: data.counts.all,
  }[owner];
  const emptyMessage =
    categoryCount > 0
      ? 'No recordings match.'
      : owner === 'others'
        ? 'Nothing has been shared with you yet.'
        : 'You have no recordings of your own yet.';

  return (
    <div className="space-y-4">
      <h1 className="page-title">
        Recordings{' '}
        <span className="text-meta font-normal text-ink-muted">
          {owner === 'others' ? 'Shared with me · ' : owner === 'all' ? 'All · ' : ''}
          {data.total} · {formatClock(data.totalDurationMs / 1000)}
        </span>
      </h1>
      <RecordingsToolbar
        search={search}
        onSearch={setSearch}
        sources={data.sources}
        source={source}
        onSource={(kind) => update({ source: kind })}
        summary={summary}
        onSummary={(value) => update({ summary: value })}
        owner={owner}
        counts={data.counts}
        onOwner={(next) => update({ owner: next === 'mine' ? '' : next })}
        owners={owners}
        ownerName={ownerGone ? '' : ownerName}
        onOwnerName={setOwnerName}
      />
      <RecordingsTable rows={shown} showOwner={owner !== 'mine'} emptyMessage={emptyMessage} />
    </div>
  );
}
