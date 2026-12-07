import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../../api/client';
import { summaryTemplatesApi } from '../../../api/summaryTemplates';
import type { TemplateRow, TemplatesPage } from '../../../api/summaryTemplatesTypes';
import { LockIcon } from '../../../components/icons';
import { TemplateRows } from './TemplateRows';

const NEW_TEMPLATE = '/settings/summary-templates/new';

// Settings > Summary templates (W14). The server decides what each row offers: the buttons follow its can* flags.
export function TemplatesSection() {
  const [page, setPage] = useState<TemplatesPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);

  const words = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

  useEffect(() => {
    let live = true;
    summaryTemplatesApi
      .list()
      .then((view) => {
        if (live) setPage(view);
      })
      .catch((e: unknown) => {
        if (live) setError(words(e, 'Could not load the templates.'));
      });
    return () => {
      live = false;
    };
  }, []);

  async function act(action: () => Promise<unknown>) {
    setError(null);
    setConfirmingDelete(null);
    try {
      await action();
      setPage(await summaryTemplatesApi.list());
    } catch (e) {
      setError(words(e, 'That did not work.'));
    }
  }

  const actions = {
    onDuplicate: (row: TemplateRow) => void act(() => summaryTemplatesApi.duplicate(row.id)),
    onReset: (row: TemplateRow) => void act(() => summaryTemplatesApi.reset(row.id)),
    onDelete: (row: TemplateRow) => void act(() => summaryTemplatesApi.remove(row.id)),
    confirmingDelete,
    onAskDelete: setConfirmingDelete,
  };

  return (
    <section
      aria-label="Summary templates"
      data-testid="settings-summary-templates"
      className="grid gap-6"
    >
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      {!page && !error && <p className="text-meta text-ink-muted">Loading templates…</p>}
      {page && (
        <>
          <div className="panel grid gap-3 p-6">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-ink">Server templates</h2>
                <p className="flex items-center gap-1.5 text-meta text-ink-muted">
                  <LockIcon size={14} />
                  Admins edit these. Everyone can use them.
                </p>
              </div>
              {page.canCreateServer && (
                <Link className="btn-ghost" to={`${NEW_TEMPLATE}?scope=server`}>
                  New server template
                </Link>
              )}
            </div>
            <TemplateRows rows={page.server} label="Server templates" actions={actions} />
          </div>
          <div className="panel grid gap-3 p-6">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-ink">Your templates</h2>
                <p className="flex items-center gap-1.5 text-meta text-ink-muted">
                  <LockIcon size={14} />
                  Only you see these.
                </p>
              </div>
              <Link className="btn-ghost" to={NEW_TEMPLATE}>
                New template
              </Link>
            </div>
            {page.yours.length === 0 ? (
              <p data-testid="no-own-templates" className="text-meta text-ink-muted">
                You have no templates of your own yet. Duplicate a server template or press New
                template to make one.
              </p>
            ) : (
              <TemplateRows rows={page.yours} label="Your templates" actions={actions} />
            )}
            <p className="text-meta text-ink-muted">
              Deleting a template doesn't change summaries already made with it. They keep their
              text and their template's name.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
