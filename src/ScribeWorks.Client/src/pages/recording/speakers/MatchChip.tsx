import { useId, useState } from 'react';
import { CheckIcon } from '../../../components/icons/CheckIcon';
import type { SpeakerRow } from '../../../api/recordingsTypes';
import { testIds } from './testIds';

const ownExplanation = 'Recognised from your voice profile';

// The tooltip sits beside the chip in the transcript, and under it in the card, which has no room to its right.
const tipPlace = {
  right:
    'top-1/2 left-full ml-2 -translate-y-1/2 before:top-1/2 before:-left-1 before:-translate-y-1/2',
  below: 'top-full left-0 mt-2 before:-top-1 before:left-4',
};

// Shows only on a speaker the server matched to a voice profile. The tip says whose; an older server sends none.
export function MatchChip({ row, tip }: { row: SpeakerRow; tip: keyof typeof tipPlace }) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  if (row.match !== 'matched') return null;
  const explanation = row.matchTip ?? ownExplanation;
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        data-testid={testIds.matchChip}
        title={explanation}
        aria-describedby={open ? tipId : undefined}
        aria-label={`Matched. ${explanation}`}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
        className="inline-flex cursor-default items-center gap-0.5 rounded-full bg-ok-soft px-1.5 text-[10.5px] font-semibold text-ok"
      >
        <CheckIcon size={10} aria-hidden="true" />
        Matched
      </button>
      {open && (
        <span
          id={tipId}
          role="tooltip"
          className={`absolute z-10 w-max rounded-[7px] bg-ink px-2 py-1 text-xs font-semibold text-ground shadow-lg before:absolute before:size-2.5 before:rotate-45 before:bg-ink ${tipPlace[tip]}`}
        >
          {explanation}
        </span>
      )}
    </span>
  );
}
