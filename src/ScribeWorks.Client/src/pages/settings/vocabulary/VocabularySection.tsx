import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../../../api/client';
import { vocabularyApi } from '../../../api/vocabulary';
import type { TermRow, VocabularyList, VocabularyPage } from '../../../api/vocabularyTypes';
import { useToast } from '../../../components/Toast';
import { DeleteTermDialog } from './DeleteTermDialog';
import { ImportDialog } from './ImportDialog';
import { TermForm } from './TermForm';
import { VocabularyTable } from './VocabularyTable';

const SEARCH_DELAY_MS = 250;
const TAB = 'rounded-lg px-3 py-1.5 text-sm font-bold';

// Settings > Vocabulary (W9, W10): your words and the server's, in two tabs.
export function VocabularySection() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const list: VocabularyList = params.get('list') === 'server' ? 'server' : 'mine';

  const [page, setPage] = useState<VocabularyPage | null>(null);
  const [rows, setRows] = useState<TermRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [reload, setReload] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TermRow | null>(null);
  const [deleting, setDeleting] = useState<TermRow | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    let live = true;
    vocabularyApi
      .list(list, query)
      .then((view) => {
        if (!live) return;
        setPage(view);
        setRows(view.rows);
        setError(null);
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof ApiError ? e.message : 'Could not load the vocabulary.');
      });
    return () => {
      live = false;
    };
  }, [list, query, reload]);

  const canEdit = list === 'mine' || (page?.canEditServer ?? false);
  const refresh = () => setReload((n) => n + 1);
  const failed = (e: unknown, fallback: string) =>
    toast.show({ message: e instanceof ApiError ? e.message : fallback });

  async function loadMore() {
    setLoadingMore(true);
    try {
      const more = await vocabularyApi.list(list, query, rows.length);
      setPage(more);
      setRows((current) => [...current, ...more.rows]);
    } catch (e) {
      failed(e, 'Could not load more words.');
    } finally {
      setLoadingMore(false);
    }
  }

  // Undo of an add removes the word. Clean-ups already queued still run (D11), so the toast doesn't promise otherwise.
  async function undoAdd(term: TermRow) {
    try {
      await vocabularyApi.remove(term.id);
      toast.show({ message: `${term.writeAs} removed.` });
      refresh();
    } catch (e) {
      failed(e, `Could not remove ${term.writeAs}.`);
    }
  }

  async function undoEdit(before: TermRow) {
    try {
      const row = await vocabularyApi.update(before.id, {
        writeAs: before.writeAs,
        heardAs: before.heardAs,
        note: before.note,
      });
      setRows((current) => current.map((r) => (r.id === row.id ? row : r)));
      toast.show({ message: `${before.writeAs} put back.` });
    } catch (e) {
      failed(e, `Could not put ${before.writeAs} back.`);
    }
  }

  async function add(request: Parameters<typeof vocabularyApi.update>[1], cleanUpIds: string[]) {
    const result = await vocabularyApi.add({
      list,
      ...request,
      source: 'typed',
      fromRecordingId: null,
      cleanUpRecordingIds: cleanUpIds,
    });
    setAdding(false);
    toast.show({
      message: result.toastLabel,
      action: { label: 'Undo', onClick: () => void undoAdd(result.term) },
    });
    refresh();
  }

  async function update(
    term: TermRow,
    request: Parameters<typeof vocabularyApi.update>[1],
    cleanUpIds: string[],
  ) {
    const row = await vocabularyApi.update(term.id, request);
    setRows((current) => current.map((r) => (r.id === row.id ? row : r)));
    setEditing(null);
    let message = `${row.writeAs} saved.`;
    if (cleanUpIds.length > 0) {
      try {
        const { queued } = await vocabularyApi.reclean(cleanUpIds);
        message = `${row.writeAs} saved. Cleaning ${queued} ${queued === 1 ? 'recording' : 'recordings'} again.`;
      } catch (e) {
        message = `${row.writeAs} saved, but ${e instanceof ApiError ? e.message : 'the clean-up could not start'}`;
      }
    }
    toast.show({ message, action: { label: 'Undo', onClick: () => void undoEdit(term) } });
  }

  async function remove(term: TermRow) {
    try {
      await vocabularyApi.remove(term.id);
      toast.show({ message: `${term.writeAs} deleted.` });
      refresh();
    } catch (e) {
      failed(e, `Could not delete ${term.writeAs}.`);
    }
    setDeleting(null);
  }

  function chooseList(next: VocabularyList) {
    setTyped('');
    setQuery('');
    setParams(next === 'server' ? { list: 'server' } : {}, { replace: true });
  }

  const tab = (id: VocabularyList, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={list === id}
      onClick={() => chooseList(id)}
      className={`${TAB} ${list === id ? 'bg-ink text-ground' : 'text-ink-muted'}`}
    >
      {label} <span className="font-normal">{page?.counts[id]}</span>
    </button>
  );

  return (
    <section
      data-testid="vocabulary-section"
      aria-label="Vocabulary"
      className="panel grid gap-4 p-6"
    >
      <div>
        <h2 className="text-lg font-bold text-ink">Vocabulary</h2>
        <p className="text-meta text-ink-muted">
          Names, products and jargon you want spelt right. Clean-up uses them to fix what was still
          misheard. Your vocabulary also helps on-device transcription where the model supports it.
          Your words apply to your recordings. The server&apos;s words apply to everyone, and an
          admin sets them.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      {page && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="tablist"
              aria-label="Vocabulary list"
              className="flex rounded-lg border border-edge-strong p-0.5"
            >
              {tab('mine', 'Mine')}
              {tab('server', 'Server')}
            </div>
            <input
              type="search"
              className="field min-w-48 flex-1"
              placeholder="Find a word"
              aria-label="Find a word"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
            {canEdit && (
              <button type="button" className="btn-ghost" onClick={() => setImporting(true)}>
                Import CSV
              </button>
            )}
            <a className="btn-ghost" href={vocabularyApi.exportUrl(list)} download>
              Export CSV
            </a>
            {canEdit && (
              <button type="button" className="btn-signal" onClick={() => setAdding(true)}>
                Add word
              </button>
            )}
          </div>
          {!canEdit && (
            <p className="text-meta text-ink-muted">
              These words apply to everyone&apos;s recordings. Only an admin can change them.
            </p>
          )}
          {rows.length === 0 ? (
            <p className="text-meta text-ink-muted">
              {query === '' ? 'No words here yet.' : 'No words match that.'}
            </p>
          ) : (
            <VocabularyTable
              rows={rows}
              list={list}
              actions={canEdit ? { onEdit: setEditing, onDelete: setDeleting } : null}
            />
          )}
          <div className="flex items-baseline justify-between gap-3 text-meta text-ink-muted">
            <span>
              {page.moreLabel} · &ldquo;Applied&rdquo; counts fixes in clean-up, and in how many
              recordings
            </span>
            {rows.length < page.total && (
              <button
                type="button"
                className="btn-ghost"
                disabled={loadingMore}
                onClick={() => void loadMore()}
              >
                Load more
              </button>
            )}
          </div>
        </>
      )}
      {adding && (
        <TermForm
          title={list === 'server' ? 'Add to the server vocabulary' : 'Add a word'}
          save={add}
          onClose={() => setAdding(false)}
        />
      )}
      {editing && (
        <TermForm
          title={`Edit ${editing.writeAs}`}
          initial={editing}
          save={(request, ids) => update(editing, request, ids)}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <DeleteTermDialog
          term={deleting}
          onConfirm={() => remove(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
      <ImportDialog
        list={list}
        open={importing}
        onClose={() => setImporting(false)}
        onImported={() => {
          setImporting(false);
          refresh();
        }}
      />
    </section>
  );
}
