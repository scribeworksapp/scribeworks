import { useId, useState } from 'react';
import { CheckIcon } from '../../../components/icons/CheckIcon';
import type { SpeakerRow } from '../../../api/recordingsTypes';
import { testIds } from './testIds';

const explanation = 'Recognised from your voice profile';

// Shows only on a speaker the server matched to its owner's voice profile.
export function MatchChip({ row }: { row: SpeakerRow }) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  if (row.match !== 'matched') return null;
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
          className="panel absolute top-full left-0 z-10 mt-1 w-max max-w-64 px-3 py-2 text-meta leading-snug shadow-lg"
        >
          {explanation}
        </span>
      )}
    </span>
  );
}
