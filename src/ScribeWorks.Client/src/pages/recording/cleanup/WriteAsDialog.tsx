import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { vocabularyApi } from '../../../api/vocabulary';
import type { Affected, AddTermResult, VocabularyList } from '../../../api/vocabularyTypes';

export type WriteAsDialogProps = {
  recordingId: string;
  isAdmin: boolean;
  // The selected text; it becomes the heard-as form.
  heardAs: string;
  // What to write instead, when it is already known (after a correction); empty when the person types it.
  initialWriteAs?: string;
  // Viewport position under the selection, where the popover opens.
  anchor: { top: number; left: number };
  // Where focus goes when it closes: the transcript element the selection was made in.
  returnFocusTo?: HTMLElement | null;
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
  initialWriteAs = '',
  anchor,
  returnFocusTo,
  onClose,
  onSaved,
}: WriteAsDialogProps) {
  const panel = useRef<HTMLFormElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.target instanceof Node && !panel.current?.contains(e.target)) onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
      returnFocusTo?.focus({ preventScroll: true });
    };
  }, [returnFocusTo]);

  const [heard, setHeard] = useState(heardAs);
  const [writeAs, setWriteAs] = useState(initialWriteAs);
  const [list, setList] = useState<VocabularyList>('mine');
  const [cleanThis, setCleanThis] = useState(true);
  const [cleanOthers, setCleanOthers] = useState(true);
  const [affected, setAffected] = useState<Affected | null>(null);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Where there is no room under the selection the popover moves up until it fits in the viewport.
  const [top, setTop] = useState(anchor.top + 8);
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    // Re-measured whenever the content changes (the affected tick, a field or save error appearing).
    const place = () => {
      const height = el.offsetHeight;
      const fits = anchor.top + 8 + height <= window.innerHeight - 8;
      setTop(fits ? anchor.top + 8 : Math.max(8, window.innerHeight - height - 8));
    };
    place();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [anchor.top]);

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
    <>
      <form
        ref={panel}
        role="dialog"
        aria-label="Always write as…"
        style={{
          position: 'fixed',
          top,
          left: Math.max(8, Math.min(anchor.left, window.innerWidth - 456)),
        }}
        className="panel z-40 grid w-[28rem] max-w-[calc(100vw-1rem)] gap-3 p-4 shadow-lg"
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
            <div className="inline-flex rounded-panel border border-edge-strong p-0.5">
              {(['mine', 'server'] as const).map((value) => (
                <label
                  key={value}
                  className={`cursor-pointer rounded-[6px] px-3 py-1 font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal ${
                    list === value ? 'bg-signal text-signal-ink' : 'text-ink hover:bg-signal-soft'
                  }`}
                >
                  <input
                    type="radio"
                    name="write-as-list"
                    className="sr-only"
                    checked={list === value}
                    onChange={() => setList(value)}
                  />
                  {value === 'mine' ? (
                    'My vocabulary'
                  ) : (
                    <>
                      Server{' '}
                      <span className={list === value ? '' : 'text-ink-muted'}>(admins)</span>
                    </>
                  )}
                </label>
              ))}
            </div>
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
    </>
  );
}
