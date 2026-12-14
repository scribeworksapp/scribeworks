import type { MouseEvent, ReactNode } from 'react';
import type { CorrectionViewName } from '../../../api/correctionsTypes';
import { PencilIcon } from '../../../components/icons';
import { useCorrecting } from './CorrectingContext';

type Props = { index: number; view: CorrectionViewName; children: ReactNode };

// Where focus goes when the box opens: a row of the raw view or a paragraph of the clean one. Both outlive the line
// itself, which the box replaces, and the button, which goes with it (the editor returns focus to whatever had it).
// It stays focusable (tabindex -1, not in the tab order) once given the focus.
export function focusRowOf(from: HTMLElement): void {
  const target = from.closest<HTMLElement>('li, p');
  if (!target) return;
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
}

// One line of the transcript with its Correct button (W7). The button sits under the line's end, shows while the line
// is hovered or has focus, and starts a correction of the whole line. A person who can't correct, and isn't waiting for
// clean-up to finish, gets the line as it is, with no extra element (D10). Otherwise the wrapper stays while the button
// is not offered (Changes view, clean-up running, this line open), so a focused line isn't remounted.
export function CorrectButton({ index, view, children }: Props) {
  const { canCorrect, waitLabel, view: shown, editing, startFromLine } = useCorrecting();
  const open = editing?.index === index && editing.view === view;
  const offered = canCorrect && waitLabel === null && shown !== 'changes' && !open;

  function start(event: MouseEvent<HTMLButtonElement>) {
    // The line's own click plays it; this one only starts a correction.
    event.stopPropagation();
    focusRowOf(event.currentTarget);
    startFromLine(index);
  }

  if (!canCorrect && waitLabel === null) return <>{children}</>;
  return (
    <span className="group">
      {children}
      {offered && (
        // A zero-size anchor at the end of the line's text, so the button lands under that end whatever the wrapping. Its text
        // can't be selected, so a selection across lines (and Copy) never holds the word Correct.
        <span className="relative inline-block h-0 w-0 select-none align-top">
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
