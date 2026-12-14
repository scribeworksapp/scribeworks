import { useEffect, useRef, useState } from 'react';
import { correctionsApi, LineChangedError } from '../../../api/corrections';
import type { CorrectionResultView, WriteAs } from '../../../api/correctionsTypes';
import { WriteAsDialog } from '../cleanup/WriteAsDialog';
import { useCorrecting, type SavedInfo } from './CorrectingContext';

const undoWindowMs = 10_000;
// What an unchanged save answers with. It is not a correction: no message, no Undo.
const noCorrection = '00000000-0000-0000-0000-000000000000';

type Shown =
  | {
      kind: 'corrected';
      id: string;
      correctionId: string;
      writeAs: WriteAs | null;
      // The save removed the line: "Line removed." in place of "Corrected.".
      removed: boolean;
    }
  | { kind: 'message'; id: string; text: string };

// The message after a saved correction (W9): Undo for 10 seconds, and "Always write it this way?" when the server offered
// a word swap. It listens through useCorrecting().onSaved.
export function CorrectedToast({
  recordingId,
  isAdmin = false,
}: {
  recordingId: string;
  isAdmin?: boolean;
}) {
  const { onSaved, emitSaved, replacePage } = useCorrecting();
  const [shown, setShown] = useState<Shown | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ writeAs: WriteAs; top: number; left: number } | null>(
    null,
  );
  const box = useRef<HTMLDivElement>(null);
  const counter = useRef(0);
  // The id of the toast on screen, read by an undo that answers late.
  const latest = useRef<string | null>(null);
  useEffect(() => {
    latest.current = shown?.id ?? null;
  });
  const next = () => String(++counter.current);

  useEffect(
    () =>
      onSaved((result: CorrectionResultView, saved: SavedInfo) => {
        if (result.correctionId === noCorrection) return;
        setProblem(null);
        setDialog(null);
        // An undo answers with writeAs null and is announced by this toast itself, so only a save reaches here with an id
        // the toast has not seen.
        const id = next();
        setShown((current) =>
          current?.kind === 'message' && current.id === `undo:${result.correctionId}`
            ? current
            : {
                kind: 'corrected',
                id,
                correctionId: result.correctionId,
                writeAs: saved.removed ? null : result.writeAs,
                removed: saved.removed,
              },
        );
      }),
    [onSaved],
  );

  // The message leaves by itself after 10 seconds, unless an undo is in flight or an error is waiting to be read.
  const timed = shown?.id;
  useEffect(() => {
    if (timed === undefined || sending || problem !== null || dialog !== null) return;
    const timer = setTimeout(() => setShown(null), undoWindowMs);
    return () => clearTimeout(timer);
  }, [timed, sending, problem, dialog]);

  if (shown === null) return null;

  async function undo(correctionId: string, started: string) {
    setSending(true);
    setProblem(null);
    try {
      const result = await correctionsApi.undo(recordingId, correctionId);
      replacePage(result.page);
      // A newer save may have replaced this toast meanwhile: its Undo must stay.
      setShown((current) =>
        current?.id === started
          ? { kind: 'message', id: `undo:${result.correctionId}`, text: 'Changed back.' }
          : current,
      );
      emitSaved(result, { removed: false });
    } catch (e) {
      if (latest.current !== started) return;
      setProblem(
        e instanceof LineChangedError
          ? 'This line has changed since, so it can’t be changed back.'
          : 'Couldn’t change it back. Try again.',
      );
    } finally {
      setSending(false);
    }
  }

  function openWriteAs(writeAs: WriteAs) {
    const rect = box.current?.getBoundingClientRect();
    setDialog({
      writeAs,
      top: Math.max(8, (rect?.top ?? 200) - 300),
      left: rect?.left ?? 8,
    });
  }

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
        <div
          ref={box}
          role="status"
          aria-live="polite"
          data-testid="corrected-toast"
          className="panel pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-meta text-ink shadow-lg"
        >
          {shown.kind === 'message' ? (
            <span>{shown.text}</span>
          ) : (
            <>
              <span>{shown.removed ? 'Line removed.' : 'Corrected.'}</span>
              <button
                type="button"
                className="font-semibold text-signal-text"
                disabled={sending}
                onClick={() => void undo(shown.correctionId, shown.id)}
              >
                Undo
              </button>
              {shown.writeAs !== null && (
                <button
                  type="button"
                  className="font-semibold text-signal-text"
                  onClick={() => openWriteAs(shown.writeAs!)}
                >
                  Always write it this way?
                </button>
              )}
            </>
          )}
          {problem !== null && (
            <>
              <span role="alert" className="text-danger">
                {problem}
              </span>
              <button type="button" className="btn-ghost" onClick={() => setShown(null)}>
                Dismiss
              </button>
            </>
          )}
        </div>
      </div>
      {dialog !== null && (
        <WriteAsDialog
          recordingId={recordingId}
          isAdmin={isAdmin}
          heardAs={dialog.writeAs.heardAs}
          initialWriteAs={dialog.writeAs.writeAs}
          anchor={{ top: dialog.top, left: dialog.left }}
          onClose={() => setDialog(null)}
          onSaved={(result) => {
            setDialog(null);
            setShown({ kind: 'message', id: next(), text: result.toastLabel });
          }}
        />
      )}
    </>
  );
}
