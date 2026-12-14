import type { MouseEvent, ReactNode } from 'react';
import type { CorrectionViewName } from '../../../api/correctionsTypes';
import { PencilIcon } from '../../../components/icons';
import { useCorrecting } from './CorrectingContext';

type Props = { index: number; view: CorrectionViewName; children: ReactNode };

// Where focus goes when the box opens: a row of the raw view or a paragraph of the clean one. Both outlive the line
// itself, which the box replaces, and the button, which goes with it (the editor returns focus to whatever had it).
function survivingElement(from: HTMLElement): HTMLElement | null {
  const target = from.closest<HTMLElement>('li, p');
  if (target && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  return target;
}

// One line of the transcript with its Correct button (W7). The button sits under the line's end, shows while the line
// is hovered or has focus, and starts a correction of the whole line. Where nothing can be corrected (no right to, the
// Changes view, clean-up running, or this line already open) the line is returned as it is.
export function CorrectButton({ index, view, children }: Props) {
  const { canCorrect, waitLabel, view: shown, editing, startFromLine } = useCorrecting();
  const open = editing?.index === index && editing.view === view;
  const offered = canCorrect && waitLabel === null && shown !== 'changes' && !open;

  function start(event: MouseEvent<HTMLButtonElement>) {
    // The line's own click plays it; this one only starts a correction.
    event.stopPropagation();
    survivingElement(event.currentTarget)?.focus({ preventScroll: true });
    startFromLine(index);
  }

  return (
    <span className="group">
      {children}
      {offered && (
        // A zero-size anchor at the end of the line's text, so the button lands under that end whatever the wrapping.
        <span className="relative inline-block h-0 w-0 align-top">
          <button
            type="button"
            aria-label="Correct this line"
            onClick={start}
            className="btn-ghost pointer-events-none absolute right-0 top-8 z-10 gap-1.5 whitespace-nowrap bg-panel text-meta opacity-0 shadow-lg focus:pointer-events-auto focus:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100"
          >
            <PencilIcon size={14} /> Correct
          </button>
        </span>
      )}
    </span>
  );
}
