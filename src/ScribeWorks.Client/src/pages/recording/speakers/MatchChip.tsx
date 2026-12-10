import type { SpeakerRow } from '../../../api/recordingsTypes';
import { testIds } from './testIds';

// Shows only on a speaker the server matched to its owner's voice profile.
// TODO: the Matched chip and its explanation
export function MatchChip({ row }: { row: SpeakerRow }) {
  if (row.match !== 'matched') return null;
  return <span data-testid={testIds.matchChip} />;
}
