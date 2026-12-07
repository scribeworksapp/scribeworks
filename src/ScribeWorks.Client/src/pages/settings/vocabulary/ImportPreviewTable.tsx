import type { ImportOutcome, ImportRow } from '../../../api/vocabularyTypes';
import { WarnIcon } from '../../../components/icons';

const PILL =
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap';
const TONE: Record<ImportOutcome, string> = {
  new: 'border-transparent bg-ok-soft text-ok',
  addsHeardAs: 'border-transparent bg-info-soft text-info',
  skipped: 'border-edge bg-transparent text-ink-muted',
  problem: 'border-transparent bg-danger-soft text-danger',
};

function OutcomePill({ row }: { row: ImportRow }) {
  const tone =
    row.outcome === 'new' && row.commonWord
      ? 'border-transparent bg-wait-soft text-wait'
      : TONE[row.outcome];
  return (
    <span className={`${PILL} ${tone}`} data-testid="import-pill">
      {row.outcome === 'problem' && <WarnIcon size={14} />}
      {row.outcomeLabel}
    </span>
  );
}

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
              <td className="px-3 py-2 font-semibold text-ink">
                {row.writeAs || <i className="font-normal text-ink-muted">(empty)</i>}
              </td>
              <td className="px-3 py-2 text-ink">
                <div className="flex flex-wrap gap-1.5">
                  {row.heardAs.map((form) => (
                    <code
                      key={form}
                      className="rounded border border-edge bg-ground px-1.5 py-0.5 text-xs"
                    >
                      {form}
                    </code>
                  ))}
                </div>
              </td>
              <td className="px-3 py-2">
                <OutcomePill row={row} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
