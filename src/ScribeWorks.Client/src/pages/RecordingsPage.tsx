import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getRecordings } from '../api/recordings';
import type { RecordingsPage as RecordingsData, SummaryFilter } from '../api/recordingsTypes';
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
  const [search, setSearch] = useState(q);
  const [data, setData] = useState<RecordingsData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const update = useCallback(
    (next: { q?: string; source?: string; summary?: string }) => {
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

  // One request per screen, refetched when the URL's q, source or summary changes.
  useEffect(() => {
    let current = true;
    getRecordings(q, source, summary).then(
      (page) => current && setData(page),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [q, source, summary, attempt]);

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
  if (data.isEmpty) return <EmptyRecordings />;

  return (
    <div className="space-y-4">
      <h1 className="page-title">
        Recordings <span className="text-meta font-normal text-ink-muted">{data.total}</span>
      </h1>
      <RecordingsToolbar
        search={search}
        onSearch={setSearch}
        sources={data.sources}
        source={source}
        onSource={(kind) => update({ source: kind })}
        summary={summary}
        onSummary={(value) => update({ summary: value })}
      />
      <RecordingsTable rows={data.rows} />
    </div>
  );
}
