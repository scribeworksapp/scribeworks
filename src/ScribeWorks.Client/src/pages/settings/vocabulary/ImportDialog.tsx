import { useState } from 'react';
import { ApiError } from '../../../api/client';
import { vocabularyApi } from '../../../api/vocabulary';
import type { ImportPreview, ImportResult, VocabularyList } from '../../../api/vocabularyTypes';
import { Dialog } from '../../../components/Dialog';
import { FileIcon } from '../../../components/icons';
import { ImportPreviewTable } from './ImportPreviewTable';
import { ReCleanBanner } from './ReCleanBanner';

export type ImportDialogProps = {
  list: VocabularyList;
  open: boolean;
  onClose: () => void;
  onImported: (result: ImportResult) => void;
};

type Staged = { csv: string; preview: ImportPreview };

// The CSV import: choose a file, see what every row would do, import, then offer to clean up the
// affected recordings. Mounted only while open, so its state starts fresh each time.
export function ImportDialog({ list, open, onClose, onImported }: ImportDialogProps) {
  if (!open) return null;
  return <ImportDialogBody list={list} onClose={onClose} onImported={onImported} />;
}

function ImportDialogBody({ list, onClose, onImported }: Omit<ImportDialogProps, 'open'>) {
  const [staged, setStaged] = useState<Staged | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [bannerOpen, setBannerOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fail = (e: unknown) =>
    setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setFileName(file.name);
    try {
      const csv = await file.text();
      setStaged({ csv, preview: await vocabularyApi.importPreview({ list, csv }) });
    } catch (e) {
      setStaged(null);
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const doImport = async () => {
    if (!staged) return;
    setBusy(true);
    setError(null);
    try {
      const done = await vocabularyApi.import({ list, csv: staged.csv });
      setResult(done);
      onImported(done);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const title =
    list === 'server' ? 'Import to the server’s vocabulary' : 'Import to your vocabulary';

  if (result) {
    return (
      <Dialog title="Import finished" onClose={onClose} className="max-w-xl">
        <p data-testid="import-result" className="text-sm text-ink">
          Added {result.added} {result.added === 1 ? 'word' : 'words'}
          {result.addedHeardAs > 0 &&
            ` and ${result.addedHeardAs} heard-as ${result.addedHeardAs === 1 ? 'form' : 'forms'}`}
          .
        </p>
        {bannerOpen && (
          <ReCleanBanner affected={result.affected} onDismiss={() => setBannerOpen(false)} />
        )}
        <div className="flex justify-end">
          <button type="button" className="btn-ghost text-sm" data-autofocus onClick={onClose}>
            Done
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={title} onClose={onClose} className="max-w-xl">
      <p className="text-sm text-ink-muted">
        A CSV with the columns write_as, heard_as and note. Separate several heard-as forms with |.
        You see every row’s result before anything changes.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label
          className={`btn-ghost inline-flex cursor-pointer items-center gap-2 text-sm focus-within:outline focus-within:outline-2 ${busy ? 'opacity-50' : ''}`}
        >
          <FileIcon />
          <span>{fileName ? 'Choose another file' : 'Choose a CSV file'}</span>
          <input
            type="file"
            aria-label="CSV file"
            accept=".csv,text/csv"
            className="sr-only"
            data-autofocus
            disabled={busy}
            onChange={(e) => void choose(e.target.files?.[0])}
          />
        </label>
        {fileName && (
          <span data-testid="import-file" className="text-sm text-ink">
            {fileName}
            {staged && <span className="text-ink-muted"> · {staged.preview.rows.length} rows</span>}
          </span>
        )}
      </div>
      {error && (
        <p role="alert" data-testid="import-error" className="text-meta text-danger">
          {error}
        </p>
      )}
      {staged && (
        <>
          <p data-testid="import-summary" className="text-sm font-semibold text-ink">
            {staged.preview.summaryLabel}
          </p>
          <ImportPreviewTable rows={staged.preview.rows} />
        </>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost text-sm" onClick={onClose}>
          Cancel
        </button>
        {staged && (
          <button
            type="button"
            className="btn-signal text-sm"
            disabled={busy || staged.preview.importCount === 0}
            onClick={() => void doImport()}
          >
            Import {staged.preview.importCount}{' '}
            {staged.preview.importCount === 1 ? 'word' : 'words'}
          </button>
        )}
      </div>
    </Dialog>
  );
}
