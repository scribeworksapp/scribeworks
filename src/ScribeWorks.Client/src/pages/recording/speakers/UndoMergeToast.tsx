import { useEffect, useRef, useState } from 'react';
import { unmerge } from '../../../api/speakers';
import { useSpeakerActions } from './SpeakerActions';
import { testIds } from './testIds';

const undoWindowMs = 10_000;

// W8: stays for 10 seconds after a merge, with Undo. speakerId is the speaker that was merged away.
export function UndoMergeToast({ speakerId, onDone }: { speakerId: string; onDone: () => void }) {
  const { recording, apply } = useSpeakerActions();
  // Kept per speaker, so the next merge's toast starts fresh even though the shell doesn't remount it.
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [sendingFor, setSendingFor] = useState<string | null>(null);
  const failed = failedFor === speakerId;
  const sending = sendingFor === speakerId;
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  // The toast leaves by itself after 10 seconds, unless an undo is in flight, or it failed and is waiting to be read.
  useEffect(() => {
    if (failed || sending) return;
    const timer = setTimeout(() => done.current(), undoWindowMs);
    return () => clearTimeout(timer);
  }, [speakerId, failed, sending]);

  const undo = async () => {
    setSendingFor(speakerId);
    try {
      apply(await unmerge(recording.id, speakerId));
      onDone();
    } catch {
      setFailedFor(speakerId);
      setSendingFor(null);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid={testIds.undoMergeToast}
      data-speaker-id={speakerId}
      className="panel fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 p-3 text-sm text-ink"
    >
      {failed ? (
        <>
          <span className="text-danger">Couldn’t undo the merge. Try again later.</span>
          <button type="button" className="btn-ghost" onClick={onDone}>
            Dismiss
          </button>
        </>
      ) : (
        <>
          <span>Speakers merged.</span>
          <button
            type="button"
            className="btn-signal"
            disabled={sending}
            onClick={() => void undo()}
          >
            Undo
          </button>
        </>
      )}
    </div>
  );
}
