import { useState } from 'react';
import type { SpeakerRow } from '../../../api/recordingsTypes';
import { setIsMe } from '../../../api/speakers';
import { isMeErrorText } from './IsThisYou';
import { useSpeakerActions } from './SpeakerActions';
import { testIds } from './testIds';

// The ⋯ menu's "Not me", on a matched speaker only. onClose closes the menu; a failure leaves it open.
export function NotMeMenuItem({ row, onClose }: { row: SpeakerRow; onClose: () => void }) {
  const { recording, apply } = useSpeakerActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (row.match !== 'matched') return null;

  const unname = async () => {
    setBusy(true);
    setError(null);
    try {
      apply(await setIsMe(recording.id, row.id, false));
      onClose();
    } catch (failure) {
      setError(isMeErrorText(failure));
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        role="menuitem"
        aria-label="Not me"
        aria-describedby={`not-me-${row.id}`}
        data-testid={testIds.notMeMenuItem}
        className="rounded px-2 py-1 text-left disabled:opacity-50"
        disabled={busy}
        onClick={() => void unname()}
      >
        Not me
        <small id={`not-me-${row.id}`} className="block max-w-56 text-meta text-ink-muted">
          Unnames this speaker. It won’t be matched to you again in this recording.
        </small>
      </button>
      {error && (
        <p role="alert" className="max-w-56 px-2 py-1 text-meta text-danger">
          {error}
        </p>
      )}
    </>
  );
}
