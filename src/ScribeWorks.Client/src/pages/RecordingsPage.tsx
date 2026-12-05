import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getRecordings } from '../api/recordings';
import type { RecordingsPage as RecordingsData } from '../api/recordingsTypes';
import { formatClock } from './recording/formatClock';
import { EmptyRecordings } from './recordings/EmptyRecordings';
import { RecordingsTable } from './recordings/RecordingsTable';
import { RecordingsToolbar } from './recordings/RecordingsToolbar';

const DEBOUNCE_MS = 250;

export function RecordingsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const source = params.get('source') ?? '';
  const [search, setSearch] = useState(q);
  const [data, setData] = useState<RecordingsData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const update = useCallback(
    (next: { q?: string; source?: string }) => {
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

  // One request per screen, refetched when the URL's q or source changes.
  useEffect(() => {
    let current = true;
    getRecordings(q, source).then(
      (page) => current && setData(page),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [q, source, attempt]);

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
        Recordings{' '}
        <span className="text-meta font-normal text-ink-muted">
          {data.total} · {formatClock(data.totalDurationMs / 1000)}
        </span>
      </h1>
      <RecordingsToolbar
        search={search}
        onSearch={setSearch}
        sources={data.sources}
        source={source}
        onSource={(kind) => update({ source: kind })}
      />
      <RecordingsTable rows={data.rows} />
    </div>
  );
}
