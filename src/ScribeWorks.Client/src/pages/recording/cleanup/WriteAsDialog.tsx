import { useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { vocabularyApi } from '../../../api/vocabulary';
import type { Affected, AddTermResult, VocabularyList } from '../../../api/vocabularyTypes';
import { Dialog } from '../../../components/Dialog';

export type WriteAsDialogProps = {
  recordingId: string;
  isAdmin: boolean;
  // The selected text; it becomes the heard-as form.
  heardAs: string;
  onClose: () => void;
  onSaved: (result: AddTermResult) => void;
};

const SETTLE_MS = 300;

function Tick({
  checked,
  onChange,
  children,
  hint,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  children: string;
  hint?: string;
}) {
  return (
    <label className="flex items-start gap-2 text-meta text-ink">
      <input
        type="checkbox"
        className="mt-0.5"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        {children}
        {hint && <span className="block text-ink-muted">{hint}</span>}
      </span>
    </label>
  );
}

// "Always write as…": the selection as heard-as, what to write instead, which list, and the recordings to clean up again.
export function WriteAsDialog({
  recordingId,
  isAdmin,
  heardAs,
  onClose,
  onSaved,
}: WriteAsDialogProps) {
  const [heard, setHeard] = useState(heardAs);
  const [writeAs, setWriteAs] = useState('');
  const [list, setList] = useState<VocabularyList>('mine');
  const [cleanThis, setCleanThis] = useState(true);
  const [cleanOthers, setCleanOthers] = useState(true);
  const [affected, setAffected] = useState<Affected | null>(null);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const form = heard.trim();
  // The count follows the heard-as field once it stops changing.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      if (form === '') {
        setAffected(null);
        return;
      }
      vocabularyApi
        .affected([form], recordingId)
        .then((result) => current && setAffected(result))
        .catch(() => current && setAffected(null));
    }, SETTLE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [form, recordingId]);

  async function save() {
    setSaving(true);
    setFieldError(null);
    setError(null);
    const others = cleanOthers && affected ? affected.recordingIds : [];
    try {
      const result = await vocabularyApi.add({
        list,
        writeAs: writeAs.trim(),
        heardAs: form === '' ? [] : [form],
        note: null,
        source: 'transcript',
        fromRecordingId: recordingId,
        cleanUpRecordingIds: [...(cleanThis ? [recordingId] : []), ...others],
      });
      onSaved(result);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not save the word.';
      if (e instanceof ApiError && e.field === 'writeAs') setFieldError(message);
      else setError(message);
      setSaving(false);
    }
  }

  const others = affected?.count ?? 0;
  return (
    <Dialog title="Always write as…" onClose={onClose}>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
          <label className="grid gap-1 text-meta font-semibold text-ink-muted">
            Heard as
            <input
              className="field font-normal"
              value={heard}
              onChange={(e) => setHeard(e.target.value)}
            />
          </label>
          <span aria-hidden className="pt-8 text-ink-faint">
            →
          </span>
          <label className="grid gap-1 text-meta font-semibold text-ink-muted">
            Write as
            <input
              data-autofocus
              className="field font-normal"
              value={writeAs}
              aria-invalid={fieldError !== null}
              aria-describedby={fieldError ? 'write-as-error' : undefined}
              onChange={(e) => setWriteAs(e.target.value)}
            />
            {fieldError && (
              <span id="write-as-error" role="alert" className="font-normal text-danger">
                {fieldError}
              </span>
            )}
          </label>
        </div>

        {isAdmin && (
          <fieldset className="flex items-center gap-3 text-meta text-ink-muted">
            <legend className="sr-only">Save to</legend>
            <span aria-hidden>Save to</span>
            {(['mine', 'server'] as const).map((value) => (
              <label key={value} className="flex items-center gap-1 text-ink">
                <input
                  type="radio"
                  name="write-as-list"
                  checked={list === value}
                  onChange={() => setList(value)}
                />
                {value === 'mine' ? 'My vocabulary' : 'Server'}
              </label>
            ))}
          </fieldset>
        )}

        <Tick checked={cleanThis} onChange={setCleanThis}>
          Clean up this recording again
        </Tick>
        {others > 0 && (
          <Tick
            checked={cleanOthers}
            onChange={setCleanOthers}
            hint="Found in their raw text. Only the clean text changes."
          >
            {`Also clean up ${others} other ${others === 1 ? 'recording' : 'recordings'} that say “${form}”`}
          </Tick>
        )}

        {error && (
          <p role="alert" className="text-meta text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-signal" disabled={saving}>
            Save
          </button>
        </div>
      </form>
    </Dialog>
  );
}
