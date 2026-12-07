import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../../api/client';
import { summaryTemplatesApi } from '../../../api/summaryTemplates';
import type { TemplateRow, TemplatesPage } from '../../../api/summaryTemplatesTypes';
import type { SummaryCard } from '../../../api/summaryTypes';
import { summaryTestIds } from './testIds';

// "Meeting · 92% sure" for template "Meeting" gives "92% sure".
function after(label: string | null | undefined, name: string): string | null {
  const prefix = `${name} · `;
  return label?.startsWith(prefix) ? label.slice(prefix.length) : null;
}

// W8: the template menu. Built-in, Server, Yours; ticks the current one, marks Detect's pick and
// the runner-up. Picking another one regenerates (the caller asks first over hand edits).
export function TemplatePicker({
  card,
  open,
  onOpen,
  onPick,
  selected,
  inConfirm = false,
}: {
  card: SummaryCard;
  open: boolean;
  onOpen: (open: boolean) => void;
  onPick: (templateId: string, templateName: string) => void;
  // The template to tick and show instead of the card's own (the Regenerate confirm's pending pick).
  // Inside the Regenerate confirm nothing is made until Regenerate is pressed.
  inConfirm?: boolean;
  selected?: { id: string | null; name: string | null };
}) {
  const [page, setPage] = useState<TemplatesPage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open || page !== null) return;
    let live = true;
    summaryTemplatesApi
      .list()
      .then((result) => live && setPage(result))
      .catch(
        (error: unknown) =>
          live && setProblem(error instanceof ApiError ? error.message : 'Something went wrong.'),
      );
    return () => {
      live = false;
    };
  }, [open, page]);

  const current = card.template;
  const selectedId = selected ? selected.id : (current?.id ?? null);
  const selectedName = selected?.name ?? null;
  const builtIn = page?.server.filter((row) => row.kind === 'builtIn') ?? [];
  const server = page?.server.filter((row) => row.kind !== 'builtIn') ?? [];

  function row(template: TemplateRow) {
    const checked = selectedId === template.id;
    const detected = after(card.details?.detected, template.name);
    const runnerUp = after(card.details?.runnerUp, template.name);
    return (
      <button
        key={template.id}
        type="button"
        role="menuitemradio"
        aria-checked={checked}
        className="grid grid-cols-[16px_1fr] gap-2 rounded-md px-3 py-1.5 text-left text-sm hover:bg-signal-soft"
        onClick={() => {
          onOpen(false);
          if (!checked) onPick(template.id, template.name);
        }}
      >
        <span aria-hidden="true">{checked ? '✓' : ''}</span>
        <span>
          <span className="font-semibold">{template.name}</span>
          {detected !== null && (
            <span className="text-meta text-ink-muted"> Detected · {detected}</span>
          )}
          {runnerUp !== null && (
            <span className="text-meta text-ink-muted"> next best · {runnerUp}</span>
          )}
          <span className="block text-meta text-ink-dim">{template.sectionsLabel}</span>
        </span>
      </button>
    );
  }

  const group = (title: string, rows: TemplateRow[]) =>
    rows.length === 0 ? null : (
      <div role="group" aria-label={title} className="grid">
        <div className="px-3 pt-2 text-xs font-bold tracking-widest text-ink-muted uppercase">
          {title}
        </div>
        {rows.map(row)}
      </div>
    );

  return (
    <span className="relative inline-block" data-testid={summaryTestIds.templatePicker}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        className="btn-ghost"
        onClick={() => onOpen(!open)}
      >
        {selectedName ?? current?.label ?? 'Choose a template'} ▾
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Templates"
          className="panel absolute z-10 mt-1 grid min-w-72 p-1 shadow-lg"
        >
          {page === null && problem === null && <p className="p-3 text-meta">Loading…</p>}
          {problem !== null && (
            <p role="alert" className="p-3 text-meta text-danger">
              {problem}
            </p>
          )}
          {group('Built-in', builtIn)}
          {group('Server', server)}
          {group('Yours', page?.yours ?? [])}
          {!inConfirm && (
            <p className="px-3 pt-2 text-meta text-ink-muted">
              Picking another template makes a new version. This one stays in History.
            </p>
          )}
          <Link
            to="/settings/summary-templates"
            className="px-3 py-2 text-meta text-signal-text underline"
          >
            Manage templates
          </Link>
        </div>
      )}
    </span>
  );
}
