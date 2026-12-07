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
  const [hovered, setHovered] = useState<number | null>(null);
  const preview = versions?.find((version) => version.number === hovered);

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
      <ul className="divide-y divide-edge rounded-lg border border-edge">
        {versions?.map((version) => (
          <li
            key={version.number}
            className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-2 px-3 py-2 hover:bg-signal-soft focus-within:bg-signal-soft"
            onMouseEnter={() => setHovered(version.number)}
            tabIndex={0}
            onFocus={() => setHovered(version.number)}
          >
            <span className="text-meta font-bold text-ink-muted">v{version.number}</span>
            <span className="grid">
              <strong>{version.label}</strong>
              <span className="text-meta text-ink-muted">
                {version.madeLabel}
                {version.byLabel !== '' && ` · ${version.byLabel}`}
              </span>
            </span>
            {version.isCurrent ? (
              <span className="rounded-full bg-ok-soft px-2 py-0.5 text-meta font-bold text-ok">
                Current
              </span>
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
          </li>
        ))}
      </ul>
      <div
        role="region"
        aria-label="Version preview"
        aria-live="polite"
        className="rounded-lg bg-panel p-3"
      >
        {preview === undefined ? (
          <p className="text-meta text-ink-muted">Hover a version to preview it.</p>
        ) : (
          <p className="text-meta whitespace-pre-line">{preview.previewMarkdown}</p>
        )}
      </div>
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
