import { useState } from 'react';
import type { Speakers } from '../../../api/recordingsTypes';
import { unmatchSpeaker } from '../../../api/speakers';
import { isMeErrorText } from './IsThisYou';
import { useSpeakerActions } from './SpeakerActions';
import { testIds } from './testIds';

export const matchNoteText =
  'Matched and "Is this you?" come from your voice profile. Names you give by hand are never changed.';

// The card's footnote about matched speakers, shown when any row has a match (a suggestion counts).
// The server's words are shown as sent. On a name a colleague's match gave the viewer, it ends with "Wrong? Not me".
export function MatchNote({ speakers, onUndone }: { speakers: Speakers; onUndone: () => void }) {
  const { recording, apply } = useSpeakerActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!speakers.rows.some((row) => row.match !== null)) return null;
  const mine = speakers.rows.find((row) => row.unmatch === 'me');

  const unname = async () => {
    if (!mine) return;
    setBusy(true);
    setError(null);
    try {
      apply(await unmatchSpeaker(recording.id, mine.id));
      onUndone();
    } catch (failure) {
      setError(isMeErrorText(failure));
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 text-meta text-ink-muted">
      <p data-testid={testIds.matchNote}>
        {speakers.matchNote ?? matchNoteText}
        {mine && (
          <>
            {' '}
            Wrong?{' '}
            <button
              type="button"
              className="font-semibold text-signal-text disabled:opacity-60"
              disabled={busy}
              onClick={() => void unname()}
            >
              {mine.unmatchLabel ?? 'Not me'}
            </button>
          </>
        )}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
