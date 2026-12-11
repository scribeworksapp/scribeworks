import { useState } from 'react';
import { ApiError } from '../../../api/client';
import type { SpeakerRow } from '../../../api/recordingsTypes';
import { setIsMe } from '../../../api/speakers';
import { useSpeakerActions } from './SpeakerActions';
import { testIds } from './testIds';

// The words for each way "Yes, it's me" or "Not me" can fail (K3).
export function isMeErrorText(error: unknown): string {
  if (error instanceof ApiError && error.message === 'speakers_busy')
    return 'Speakers are being identified. Try again when that’s done.';
  return 'Couldn’t save that. Try again.';
}

// Shows only on a speaker the server thinks might be the owner. Either answer swaps in the view the server sent back.
export function IsThisYou({ row }: { row: SpeakerRow }) {
  const { recording, apply } = useSpeakerActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (row.match !== 'suggested') return null;

  const answer = async (isMe: boolean) => {
    setBusy(true);
    setError(null);
    try {
      apply(await setIsMe(recording.id, row.id, isMe));
    } catch (failure) {
      setError(isMeErrorText(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <span
      data-testid={testIds.isThisYou}
      className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-info-soft px-2 py-1.5 text-meta font-semibold text-ink"
    >
      <span>Is this you?</span>
      <button
        type="button"
        className="btn-signal px-2 py-0.5"
        disabled={busy}
        onClick={() => void answer(true)}
      >
        Yes, it’s me
      </button>
      <button
        type="button"
        className="rounded-md border border-edge-strong bg-panel px-2 py-0.5 text-xs font-semibold text-ink-muted disabled:opacity-50"
        disabled={busy}
        onClick={() => void answer(false)}
      >
        No
      </button>
      {error && (
        <span role="alert" className="basis-full text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
