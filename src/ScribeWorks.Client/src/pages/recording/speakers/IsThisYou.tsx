import type { SpeakerRow } from '../../../api/recordingsTypes';
import { testIds } from './testIds';

// Shows only on a speaker the server thinks might be the owner.
// TODO: the "Is this you?" question with its Yes and Not me answers
export function IsThisYou({ row }: { row: SpeakerRow }) {
  if (row.match !== 'suggested') return null;
  return <span data-testid={testIds.isThisYou} />;
}
