import { useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { summaryApi } from '../../../api/summary';
import type { SummaryVersion } from '../../../api/summaryTypes';
import { summaryTestIds } from './testIds';
import type { CardProps, SummaryMode } from './types';

// Every regenerate and every saved edit is a version. Restore makes one current (D4).
export function HistoryPanel({
  onCard,
  recordingId,
  onMode,
}: CardProps & { recordingId: string; onMode: (mode: SummaryMode) => void }) {
  const [versions, setVersions] = useState<SummaryVersion[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    summaryApi
      .versions(recordingId)
      .then((result) => live && setVersions(result.versions))
      .catch(
        (error: unknown) =>
          live && setProblem(error instanceof ApiError ? error.message : 'Something went wrong.'),
      );
    return () => {
      live = false;
    };
  }, [recordingId]);

  async function restore(number: number) {
    setBusy(true);
    setProblem(null);
    try {
      onCard(await summaryApi.restore(recordingId, number));
      onMode('view');
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid={summaryTestIds.historyPanel} className="grid gap-3 p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold">History{versions !== null ? ` · ${versions.length}` : ''}</h3>
        <button type="button" className="btn-ghost" onClick={() => onMode('view')}>
          Close
        </button>
      </div>
      {versions === null && problem === null && <p className="text-meta">Loading…</p>}
      <ul className="grid gap-2">
        {versions?.map((version) => (
          <li key={version.number} className="grid gap-1 rounded-lg border border-edge p-3">
            <div className="flex flex-wrap items-center gap-2">
              <strong>v{version.number}</strong>
              <span>{version.label}</span>
              <span className="text-meta text-ink-muted">{version.byLabel}</span>
              {version.isCurrent ? (
                <span className="text-meta font-bold">Current</span>
              ) : (
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={busy}
                  aria-label={`Restore version ${version.number}`}
                  onClick={() => void restore(version.number)}
                >
                  Restore
                </button>
              )}
              <span className="text-meta text-ink-dim">{version.madeLabel}</span>
            </div>
            <p className="text-meta whitespace-pre-line text-ink-muted">
              {version.previewMarkdown}
            </p>
          </li>
        ))}
      </ul>
      <p className="text-meta text-ink-muted">
        Restore makes that version current. Nothing is deleted.
      </p>
      {problem !== null && (
        <p role="alert" className="text-meta text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
