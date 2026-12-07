import { Link } from 'react-router-dom';
import type { TermFlag, TermRow } from '../../../api/vocabularyTypes';

const PILL = 'inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold';
const flagLabel: Record<Exclude<TermFlag, 'spellingOnly'>, string> = {
  commonWord: 'Common word',
  overridesServer: 'Overrides server',
};

export type TableActions = { onEdit: (row: TermRow) => void; onDelete: (row: TermRow) => void };

function Forms({ row }: { row: TermRow }) {
  const common = row.flags.includes('commonWord');
  const overrides = row.flags.includes('overridesServer');
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {row.heardAs.length === 0 ? (
        <span className="text-ink-muted italic">spelling only</span>
      ) : (
        row.heardAs.map((form) => (
          <code key={form} className="rounded border border-edge bg-ground px-1.5 py-0.5 text-xs">
            {form}
          </code>
        ))
      )}
      {common && (
        <span className={`${PILL} border-transparent bg-wait-soft text-wait`}>
          {flagLabel.commonWord}
        </span>
      )}
      {overrides && (
        <span className={`${PILL} border-edge-strong text-ink`}>{flagLabel.overridesServer}</span>
      )}
    </div>
  );
}

// "17 in 4 recordings" links to the recordings that mention the word; a word not applied yet is plain text.
function Applied({ row }: { row: TermRow }) {
  if (row.appliedLabel === '0') return <>{row.appliedLabel}</>;
  return (
    <Link
      to={`/recordings?q=${encodeURIComponent(row.writeAs)}`}
      data-testid="applied-link"
      className={`${PILL} border-edge text-ink hover:border-edge-strong`}
    >
      {row.appliedLabel}
      <span className="sr-only"> for {row.writeAs}</span>
    </Link>
  );
}

// The words of one list (W9, W10). `actions` is null for a list the person can only read.
export function VocabularyTable({
  rows,
  list,
  actions,
}: {
  rows: TermRow[];
  list: 'mine' | 'server';
  actions: TableActions | null;
}) {
  const th = 'px-3 py-2.5 font-bold';
  return (
    <div className="overflow-x-auto rounded-panel border border-edge">
      <table
        aria-label={list === 'mine' ? 'Your words' : "The server's words"}
        className="w-full border-collapse text-meta"
      >
        <thead>
          <tr className="bg-ground text-left text-xs font-bold tracking-wider text-ink-muted uppercase">
            <th scope="col" className={th}>
              Write as
            </th>
            <th scope="col" className={th}>
              Heard as
            </th>
            <th scope="col" className={`${th} text-right`}>
              Applied
            </th>
            <th scope="col" className={th}>
              Last applied
            </th>
            <th scope="col" className={th}>
              {list === 'mine' ? 'Added' : 'Added by'}
            </th>
            <th scope="col" className="px-3 py-2.5">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              data-testid="vocabulary-row"
              className="border-t border-edge align-top"
            >
              <td className="px-3 py-2.5 font-semibold text-ink">
                {row.writeAs}
                {row.note && <div className="font-normal text-ink-muted">{row.note}</div>}
              </td>
              <td className="px-3 py-2.5">
                <Forms row={row} />
              </td>
              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                <Applied row={row} />
                {row.cleaningCount > 0 && (
                  <span className={`${PILL} ml-2 border-transparent bg-signal-soft text-signal`}>
                    Cleaning {row.cleaningCount}
                  </span>
                )}
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">{row.lastAppliedLabel}</td>
              <td className="px-3 py-2.5">
                {list === 'server' && <div>{row.addedByLabel}</div>}
                <div className={list === 'server' ? 'text-ink-muted' : ''}>{row.addedLabel}</div>
              </td>
              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                {actions && (
                  <span className="inline-flex items-center gap-3">
                    <button type="button" className="btn-ghost" onClick={() => actions.onEdit(row)}>
                      Edit<span className="sr-only"> {row.writeAs}</span>
                    </button>
                    <button
                      type="button"
                      className="font-bold text-danger"
                      onClick={() => actions.onDelete(row)}
                    >
                      Delete<span className="sr-only"> {row.writeAs}</span>
                    </button>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
