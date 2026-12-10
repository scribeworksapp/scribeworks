import { CheckIcon } from '../../../components/icons/CheckIcon';
import type { SpeakerRow } from '../../../api/recordingsTypes';
import { testIds } from './testIds';

const explanation = 'Recognised from your voice profile';

// Shows only on a speaker the server matched to its owner's voice profile.
export function MatchChip({ row }: { row: SpeakerRow }) {
  if (row.match !== 'matched') return null;
  return (
    <span
      data-testid={testIds.matchChip}
      title={explanation}
      aria-label={`Matched. ${explanation}`}
      className="inline-flex items-center gap-0.5 rounded-full bg-ok-soft px-1.5 text-[10.5px] font-semibold text-ok"
    >
      <CheckIcon size={10} aria-hidden="true" />
      Matched
    </span>
  );
}
