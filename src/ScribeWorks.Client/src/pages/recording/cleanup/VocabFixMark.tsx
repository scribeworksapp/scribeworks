import { useId, useState } from 'react';
import type { CleanupFix } from '../../../api/cleanupTypes';

type Props = {
  fix: CleanupFix;
  onSeek: () => void;
  children: React.ReactNode;
};

// A word the vocabulary fixed: dotted underline, and a card with what it was heard as and which list it came from.
// The card shows on hover and on keyboard focus, and Escape closes it. Enter plays the sentence it sits in.
export function VocabFixMark({ fix, onSeek, children }: Props) {
  const [open, setOpen] = useState(false);
  const cardId = useId();
  return (
    <span className="relative">
      <button
        type="button"
        data-testid="cleanup-vocab-fix"
        aria-describedby={open ? cardId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          onSeek();
        }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        className="cursor-pointer border-b-2 border-dotted border-signal text-left"
      >
        {children}
      </button>
      {open && (
        <span
          id={cardId}
          role="tooltip"
          className="panel absolute left-0 top-full z-10 mt-1 grid w-max max-w-64 gap-0.5 px-3 py-2 text-meta leading-snug shadow-lg"
        >
          <span className="text-ink">
            Heard as <span className="font-semibold">&ldquo;{fix.heardAs}&rdquo;</span>
          </span>
          <span className="text-ink-muted">{fix.listLabel}</span>
        </span>
      )}
    </span>
  );
}
