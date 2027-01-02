import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getRecordings } from '../api/recordings';
import type {
  OwnerFilter,
  RecordingsPage as RecordingsData,
  SummaryFilter,
} from '../api/recordingsTypes';
import { useTags } from '../components/tags/useTags';
import { track } from '../findings/track';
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
  const tag = params.get('tag') ?? '';
  const ownerParam = params.get('owner');
  const owner: OwnerFilter = ownerParam === 'others' || ownerParam === 'all' ? ownerParam : 'mine';
  const { page: tagsPage } = useTags();
  const tagRows = tagsPage?.rows ?? [];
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
    (next: { q?: string; source?: string; owner?: string; summary?: string; tag?: string }) => {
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

  // Once for each search, however many times its words change before the box is emptied. Never the words.
  const searching = q !== '';
  useEffect(() => {
    if (searching) track('recordings.searched');
  }, [searching]);

  // An old link with a tag that is gone: once the tag list is read, the id leaves the address and the list is read again.
  const tagGone = tagsPage !== null && tag !== '' && !tagRows.some((t) => t.id === tag);
  useEffect(() => {
    if (!tagGone) return;
    setParams(
      (current) => {
        const merged = new URLSearchParams(current);
        merged.delete('tag');
        return merged;
      },
      { replace: true },
    );
  }, [tagGone, setParams]);

  // Shared with me has no tags: no tag is sent, and the address keeps it for going back to Mine.
  const tagSent = owner === 'others' ? '' : tag;

  // One request per screen, refetched when the URL's q, source, owner, summary or tag changes or a live change arrives.
  // Latest wins: the cleanup marks an older request stale, so its late answer never overwrites a newer one.
  // A failed re-read of the query already shown keeps its rows (the next change or reconnect reads again); a failed
  // read of a new query or a first load says so.
  const shownQuery = useRef<string | null>(null);
  useEffect(() => {
    let current = true;
    const query = `${q}&${source}&${owner}&${summary}&${tagSent}`;
    getRecordings(q, source, owner === 'mine' ? undefined : owner, summary, tagSent).then(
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
  }, [q, source, owner, summary, tagSent, attempt, reRead]);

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

  const showTags = owner !== 'others' && tagRows.length > 0;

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
        tags={showTags ? tagRows : null}
        tag={tag}
        onTag={(id) => update({ tag: id })}
      />
      <RecordingsTable
        rows={shown}
        showOwner={owner !== 'mine'}
        emptyMessage={emptyMessage}
        showTags={showTags}
        activeTag={tag}
        onTag={(id) => update({ tag: id })}
      />
    </div>
  );
}
