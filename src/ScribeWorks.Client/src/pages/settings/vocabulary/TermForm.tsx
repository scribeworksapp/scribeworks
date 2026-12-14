import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../../api/client';
import { vocabularyApi } from '../../../api/vocabulary';
import type { Affected, TermRow, UpdateTermRequest } from '../../../api/vocabularyTypes';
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

const SETTLE_MS = 300;

// Add or edit one word. While the heard-as forms are typed, the recordings whose raw text has one of them are
// counted, and the person can tick "Clean N recordings again": `save` then gets their ids. If the count can't be
// had, no re-clean is offered and the word still saves. `save` throws the API's ApiError: a 400 that names a field shows under that field,
// anything else becomes a toast and the dialog stays open.
// A machine code (lower-case words joined by underscores), as opposed to a sentence.
const CODE_ONLY = /^[a-z0-9]+(_[a-z0-9]+)+$/;

export function TermForm({
  title,
  initial,
  prefill,
  save,
  onClose,
}: {
  title: string;
  initial?: TermRow;
  // Starting text for a new word (the Corrections page offers a corrected word this way). Unlike `initial` it is still an add.
  prefill?: { writeAs: string; heardAs: string[] };
  save: (request: UpdateTermRequest, cleanUpRecordingIds: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const toast = useToast();
  const [writeAs, setWriteAs] = useState(initial?.writeAs ?? prefill?.writeAs ?? '');
  const [heard, setHeard] = useState(
    initial?.heardAs.join(', ') ?? prefill?.heardAs.join(', ') ?? '',
  );
  const [note, setNote] = useState(initial?.note ?? '');
  const [counted, setCounted] = useState<{ key: string; result: Affected } | null>(null);
  const [cleanAgain, setCleanAgain] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ field: Field; message: string } | null>(null);

  const forms = splitForms(heard);
  const formsKey = forms.join('\n');
  // On an edit the re-clean is offered only once the heard-as forms differ from what the word had.
  const initialKey = initial ? initial.heardAs.join('\n') : null;
  // The count follows the heard-as field once it stops changing; one counted for other forms is ignored.
  const affected = counted?.key === formsKey && formsKey !== initialKey ? counted.result : null;
  useEffect(() => {
    if (formsKey === '' || formsKey === initialKey) return;
    let current = true;
    const timer = setTimeout(() => {
      vocabularyApi
        .affected(formsKey.split('\n'))
        .then((result) => {
          if (!current) return;
          setCounted({ key: formsKey, result });
        })
        .catch(() => current && setCounted(null));
    }, SETTLE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [formsKey, initialKey]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await save(
        {
          writeAs: writeAs.trim(),
          heardAs: forms,
          note: note.trim() === '' ? null : note.trim(),
        },
        affected && affected.count > 0 && cleanAgain ? affected.recordingIds : [],
      );
    } catch (error) {
      if (error instanceof ApiError && error.field && FIELDS.includes(error.field)) {
        setProblem({ field: error.field as Field, message: error.message });
      } else {
        // The server's sentence when it sent one; a bare code such as transcript_busy is not a sentence, so it never shows.
        toast.show({
          message:
            error instanceof ApiError && !CODE_ONLY.test(error.message)
              ? error.message
              : 'Could not save that word.',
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
        {affected && affected.count > 0 && (
          <label className="flex items-start gap-2 text-meta text-ink">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={cleanAgain}
              onChange={(e) => setCleanAgain(e.target.checked)}
            />
            <span>
              Clean {affected.count} {affected.count === 1 ? 'recording' : 'recordings'} again
              <span className="block text-ink-muted">{affected.label}</span>
            </span>
          </label>
        )}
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
