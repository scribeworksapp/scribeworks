import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import type { RecordingRow } from '../../api/recordingsTypes';
import { summaryApi } from '../../api/summary';
import type { SummaryRowLabel } from '../../api/summaryTypes';
import { isDefaultTitle } from './isDefaultTitle';
import { RecordingSourceIcon } from './RecordingSourceIcon';

const TH = 'bg-ground px-3 py-2 text-xs font-semibold uppercase tracking-[0.04em] text-ink-faint';
const TD = 'h-[31px] border-t border-edge px-3 text-ink-dim whitespace-nowrap';

// The pill for a row's summary. A row with none shows "None · Summarise"; Summarise posts and the pill
// becomes the card's state label ("Queued"). "Too short" has nothing to summarise, so it is just the label.
function SummaryPill({
  row,
  pill,
  onPill,
}: {
  row: RecordingRow;
  pill: SummaryRowLabel;
  onPill: (pill: SummaryRowLabel) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function summarise() {
    setBusy(true);
    setProblem(null);
    try {
      const card = await summaryApi.summarise(row.id);
      onPill({ kind: 'running', label: card.stateLabel });
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <span className={pill.kind === 'failed' ? 'font-semibold text-danger' : undefined}>
        {pill.label}
      </span>
      {pill.kind === 'none' && pill.label === 'None' && (
        <>
          {' · '}
          <button
            type="button"
            className="font-semibold text-ink underline"
            disabled={busy}
            aria-label={`Summarise ${row.title}`}
            onClick={() => void summarise()}
          >
            Summarise
          </button>
        </>
      )}
      {problem && (
        <span role="alert" className="ml-2 text-danger">
          {problem}
        </span>
      )}
    </span>
  );
}

export function RecordingsTable({ rows }: { rows: RecordingRow[] }) {
  // Pills the person changed here (Summarise); they apply to the rows they were set on, not to a refetch.
  const [changed, setChanged] = useState<{
    rows: RecordingRow[];
    pills: Record<string, SummaryRowLabel>;
  }>({ rows, pills: {} });
  const pills = changed.rows === rows ? changed.pills : {};
  if (rows.length === 0) {
    return <p className="text-meta text-ink-muted">No recordings match.</p>;
  }
  return (
    <div className="overflow-hidden rounded-[10px] border border-edge bg-panel">
      <table className="w-full border-collapse text-meta">
        <thead>
          <tr className="text-left">
            <th className={`${TH} text-left`}>Title</th>
            <th className={`${TH} text-left`}>Source</th>
            <th className={`${TH} text-left`}>Recorded</th>
            <th className={`${TH} text-right`}>Length</th>
            <th className={`${TH} text-right`}>Words</th>
            <th className={`${TH} text-left`}>Summary</th>
            <th className={`${TH} text-left`}>From phone</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="hover:[&>td]:bg-ground">
              <td className={`${TD} max-w-[420px] truncate`}>
                <Link
                  to={`/recordings/${row.id}`}
                  className={
                    isDefaultTitle(row.title)
                      ? 'font-medium italic text-ink-muted hover:underline'
                      : 'font-semibold text-ink hover:underline'
                  }
                >
                  {row.title}
                </Link>
              </td>
              <td className={TD}>
                <span className="inline-flex items-center gap-[5px] text-ink-muted">
                  <RecordingSourceIcon kind={row.sourceKind} size={14} />
                  {row.sourceLabel}
                </span>
              </td>
              <td className={TD}>{row.recordedLabel}</td>
              <td className={`${TD} text-right font-mono text-[12.5px]`}>{row.lengthLabel}</td>
              <td className={`${TD} text-right font-mono text-[12.5px]`}>
                {row.words.toLocaleString('en-US')}
              </td>
              <td className={TD}>
                <SummaryPill
                  row={row}
                  pill={pills[row.id] ?? row.summary}
                  onPill={(pill) => setChanged({ rows, pills: { ...pills, [row.id]: pill } })}
                />
              </td>
              <td className={TD}>{row.phoneName ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
