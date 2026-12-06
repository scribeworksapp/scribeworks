import { useState, type FormEvent } from 'react';
import { ApiError } from '../../../api/client';
import type { TermRow, UpdateTermRequest } from '../../../api/vocabularyTypes';
import { Dialog } from '../../../components/Dialog';
import { useToast } from '../../../components/Toast';

type Field = 'writeAs' | 'heardAs' | 'note';
const FIELDS: readonly string[] = ['writeAs', 'heardAs', 'note'];

// Forms are typed with commas between them; a blank one is dropped.
function splitForms(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((form) => form.trim())
    .filter((form) => form !== '');
}

// Add or edit one word. `save` throws the API's ApiError: a 400 that names a field shows under that field,
// anything else becomes a toast and the dialog stays open.
export function TermForm({
  title,
  initial,
  save,
  onClose,
}: {
  title: string;
  initial?: TermRow;
  save: (request: UpdateTermRequest) => Promise<void>;
  onClose: () => void;
}) {
  const toast = useToast();
  const [writeAs, setWriteAs] = useState(initial?.writeAs ?? '');
  const [heard, setHeard] = useState(initial?.heardAs.join(', ') ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ field: Field; message: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await save({
        writeAs: writeAs.trim(),
        heardAs: splitForms(heard),
        note: note.trim() === '' ? null : note.trim(),
      });
    } catch (error) {
      if (error instanceof ApiError && error.field && FIELDS.includes(error.field)) {
        setProblem({ field: error.field as Field, message: error.message });
      } else {
        toast.show({
          message: error instanceof ApiError ? error.message : 'Could not save that word.',
        });
      }
    } finally {
      setBusy(false);
    }
  }

  const error = (field: Field) =>
    problem?.field === field ? (
      <span id={`term-${field}-error`} role="alert" className="text-meta text-danger">
        {problem.message}
      </span>
    ) : null;
  const invalid = (field: Field) => problem?.field === field || undefined;

  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="grid gap-3" noValidate>
        <label className="grid gap-1 text-meta font-semibold text-ink">
          Write as
          <input
            className="field font-normal"
            data-autofocus
            value={writeAs}
            onChange={(e) => setWriteAs(e.target.value)}
            aria-invalid={invalid('writeAs')}
            aria-describedby={invalid('writeAs') && 'term-writeAs-error'}
          />
          {error('writeAs')}
        </label>
        <label className="grid gap-1 text-meta font-semibold text-ink">
          Heard as
          <input
            className="field font-normal"
            value={heard}
            onChange={(e) => setHeard(e.target.value)}
            aria-invalid={invalid('heardAs')}
            aria-describedby={invalid('heardAs') && 'term-heardAs-error'}
          />
          <span className="font-normal text-ink-muted">
            Separate forms with commas. Leave it empty if only the spelling matters.
          </span>
          {error('heardAs')}
        </label>
        <label className="grid gap-1 text-meta font-semibold text-ink">
          Note
          <input
            className="field font-normal"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-invalid={invalid('note')}
            aria-describedby={invalid('note') && 'term-note-error'}
          />
          {error('note')}
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-signal" disabled={busy}>
            {initial ? 'Save word' : 'Add word'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
