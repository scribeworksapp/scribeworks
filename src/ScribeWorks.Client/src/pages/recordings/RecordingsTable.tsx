import { Link } from 'react-router-dom';
import type { RecordingRow } from '../../api/recordingsTypes';
import { isDefaultTitle } from './isDefaultTitle';
import { RecordingSourceIcon } from './RecordingSourceIcon';

const TH = 'bg-ground px-3 py-2 text-xs font-semibold uppercase tracking-[0.04em] text-ink-faint';
const TD = 'h-[31px] border-t border-edge px-3 text-ink-dim whitespace-nowrap';

export function RecordingsTable({ rows }: { rows: RecordingRow[] }) {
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
              <td className={TD}>{row.phoneName ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
