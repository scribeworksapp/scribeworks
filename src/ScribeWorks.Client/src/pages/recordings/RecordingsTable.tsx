import { Link } from 'react-router-dom';
import type { RecordingRow } from '../../api/recordingsTypes';

export function RecordingsTable({ rows }: { rows: RecordingRow[] }) {
  if (rows.length === 0) {
    return <p className="text-meta text-ink-muted">No recordings match.</p>;
  }
  return (
    <table className="panel w-full border-separate border-spacing-0 text-meta">
      <thead>
        <tr className="text-left text-xs uppercase tracking-wide text-ink-muted">
          <th className="px-3 py-2 font-semibold">Title</th>
          <th className="px-3 py-2 font-semibold">Source</th>
          <th className="px-3 py-2 font-semibold">Recorded</th>
          <th className="px-3 py-2 text-right font-semibold">Length</th>
          <th className="px-3 py-2 text-right font-semibold">Words</th>
          <th className="px-3 py-2 font-semibold">From phone</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} className="h-[34px] border-t border-edge hover:bg-ground">
            <td className="border-t border-edge px-3">
              <Link to={`/recordings/${row.id}`} className="font-semibold text-ink hover:underline">
                {row.title}
              </Link>
            </td>
            <td className="border-t border-edge px-3 text-ink-muted">{row.sourceLabel}</td>
            <td className="border-t border-edge px-3">{row.recordedLabel}</td>
            <td className="border-t border-edge px-3 text-right font-mono">{row.lengthLabel}</td>
            <td className="border-t border-edge px-3 text-right font-mono">
              {row.words.toLocaleString('en-US')}
            </td>
            <td className="border-t border-edge px-3">{row.phoneName ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
