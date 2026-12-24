import { useId } from 'react';
import type { SharedNamedView } from '../../../../api/voiceProfileTypes';

// The tick that takes the person's name off the recordings where they were matched. The label is the server's.
export function RemoveNamesTick({
  named,
  ticked,
  onChange,
}: {
  named: SharedNamedView;
  ticked: boolean;
  onChange: (ticked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-2 text-meta text-ink-dim">
      <input
        id={id}
        type="checkbox"
        className="brand-checkbox mt-0.5"
        checked={ticked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <label htmlFor={id} className="grid gap-0.5">
        <span className="text-ink">{named.removeLabel}</span>
        <span className="text-ink-muted">
          You become "Speaker 2" there again. Names someone typed by hand stay, and so do summaries
          already written.
        </span>
      </label>
    </div>
  );
}
