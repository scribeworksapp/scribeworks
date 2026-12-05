import { useEffect, useRef, useState } from 'react';
import { unmerge } from '../../../api/speakers';
import { useSpeakerActions } from './SpeakerActions';
import { testIds } from './testIds';

const undoWindowMs = 10_000;

// W8: stays for 10 seconds after a merge, with Undo. speakerId is the speaker that was merged away.
export function UndoMergeToast({ speakerId, onDone }: { speakerId: string; onDone: () => void }) {
  const { recording, apply } = useSpeakerActions();
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  // The toast leaves by itself after 10 seconds, unless the undo failed and it's waiting to be read.
  useEffect(() => {
    if (failed) return;
    const timer = setTimeout(() => done.current(), undoWindowMs);
    return () => clearTimeout(timer);
  }, [speakerId, failed]);

  const undo = async () => {
    setSending(true);
    try {
      apply(await unmerge(recording.id, speakerId));
      onDone();
    } catch {
      setFailed(true);
      setSending(false);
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
