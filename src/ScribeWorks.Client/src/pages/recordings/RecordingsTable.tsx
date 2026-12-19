import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import type { RecordingRow } from '../../api/recordingsTypes';
import { summaryApi } from '../../api/summary';
import type { SummaryRowLabel } from '../../api/summaryTypes';
import { isDefaultTitle } from './isDefaultTitle';
import { CheckIcon, WarnIcon } from '../../components/icons';
import { LockScreenTag } from '../../components/LockScreenTag';
import { TagsCell } from './TagsCell';
import { RecordingSourceIcon } from './RecordingSourceIcon';

const TH = 'bg-ground px-3 py-2 text-xs font-semibold uppercase tracking-[0.04em] text-ink-faint';
const PILL = 'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold';

// One style per kind the server sends: has (green, check), running (blue), failed (danger, warning),
// none with a reason such as "Too short" (outlined). A plain "None" stays unstyled text.
function pillClass(pill: SummaryRowLabel): string | undefined {
  if (pill.kind === 'has') return `${PILL} bg-ok-soft text-ok`;
  if (pill.kind === 'running') return `${PILL} bg-info-soft text-info`;
  if (pill.kind === 'failed') return `${PILL} bg-danger-soft text-danger`;
  if (pill.label !== 'None') return `${PILL} border border-edge-strong text-ink-muted`;
  return undefined;
}

const TD = 'h-[31px] border-t border-edge px-3 text-ink-dim whitespace-nowrap';

// The pill for a row's summary. A row with none shows "None · Summarise"; Summarise posts and the pill
// becomes the card's state label ("Queued"). "Too short" has nothing to summarise, so it is just the label.
// Summarise is the owner's: a row shared with the caller shows the label only.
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
      <span className={pillClass(pill) ?? 'text-ink-muted'}>
        {pill.kind === 'has' && <CheckIcon size={13} />}
        {pill.kind === 'failed' && <WarnIcon size={13} />}
        {pill.label}
      </span>
      {pill.kind === 'none' && pill.label === 'None' && row.access === 'owner' && (
        <>
          {' · '}
          <button
            type="button"
            className="font-semibold text-signal-text underline"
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

function OwnerCell({ row }: { row: RecordingRow }) {
  return (
    <span className="inline-flex items-center gap-2">
      {row.ownerPhotoUrl ? (
        <img src={row.ownerPhotoUrl} alt="" className="h-5 w-5 rounded-full" />
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-edge-strong text-[11px] font-semibold text-ink-muted"
        >
          {row.ownerName.charAt(0).toUpperCase()}
        </span>
      )}
      {row.ownerName}
    </span>
  );
}

type TableProps = {
  rows: RecordingRow[];
  showOwner?: boolean;
  emptyMessage?: string;
  showTags?: boolean;
  activeTag?: string;
  onTag?: (id: string) => void;
};

export function RecordingsTable({
  rows,
  showOwner = false,
  emptyMessage = 'No recordings match.',
  showTags = false,
  activeTag = '',
  onTag = () => {},
}: TableProps) {
  // Pills the person changed here (Summarise); they apply to the rows they were set on, not to a refetch.
  const [changed, setChanged] = useState<{
    rows: RecordingRow[];
    pills: Record<string, SummaryRowLabel>;
  }>({ rows, pills: {} });
  const pills = changed.rows === rows ? changed.pills : {};
  if (rows.length === 0) {
    return <p className="text-meta text-ink-muted">{emptyMessage}</p>;
  }
  return (
    <div className="overflow-hidden rounded-[10px] border border-edge bg-panel">
      <table className="w-full border-collapse text-meta">
        <thead>
          <tr className="text-left">
            <th className={`${TH} text-left`}>Title</th>
            {showOwner && <th className={`${TH} text-left`}>Owner</th>}
            {showTags && <th className={`${TH} text-left`}>Tags</th>}
            <th className={`${TH} text-left`}>Source</th>
            <th className={`${TH} text-left`}>Recorded</th>
            <th className={`${TH} text-right`}>Length</th>
            <th className={`${TH} text-right`}>Words</th>
            <th className={`${TH} text-left`}>Summary</th>
            {showOwner ? (
              <th className={`${TH} text-left`}>Shared</th>
            ) : (
              <th className={`${TH} text-left`}>From phone</th>
            )}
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
              {showOwner && (
                <td className={TD}>
                  <OwnerCell row={row} />
                </td>
              )}
              {showTags && (
                <td className={TD}>
                  <TagsCell tags={row.tags} activeId={activeTag} onPick={onTag} />
                </td>
              )}
              <td className={TD}>
                <span className="inline-flex items-center gap-[5px] text-ink-muted">
                  <RecordingSourceIcon kind={row.sourceKind} size={14} />
                  {row.sourceLabel}
                  {row.startedFromLockScreen && <LockScreenTag />}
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
              <td className={TD}>
                {showOwner ? (row.sharingLabel ?? row.sharedLabel) : (row.phoneName ?? '')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
