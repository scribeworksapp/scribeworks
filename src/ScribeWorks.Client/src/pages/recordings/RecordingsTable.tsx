import { Link } from 'react-router-dom';
import type { RecordingRow } from '../../api/recordingsTypes';
import { isDefaultTitle } from './isDefaultTitle';
import { RecordingSourceIcon } from './RecordingSourceIcon';

const TH = 'bg-ground px-3 py-2 text-xs font-semibold uppercase tracking-[0.04em] text-ink-faint';
const TD = 'h-[31px] border-t border-edge px-3 text-ink-dim whitespace-nowrap';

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

type TableProps = { rows: RecordingRow[]; showOwner?: boolean; emptyMessage?: string };

export function RecordingsTable({
  rows,
  showOwner = false,
  emptyMessage = 'No recordings match.',
}: TableProps) {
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
            <th className={`${TH} text-left`}>Source</th>
            <th className={`${TH} text-left`}>Recorded</th>
            <th className={`${TH} text-right`}>Length</th>
            <th className={`${TH} text-right`}>Words</th>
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
                {showOwner ? (row.sharingLabel ?? row.sharedLabel ?? '') : (row.phoneName ?? '')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
