import type { Speakers } from '../../../api/recordingsTypes';
import { testIds } from './testIds';

export const matchNoteText =
  'Matched and "Is this you?" come from your voice profile. Names you give by hand are never changed.';

// The card's footnote about matched speakers, shown when any row has a match (a suggestion counts).
export function MatchNote({ speakers }: { speakers: Speakers }) {
  if (!speakers.rows.some((row) => row.match !== null)) return null;
  return (
    <p data-testid={testIds.matchNote} className="mt-3 text-meta text-ink-muted">
      {matchNoteText}
    </p>
  );
}
