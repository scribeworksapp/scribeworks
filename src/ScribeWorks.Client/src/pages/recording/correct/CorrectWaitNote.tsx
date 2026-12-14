import { useCorrecting } from './CorrectingContext';

// While clean-up runs, why lines can't be corrected yet (S6). It goes by itself when clean-up is done.
export function CorrectWaitNote() {
  const { waitLabel, view } = useCorrecting();
  if (waitLabel === null || view === 'changes') return null;
  return (
    <p role="status" className="m-3 rounded-lg bg-wait-soft p-3 text-meta text-wait">
      {waitLabel}
    </p>
  );
}
