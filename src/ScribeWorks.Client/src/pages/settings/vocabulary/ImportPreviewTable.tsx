import type { ImportRow } from '../../../api/vocabularyTypes';

const HEAD = 'px-3 py-2 text-left font-semibold';

// Every row of the CSV with what the import would do to it. Nothing here has changed anything yet.
export function ImportPreviewTable({ rows }: { rows: ImportRow[] }) {
  return (
    <div className="max-h-72 overflow-auto rounded-panel border border-edge">
      <table className="w-full border-collapse text-sm leading-snug" data-testid="import-preview">
        <thead>
          <tr className="bg-ground text-xs tracking-wider text-ink-muted uppercase">
            <th scope="col" className={HEAD}>
              Row
            </th>
            <th scope="col" className={HEAD}>
              Write as
            </th>
            <th scope="col" className={HEAD}>
              Heard as
            </th>
            <th scope="col" className={HEAD}>
              Result
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.rowNumber}
              data-testid="import-row"
              data-outcome={row.outcome}
              className="border-t border-edge"
            >
              <td className="px-3 py-2 text-ink-muted">{row.rowNumber}</td>
              <td className="px-3 py-2 font-semibold text-ink">{row.writeAs}</td>
              <td className="px-3 py-2 text-ink">{row.heardAs.join(', ')}</td>
              <td
                className={`px-3 py-2 ${row.outcome === 'problem' ? 'font-semibold text-danger' : 'text-ink'}`}
              >
                {row.outcomeLabel}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
