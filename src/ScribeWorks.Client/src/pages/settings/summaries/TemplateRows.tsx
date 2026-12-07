import { Link } from 'react-router-dom';
import type { TemplateRow } from '../../../api/summaryTemplatesTypes';

const PILL = 'inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-bold';
const kindLabel = { builtIn: 'Built-in', server: 'Server', personal: 'Yours' } as const;

export type RowActions = {
  onDuplicate: (row: TemplateRow) => void;
  onReset: (row: TemplateRow) => void;
  onDelete: (row: TemplateRow) => void;
  confirmingDelete: string | null;
  onAskDelete: (id: string | null) => void;
};

function detectLabel(row: TemplateRow) {
  if (row.isFallback) return 'Fallback';
  return row.inDetect ? 'Yes' : 'No';
}

function RowButtons({ row, actions }: { row: TemplateRow; actions: RowActions }) {
  if (actions.confirmingDelete === row.id) {
    return (
      <span className="inline-flex items-center gap-2">
        <span>Delete {row.name}?</span>
        <button
          type="button"
          className="font-bold text-danger"
          onClick={() => actions.onDelete(row)}
        >
          Yes, delete
        </button>
        <button type="button" className="btn-ghost" onClick={() => actions.onAskDelete(null)}>
          Cancel
        </button>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-nowrap items-center justify-end gap-3 whitespace-nowrap">
      <Link className="btn-ghost" to={`/settings/summary-templates/${row.id}`}>
        {row.canEdit ? 'Edit' : 'View'}
        <span className="sr-only"> {row.name}</span>
      </Link>
      {row.canDuplicate && (
        <button type="button" className="btn-ghost" onClick={() => actions.onDuplicate(row)}>
          Duplicate<span className="sr-only"> {row.name}</span>
        </button>
      )}
      {row.canReset && (
        <button type="button" className="btn-ghost" onClick={() => actions.onReset(row)}>
          Reset to built-in<span className="sr-only"> {row.name}</span>
        </button>
      )}
      {row.canDelete && (
        <button
          type="button"
          className="font-bold text-danger"
          onClick={() => actions.onAskDelete(row.id)}
        >
          Delete<span className="sr-only"> {row.name}</span>
        </button>
      )}
    </span>
  );
}

// One table of templates (W14): the server's, or the person's own.
export function TemplateRows({
  rows,
  label,
  actions,
}: {
  rows: TemplateRow[];
  label: string;
  actions: RowActions;
}) {
  return (
    <div className="overflow-hidden rounded-panel border border-edge">
      <table aria-label={label} className="w-full border-collapse text-meta">
        <thead>
          <tr className="bg-ground text-left text-xs font-bold tracking-wider text-ink-muted uppercase">
            <th scope="col" className="px-3 py-2.5 font-bold">
              Template
            </th>
            <th scope="col" className="px-3 py-2.5 font-bold">
              When to use it
            </th>
            <th scope="col" className="px-3 py-2.5 font-bold">
              Sections
            </th>
            <th scope="col" className="px-3 py-2.5 font-bold">
              In Detect
            </th>
            <th scope="col" className="px-3 py-2.5">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-edge align-top" data-testid="template-row">
              <td className="px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-ink">{row.name}</span>
                  <span className={`${PILL} border-edge text-ink-muted`}>
                    {kindLabel[row.kind]}
                  </span>
                  {row.changed && (
                    <span className={`${PILL} border-edge-strong text-ink`}>Changed</span>
                  )}
                  {row.updateAvailable && (
                    <span className={`${PILL} border-transparent bg-wait-soft text-wait`}>
                      Update available
                    </span>
                  )}
                </div>
                {row.duplicatedFromName && (
                  <div className="text-ink-muted">from {row.duplicatedFromName}</div>
                )}
              </td>
              <td className="px-3 py-2.5">{row.whenToUse}</td>
              <td className="px-3 py-2.5 text-ink-muted">{row.sectionsLabel}</td>
              <td className="px-3 py-2.5">{detectLabel(row)}</td>
              <td className="px-3 py-2.5 text-right">
                <RowButtons row={row} actions={actions} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
